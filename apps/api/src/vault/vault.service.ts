import { createHash, randomUUID } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { DOCUMENT_TEXT_LIMIT } from "@familia/domain";
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { enqueueSaved } from "../notifier/enqueue";
import { OCR_QUEUE_TOKEN } from "../notifier/notifier.tokens";
import { StorageService } from "../storage/storage.service";

import { extractionJob } from "./extraction-job";

import type { VaultDocument } from "@prisma/client";
import type { Queue } from "bullmq";

type ReqMeta = { actorUserId: string; clientIp?: string | null };

export const ALLOWED_KINDS = [
  "lab_report",
  "imaging_report",
  "discharge_summary",
  "prescription",
  "insurance",
  "dental",
  "vision",
  "mental_health",
  "generic_medical",
  "non_medical",
] as const;

const DOCUMENT_SELECT = {
  id: true,
  kind: true,
  title: true,
  contentType: true,
  sizeBytes: true,
  extractionState: true,
  createdAt: true,
  sensitivity: true,
  pageCount: true,
} as const;

/**
 * Adds how much of each document was read, and nothing else of what was read. Null where
 * it is not known: the reader did not always count the pages. Only the numbers leave the
 * database, because the text of all documents together can be large.
 */
async function withHowMuchWasRead<T extends { id: string; pageCount: number | null }>(
  tx: ReadTx,
  documents: T[],
) {
  const ids = documents.map(({ id }) => id);
  const rows = await tx.$queryRaw<{ id: string; pages: unknown; length: unknown }[]>`
    SELECT "documentId" AS id, data->'pages' AS pages, data->'rawTextLength' AS length
    FROM "StagedExtraction" WHERE "documentId" = ANY(${ids})`;
  const readings = new Map(rows.map((row) => [row.id, row]));
  return documents.map(({ pageCount, ...document }) => {
    const { pages, length } = readings.get(document.id) ?? {};
    // Without the number of pages, "pages" comes from a reader that did not mean this.
    const isKnown =
      pageCount !== null &&
      Number.isInteger(pages) &&
      Number(pages) >= 0 &&
      Number(pages) <= pageCount;
    return {
      ...document,
      /** Read completely. They are not always the first ones. */
      pagesRead: isKnown ? Number(pages) : null,
      pageCount: isKnown ? pageCount : null,
      isTextCut: typeof length === "number" ? length > DOCUMENT_TEXT_LIMIT : null,
    };
  });
}

const EXTENSIONS = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/heic", ".heic"],
  ["image/webp", ".webp"],
]);

/** What a downloaded file is called. It is part of the address, which others can read. */
const nameOfFile = (doc: VaultDocument): string =>
  doc.sensitivity === "standard"
    ? doc.title || `document-${doc.id}`
    : `document${EXTENSIONS.get(doc.contentType) ?? ""}`;

/** The upload library reads the bytes of a name as Latin-1, but browsers send UTF-8. */
function fileName(asRead: string): string {
  const name = Buffer.from(asRead, "latin1").toString("utf8");
  // Not UTF-8 after all, so it was right as it was.
  return (name.includes("\ufffd") ? asRead : name).normalize("NFC");
}

@Injectable()
export class VaultService {
  private readonly log = new Logger("VaultService");
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    @Inject(OCR_QUEUE_TOKEN) private readonly ocrQueue: Queue,
  ) {}

  async upload(
    userId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number },
    args: {
      kind: (typeof ALLOWED_KINDS)[number];
      title?: string;
      sensitivity: "standard" | "sensitive";
      /** "no": nothing in it is ever read. */
      read: "yes" | "no";
    },
    meta: ReqMeta,
  ) {
    const documentId = randomUUID();
    const storageKey = `users/${userId}/documents/${documentId}`;
    const profile = await this.db.run(userId, async (tx) => {
      const found = await tx.profile.findFirst({ where: { ownerUserId: userId, kind: "self" } });
      if (!found) throw new NotFoundException("self-profile missing");
      // Until the document is saved, this is all that knows about the file. If the API
      // stops before that, the sweep finds the file here and deletes it.
      await tx.pendingUpload.create({ data: { storageKey, userId } });
      return found;
    });
    const contentHash = createHash("sha256").update(file.buffer).digest("hex");

    // The file goes first, so that a document never exists without its file.
    await this.storage.put(storageKey, file.buffer, file.mimetype);

    let writesSucceeded = false;
    let doc: VaultDocument;
    try {
      doc = await this.db.run(userId, async (tx) => {
        // Together with saving the document. Not there: the sweep has deleted the file.
        const { count } = await tx.pendingUpload.deleteMany({
          where: { storageKey, abandonedAt: null },
        });
        if (count === 0) throw new Error("the upload took too long");
        const created = await tx.vaultDocument.create({
          data: {
            id: documentId,
            userId,
            profileId: profile.id,
            kind: args.kind,
            title: args.title?.trim() || fileName(file.originalname),
            storageKey,
            contentType: file.mimetype,
            sizeBytes: file.size,
            contentHash,
            source: "manual",
            sensitivity: args.kind === "mental_health" ? "highly_sensitive" : args.sensitivity,
            // The sweep and the reader only take those that are pending.
            extractionState: args.read === "no" ? "uploaded" : "ocr_pending",
          },
        });
        await this.audit.write(
          {
            eventType: "document.uploaded",
            subjectId: created.id,
            actorUserId: userId,
            targetUserId: userId,
            fromState: null,
            toState: "uploaded",
            metadata: { sizeBytes: file.size, contentType: file.mimetype },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: meta.clientIp ?? null,
          },
          tx,
        );
        writesSucceeded = true;
        return created;
      });
    } catch (err) {
      await this.cleanUpAfterFailedSave(userId, storageKey, writesSucceeded);
      throw err;
    }

    // If this fails the document is kept, unscanned, in 'ocr_pending', until the sweep
    // adds the job. Resilience contract: docs/16 §6.
    if (args.read === "yes") await enqueueSaved(this.ocrQueue, extractionJob(doc), this.log);

    return {
      id: doc.id,
      kind: doc.kind,
      title: doc.title,
      storageKey: doc.storageKey,
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
      extractionState: doc.extractionState,
      createdAt: doc.createdAt,
    };
  }

  /**
   * The file was stored but the document was not saved. Nobody can see or delete
   * the file, so remove it, but only when it is certain that no document refers
   * to it: if the commit itself failed, the database may have saved it anyway. Then,
   * and if this fails too, the sweep finds out.
   */
  private async cleanUpAfterFailedSave(
    userId: string,
    storageKey: string,
    mayBeSaved: boolean,
  ): Promise<void> {
    if (mayBeSaved) {
      this.log.error("kept a file whose document may or may not have been saved");
      return;
    }
    try {
      await this.storage.delete(storageKey);
      // Also if the account is no longer ready, which may be why it was not saved.
      await this.db.runForAnyAccount(userId, (tx) =>
        tx.pendingUpload.deleteMany({ where: { storageKey } }),
      );
    } catch {
      this.log.error("could not clean up after a document that was not saved");
    }
  }

  async list(userId: string, meta: Pick<ReqMeta, "clientIp">) {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "document_list" }, meta.clientIp, tx);
      const documents = await tx.vaultDocument.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: DOCUMENT_SELECT,
      });
      return withHowMuchWasRead(tx, documents);
    });
  }

  async getDetail(userId: string, id: string, meta: Pick<ReqMeta, "clientIp">) {
    return this.db.read(userId, async (tx) => {
      const found = await tx.vaultDocument.findUnique({
        where: { id },
        select: { ...DOCUMENT_SELECT, userId: true },
      });
      if (!found) throw new NotFoundException();
      const { userId: ownerId, ...doc } = found;
      if (ownerId !== userId) throw new ForbiddenException();
      const what = { kind: "document", subjectId: id } as const;
      await this.audit.writeOwnRead(userId, what, meta.clientIp, tx);
      const [document] = await withHowMuchWasRead(tx, [doc]);
      return document;
    });
  }

  /** The switch of a document that is there. One about mental health is always sensitive. */
  async setSensitivity(
    userId: string,
    id: string,
    sensitivity: "standard" | "sensitive",
    meta: ReqMeta,
  ) {
    return this.db.run(userId, async (tx) => {
      const doc = await tx.vaultDocument.findUnique({ where: { id } });
      if (!doc) throw new NotFoundException();
      if (doc.userId !== userId) throw new ForbiddenException();
      const isHighly = doc.sensitivity === "highly_sensitive";
      if (isHighly && sensitivity === "standard") {
        throw new ConflictException({ error: "always_sensitive" });
      }
      const saved = await tx.vaultDocument.update({
        where: { id },
        data: isHighly ? {} : { sensitivity },
        select: DOCUMENT_SELECT,
      });
      await this.audit.write(
        {
          eventType: "document.updated",
          subjectId: id,
          actorUserId: userId,
          targetUserId: userId,
          fromState: "saved",
          toState: "saved",
          metadata: { changedKeys: ["sensitivity"] },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      const [document] = await withHowMuchWasRead(tx, [saved]);
      return document;
    });
  }

  async getSignedDownload(userId: string, id: string, meta: ReqMeta) {
    const doc = await this.db.read(userId, (tx) => tx.vaultDocument.findUnique({ where: { id } }));
    if (!doc) throw new NotFoundException();
    if (doc.userId !== userId) throw new ForbiddenException();

    const signed = await this.storage.signedDownloadUrl(doc.storageKey, {
      ttlSeconds: 300,
      downloadFilename: nameOfFile(doc),
    });

    // Recorded before the link is handed out: no entry, no link.
    await this.db.read(userId, (tx) =>
      this.audit.write(
        {
          eventType: "document.downloaded",
          subjectId: doc.id,
          actorUserId: userId,
          targetUserId: userId,
          fromState: null,
          toState: null,
          metadata: { backend: signed.backend, ttlSeconds: 300 },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      ),
    );

    if (signed.backend === "s3") {
      return {
        backend: "s3" as const,
        url: signed.url,
        expiresAt: signed.expiresAt,
        contentType: doc.contentType,
        sizeBytes: doc.sizeBytes,
      };
    }
    // Local backend has no presigning — caller must stream via /raw
    return {
      backend: "local" as const,
      url: null,
      expiresAt: null,
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
    };
  }

  async acceptExtraction(userId: string, id: string, meta: ReqMeta) {
    return this.db.run(userId, async (tx) => {
      const doc = await tx.vaultDocument.findUnique({
        where: { id },
        include: { stagedExtraction: true },
      });
      if (!doc) throw new NotFoundException();
      if (doc.userId !== userId) throw new ForbiddenException();
      if (!doc.stagedExtraction) throw new NotFoundException("no extraction to accept");

      const updated = await tx.vaultDocument.update({
        where: { id },
        data: { extractionState: "review_accepted" },
      });
      await this.audit.write(
        {
          eventType: "document.reviewed",
          subjectId: id,
          actorUserId: userId,
          targetUserId: userId,
          fromState: doc.extractionState,
          toState: updated.extractionState,
          metadata: { decision: "accepted" },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      return { ok: true, extractionState: updated.extractionState };
    });
  }
}
