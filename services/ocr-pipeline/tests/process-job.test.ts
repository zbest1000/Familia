// The jobs, with real BullMQ and Redis. Reading and Postgres are stand-ins.

import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Job, Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { createProcessor, type Dependencies, WORKER_OPTIONS } from "../src/process-job";
import { readInOwnProcess } from "../src/reader";

import type { ExtractionResult } from "../src/answer";

const DOCUMENT_TEXT = "a line from the document";
const RESULT: ExtractionResult = {
  rawText: DOCUMENT_TEXT,
  rawTextLength: DOCUMENT_TEXT.length,
  pages: 1,
  totalPages: 1,
  textLayerSource: "tesseract",
  durationMs: 1,
  analytes: [],
  modelVersion: "test",
};

let folder: string;
let hangs: string;
let redis: IORedis;
let queue: Queue;
let workers: Worker[];
let logged: string;
let states: Map<string, string>;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "ocr-jobs-"));
  hangs = join(folder, "hangs.cjs");
  await writeFile(hangs, `process.stdin.once("data", () => { for (;;); });`);
});
afterAll(() => rm(folder, { recursive: true, force: true }));

beforeEach(() => {
  redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
  });
  queue = new Queue(`ocr-test-${randomUUID()}`, { connection: redis });
  workers = [];
  logged = "";
  states = new Map();
});
afterEach(async () => {
  await Promise.all(workers.map((worker) => worker.close(true)));
  await queue.obliterate({ force: true });
  await queue.close();
  await redis.quit();
});

const write = (...args: unknown[]) => void (logged += `${JSON.stringify(args)}\n`);

function dependencies(changes: Partial<Dependencies> = {}): Dependencies {
  return {
    documents: {
      find: async ({ documentId }) =>
        ({
          storageKey: documentId,
          contentType: "image/png",
          extractionState: "ocr_pending",
        }) as never,
      markUnavailable: async ({ documentId }) => Boolean(states.set(documentId, "unavailable")),
      stageForReview: async ({ documentId }) => Boolean(states.set(documentId, "read")),
    },
    readDocument: async (key) => ({ buffer: Buffer.from(key), contentType: null }),
    read: async () => RESULT,
    log: { info: write, warn: write, error: write },
    saveAgainAfterMs: 50,
    ...changes,
  };
}

function start(processor: (job: Job, token?: string) => Promise<unknown>, options = {}) {
  const worker = new Worker(queue.name, processor, {
    connection: redis,
    ...WORKER_OPTIONS,
    ...options,
  });
  worker.on("error", () => {});
  workers.push(worker);
  return worker;
}

const add = (documentId: string, attempts = 3) =>
  queue.add("extract", { documentId, userId: "owner" }, { attempts, jobId: `ocr-${documentId}` });

const endsAs = (id: string, state: string) =>
  vi.waitFor(() => expect(states.get(id)).toBe(state), { timeout: 30_000, interval: 20 });

const failed = (id: string) =>
  vi.waitFor(async () => expect(await queue.getJobState(`ocr-${id}`)).toBe("failed"), 15_000);

it("frees both slots when two documents take too long", async () => {
  const read = vi.fn((file: { buffer: Buffer; contentType: string }) =>
    file.buffer.toString().startsWith("slow")
      ? readInOwnProcess(file, { script: hangs, timeLimitMs: 700 })
      : Promise.resolve(RESULT),
  );
  start(createProcessor(dependencies({ read })));
  for (const id of ["slow-1", "slow-2", "good"]) await add(id);
  await endsAs("good", "read");
  await endsAs("slow-1", "unavailable");
  await endsAs("slow-2", "unavailable");
  await failed("slow-1");
  expect(read).toHaveBeenCalledTimes(3);
  expect(logged).toContain('"documentId":"slow-1","attempt":1,"errorClass":"TimeLimit"');
});

it("tries again after an error that may pass, and says nothing of its message", async () => {
  const read = vi.fn().mockRejectedValue(new TypeError(DOCUMENT_TEXT));
  start(createProcessor(dependencies({ read })));
  await add("a");
  await endsAs("a", "unavailable");
  await failed("a");
  expect(read).toHaveBeenCalledTimes(3);
  expect(logged).toContain('"errorClass":"TypeError"');
  const job = await queue.getJob("ocr-a");
  expect(job?.failedReason).toBe("TypeError");
  expect(logged + job?.stacktrace.join()).not.toContain(DOCUMENT_TEXT);
});

it("does not offer a text of nothing but NUL characters for review", async () => {
  start(createProcessor(dependencies({ read: async () => ({ ...RESULT, rawText: "\0 \0" }) })));
  await add("a");
  await endsAs("a", "unavailable");
});

it("reads it after all when the next try works", async () => {
  const read = vi.fn().mockResolvedValue(RESULT).mockRejectedValueOnce(new Error("once"));
  start(createProcessor(dependencies({ read })));
  await add("a");
  await endsAs("a", "read");
});

it("gives up a document whose workers keep dying", async () => {
  const read = vi.fn().mockResolvedValue(RESULT);
  await add("a", 2);
  for (let i = 0; i < 2; i++) {
    // Dies in the middle of the job: it never ends it, and its lock runs out.
    const taken = vi.fn(() => new Promise(() => {}));
    const dying = start(taken, { lockDuration: 200, stalledInterval: 100 });
    await vi.waitFor(() => expect(taken).toHaveBeenCalled(), { timeout: 30_000 });
    await dying.close(true);
  }
  start(createProcessor(dependencies({ read })), { stalledInterval: 100 });
  await endsAs("a", "unavailable");
  await failed("a");
  expect(read).not.toHaveBeenCalled();
});

it("saves that a document was not read as soon as Postgres is back", async () => {
  const { documents, ...rest } = dependencies({ read: async () => Promise.reject(new Error("x")) });
  const markUnavailable = vi
    .fn(documents.markUnavailable)
    .mockRejectedValueOnce(new Error(DOCUMENT_TEXT))
    .mockRejectedValueOnce(new Error(DOCUMENT_TEXT));
  start(createProcessor({ ...rest, documents: { ...documents, markUnavailable } }));
  await add("a", 1);
  await endsAs("a", "unavailable");
  await failed("a");
  expect(markUnavailable).toHaveBeenCalledTimes(3);
  expect(logged).not.toContain(DOCUMENT_TEXT);
});
