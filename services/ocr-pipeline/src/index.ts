// OCR + extraction worker. Drains the `ocr-extraction` queue.
//
// Per docs/06 §2 (capture → save raw → pre-classify → OCR → extract →
// stage → review), this worker handles OCR + extract + stage. The API
// handles review (user accepts/rejects) and promotion (extracted fields
// become first-class records).
//
// Engines (open-source, enterprise-grade):
//   - tesseract.js (Apache-2.0) — Google Tesseract via WASM
//   - pdfjs-dist (Apache-2.0) — PDF text-layer reader
// See ./extract.ts for the full strategy.
//
// Resilience: each document is read in a process of its own with a time limit
// (./reader.ts), at most 3 times. One that cannot be read is left in
// extraction_unavailable, so the API can show that state to the user instead of
// a perpetual spinner (./process-job.ts).

// MUST be the first import: starts the OTel SDK before any HTTP/Redis/PG
// modules load so auto-instrumentation can patch them.
import "@familia/observability/init";

import { Worker } from "bullmq";
import IORedis from "ioredis";
import pino from "pino";

import { DocumentStore } from "./documents.js";
import { errorClass } from "./errors.js";
import { createProcessor, type OcrJob, WORKER_OPTIONS } from "./process-job.js";
import { readInOwnProcess } from "./reader.js";
import { readDocument, storageInfo } from "./storage.js";

const log = pino({ name: "ocr-pipeline" });
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
// The API reads the same variable: they must agree on the name.
const QUEUE_NAME = process.env.OCR_QUEUE_NAME ?? "ocr-extraction";

// First, so that a missing URL stops the worker before it takes any job.
const documents = new DocumentStore(process.env.WORKER_DATABASE_URL);
// Takes all of the URL: the database number too, and TLS from rediss://.
const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });

connection.on("connect", () =>
  log.info({ tls: REDIS_URL.startsWith("rediss://") }, "redis connected"),
);
connection.on("error", (e) => log.warn({ err: e.message }, "redis error"));

export function startOcrWorker() {
  const worker = new Worker<OcrJob>(
    QUEUE_NAME,
    createProcessor({ documents, readDocument, read: readInOwnProcess, log }),
    { connection, ...WORKER_OPTIONS },
  );

  worker.on("stalled", (jobId) => {
    log.warn({ jobId }, "a worker stopped during this job; it will be started again");
  });
  worker.on("error", (err) => {
    log.warn({ errorClass: errorClass(err) }, "queue error");
  });
  worker.on("completed", (job, result) => {
    log.info({ jobId: job.id, result }, "OCR job completed");
  });

  return worker;
}

const isEntry = (() => {
  try {
    const argv1 = process.argv[1];
    if (!argv1) return false;
    return import.meta.url === new URL(`file://${argv1}`).href;
  } catch {
    return false;
  }
})();

if (isEntry) {
  // Before the worker takes any job. A failure ends the process.
  await documents.open();
  const worker = startOcrWorker();
  log.info({ storage: storageInfo }, "OCR pipeline worker started");
  // An error out of band must not end the jobs that are running. Its message can
  // quote a document, so only its class and where it was thrown are logged.
  const survive = (err: unknown) => {
    const stack = err instanceof Error ? err.stack : undefined;
    const thrownAt = stack?.split("\n").filter((line) => /^\s+at /.test(line));
    log.error({ errorClass: errorClass(err), thrownAt }, "unexpected error");
  };
  process.on("uncaughtException", survive);
  process.on("unhandledRejection", survive);
  const shutdown = async (signal: string) => {
    log.info({ signal }, "shutting down");
    await worker.close();
    await connection.quit();
    await documents.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
