// What happens to one job: read the document, then save what it says or that it
// could not be read.
//
// A document is started at most `attempts` times (the API sets 3), counting every
// start: also one that ended because the whole worker did.
//
// A document whose owner's account is not ready is neither read nor given up. Its job ends,
// and the sweep in the API adds another one once the account is ready.

import { DelayedError, type Job, UnrecoverableError } from "bullmq";

import { isWaiting } from "./documents.js";
import { AccountNotReady, errorClass, ReadError } from "./errors.js";
import { storable } from "./storable.js";

import type { ExtractionResult } from "./answer.js";
import type { DocumentStore } from "./documents.js";
import type { DocumentFile } from "./reader.js";
import type { Logger } from "pino";

export const WORKER_OPTIONS = {
  concurrency: 2,
  // When a worker dies, BullMQ gives its jobs to another one. By default it does that
  // once and then fails the job without calling us, so nobody would save that the
  // document was not read. The processor below does, and sets the limit.
  maxStalledCount: Number.MAX_SAFE_INTEGER,
};

export type OcrJob = {
  documentId: string;
  /** Who the document belongs to. The worker can reach only this user's documents. */
  userId: string;
};

export type Dependencies = {
  documents: Pick<DocumentStore, "find" | "markUnavailable" | "stageForReview">;
  readDocument(storageKey: string): Promise<{ buffer: Buffer; contentType: string | null }>;
  read(file: DocumentFile): Promise<ExtractionResult>;
  log: Pick<Logger, "info" | "warn" | "error">;
  /** How long to wait when Postgres cannot save that a document was not read. */
  saveAgainAfterMs?: number;
};

export function createProcessor({
  documents,
  readDocument,
  read,
  log,
  saveAgainAfterMs = 60_000,
}: Dependencies) {
  return async (job: Job<OcrJob>, token?: string) => {
    const { documentId, userId } = job.data;
    const attempt = job.attemptsStarted;
    // 0 when whoever added the job did not say
    const maxAttempts = job.opts.attempts || 1;

    if (!userId) {
      log.warn({ documentId }, "the job names no owner, skipping");
      throw new UnrecoverableError("the job names no owner for the document");
    }
    const owned = { documentId, userId };

    try {
      return await readAndStage();
    } catch (err) {
      if (err instanceof AccountNotReady) return notReady();
      const failure = { documentId, attempt, errorClass: errorClass(err) };
      const retry = !(err instanceof ReadError) || err.retry;
      if (retry && attempt < maxAttempts) {
        log.warn(failure, "document not read; will try again");
        // BullMQ keeps the message in Redis.
        throw new Error(failure.errorClass);
      }
      let marked: boolean;
      try {
        marked = await documents.markUnavailable(owned);
      } catch (saveErr) {
        if (saveErr instanceof AccountNotReady) return notReady();
        // Without this the person would see "not read yet" for ever.
        log.error(
          { ...failure, saveErrorClass: errorClass(saveErr) },
          "document not read, and could not save that; will try again",
        );
        await job.moveToDelayed(Date.now() + saveAgainAfterMs, token);
        throw new DelayedError();
      }
      if (!marked) return alreadyRead();
      log.warn(failure, "document could not be read; marked unavailable");
      throw new UnrecoverableError(failure.errorClass);
    }

    // The job was delivered twice, or another worker took it over. What that one saved
    // stays as it is.
    function alreadyRead() {
      log.info({ documentId, attempt }, "document no longer waits to be read; nothing changed");
      return { ok: false, reason: "already_read" };
    }

    function notReady() {
      log.info({ documentId, attempt }, "the document has to wait; nothing changed");
      return { ok: false, reason: "account_not_ready" };
    }

    async function readAndStage() {
      const doc = await documents.find(owned);
      if (!doc) {
        log.warn({ documentId }, "document not found, skipping");
        return { ok: false, reason: "document_not_found" };
      }
      if (!isWaiting(doc)) return alreadyRead();
      if (attempt > maxAttempts) throw new ReadError("TooManyAttempts");
      log.info({ documentId, attempt }, "starting extraction");

      const file = await readDocument(doc.storageKey);
      const result = await read({
        buffer: file.buffer,
        contentType: doc.contentType || file.contentType || "application/octet-stream",
      });

      const hasUseful = storable(result.rawText).trim().length > 0;

      if (!hasUseful) {
        if (!(await documents.markUnavailable(owned))) return alreadyRead();
        log.warn({ documentId }, "no usable text extracted; marking unavailable");
        return { ok: false, reason: "no_text" };
      }

      // Typed text is as the file has it. Tesseract can misread.
      const overallConfidence = result.textLayerSource === "pdf-text-layer" ? 0.95 : 0.7;

      // The person chose it when they added the document, and knows better than we do.
      const kind = doc.kind;

      const data = {
        kind,
        rawText: result.rawText,
        rawTextLength: result.rawTextLength,
        pages: result.pages,
        totalPages: result.totalPages,
        textLayerSource: result.textLayerSource,
        durationMs: result.durationMs,
      };

      const saved = await documents.stageForReview(owned, {
        kind,
        data,
        modelVersion: result.modelVersion,
        overallConfidence,
        pageCount: result.totalPages,
      });
      if (!saved) return alreadyRead();

      log.info(
        {
          documentId,
          source: result.textLayerSource,
          pages: result.pages,
          totalPages: result.totalPages,
          chars: result.rawTextLength,
          confidence: overallConfidence,
          ms: result.durationMs,
        },
        "extraction complete",
      );
      return { ok: true, confidence: overallConfidence };
    }
  };
}
