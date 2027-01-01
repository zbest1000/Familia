// What the regular sweep puts right when the API or Redis stopped in the middle of an
// upload, with a real queue. document-scanning.test.ts has the worker too.

import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AuditService } from "../src/audit/audit.service";
import { SystemDbService } from "../src/common/system-db.service";
import { EmailService } from "../src/email/email.service";
import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { StorageService } from "../src/storage/storage.service";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOTHING = {
  codesDeleted: 0,
  namesDeleted: 0,
  requeued: 0,
  gaveUp: 0,
  failed: 0,
  filesDeleted: 0,
  filesLeft: 0,
};

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
let queue: Queue;
let user: Awaited<ReturnType<typeof createUser>>;
let sweep: DocumentSweepService;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-sweep-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  // A queue of its own: other workers on this Redis server must not take the jobs.
  process.env.OCR_QUEUE_NAME = `ocr-test-${randomUUID()}`;
  db = await createTestDb();
  app = await createTestApp(db);
  app.getHttpAdapter().getInstance().set("trust proxy", 1);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  user = await createUser(db, "a@example.com");
  queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  sweep = app.get(DocumentSweepService, { strict: false });
});

beforeEach(async () => {
  await owner.vaultDocument.deleteMany();
  await owner.pendingUpload.deleteMany();
  await queue.obliterate({ force: true });
  await rm(join(uploads, "users"), { recursive: true, force: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await queue?.obliterate({ force: true });
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
});

const ago = (ms: number) => new Date(Date.now() - ms);
let requests = 0;

const upload = (me = user) =>
  request(app.getHttpServer())
    .post("/vault/documents")
    .set("X-Forwarded-For", `10.2.0.${++requests}`)
    .set("Authorization", `Bearer ${me.bearer}`)
    .field("kind", "lab_report")
    .attach("file", Buffer.from("synthetic file"), {
      filename: "note.txt",
      contentType: "text/plain",
    });

const documentOf = (id: string) => owner.vaultDocument.findUniqueOrThrow({ where: { id } });

/** A document that was saved `ageMs` ago, and that has no job. */
async function withoutJob(ageMs: number, more: object = {}): Promise<string> {
  const id = randomUUID();
  await owner.vaultDocument.create({
    data: {
      id,
      userId: user.userId,
      profileId: user.profileId,
      kind: "lab_report",
      title: "Lab",
      storageKey: `users/${user.userId}/documents/${id}`,
      contentType: "text/plain",
      sizeBytes: 1,
      contentHash: "synthetic",
      source: "manual",
      extractionState: "ocr_pending",
      createdAt: ago(ageMs),
      ...more,
    },
  });
  return id;
}

/** As if the last turn was long enough ago for another. */
const letTimePass = (id: string, ms = 11 * MINUTE) =>
  owner.vaultDocument.update({ where: { id }, data: { requeuedAt: ago(ms) } });

/** The job of a document, as if it had been added `ageMs` ago. */
const addJob = (id: string, ageMs = 0) =>
  queue.add(
    "extract",
    { documentId: id, userId: user.userId },
    { jobId: `ocr-${id}`, timestamp: Date.now() - ageMs },
  );

/** Lets a worker take every job, and end it with `result`. */
async function work(result: () => Promise<unknown>): Promise<void> {
  const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
  });
  const worker = new Worker(queue.name, result, { connection });
  await new Promise((done) => worker.once("drained", () => done(undefined)));
  await worker.close();
  await connection.quit();
}

describe("a document that waits to be read", () => {
  it("gets a job if the API stopped, or Redis was down, before it had one", async () => {
    vi.spyOn(queue, "add").mockRejectedValueOnce(new Error("queue down"));
    const { id } = (await upload().expect(201)).body;
    expect(await queue.getJob(`ocr-${id}`)).toBeUndefined();
    // Too early: the API may be about to add it.
    expect(await sweep.run()).toEqual(NOTHING);

    await owner.vaultDocument.update({ where: { id }, data: { createdAt: ago(11 * MINUTE) } });
    expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 1 });
    const job = await queue.getJob(`ocr-${id}`);
    expect(job?.data).toEqual({ documentId: id, userId: user.userId });
    expect(job?.opts.attempts).toBe(3);
    expect(await documentOf(id)).toMatchObject({
      extractionState: "ocr_pending",
      requeueCount: 1,
    });
  });

  it("gets one job and uses one turn, however many servers sweep at once", async () => {
    const ids = await Promise.all(Array.from({ length: 5 }, () => withoutJob(30 * 24 * HOUR)));
    const servers = Array.from(
      { length: 4 },
      () =>
        new DocumentSweepService(
          app.get(SystemDbService),
          app.get(StorageService),
          queue,
          app.get(EmailService),
        ),
    );
    const counts = await Promise.all(servers.map((server) => server.run()));
    expect(counts.reduce((sum, { requeued }) => sum + requeued, 0)).toBe(5);
    expect(await queue.getJobCountByTypes("waiting")).toBe(5);
    for (const id of ids) expect((await documentOf(id)).requeueCount).toBe(1);
  });

  it("is found however many wait before it", async () => {
    const { id: _id, ...document } = await documentOf(await withoutJob(HOUR));
    await owner.vaultDocument.createMany({ data: Array.from({ length: 210 }, () => document) });
    expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 211 });
  });

  it("keeps the job that it has, also while that is being done", async () => {
    const id = await withoutJob(HOUR);
    const { timestamp } = await addJob(id);
    expect(await sweep.run()).toEqual(NOTHING);
    expect((await queue.getJob(`ocr-${id}`))?.timestamp).toBe(timestamp);
    await work(async () => {
      expect(await sweep.run()).toEqual(NOTHING);
      await owner.vaultDocument.update({
        where: { id },
        data: { extractionState: "review_pending" },
      });
    });
    expect(await sweep.run()).toEqual(NOTHING);
    expect(await documentOf(id)).toMatchObject({
      requeueCount: 0,
      extractionState: "review_pending",
    });
  });

  it.each([
    ["came to nothing", () => Promise.resolve({ ok: false })],
    ["failed", () => Promise.reject(new Error("synthetic"))],
  ])("gets a new job if the one before %s", async (_what, result) => {
    const id = await withoutJob(HOUR);
    // As the API once added them: without the owner, so the worker refuses it.
    await queue.add("extract", { documentId: id }, { jobId: `ocr-${id}`, attempts: 1 });
    await work(result);
    expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 1 });
    const job = await queue.getJob(`ocr-${id}`);
    expect(await job?.getState()).toBe("waiting");
    expect(job?.data).toEqual({ documentId: id, userId: user.userId });
  });

  it("is given up after five more turns", async () => {
    const id = await withoutJob(HOUR);
    for (let turn = 1; turn <= 5; turn++) {
      expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 1 });
      await (await queue.getJob(`ocr-${id}`))?.remove();
      // Not before the last turn has had its time.
      expect(await sweep.run()).toEqual(NOTHING);
      await letTimePass(id);
    }
    expect(await sweep.run()).toEqual({ ...NOTHING, gaveUp: 1 });
    expect(await documentOf(id)).toMatchObject({
      extractionState: "extraction_unavailable",
      requeueCount: 5,
    });
    expect(await sweep.run()).toEqual(NOTHING);
    expect(await queue.getJob(`ocr-${id}`)).toBeUndefined();
  });

  it("is shown as not read if its job has waited for a day", async () => {
    const early = await withoutJob(25 * HOUR);
    await addJob(early, 23 * HOUR);
    expect(await sweep.run()).toEqual(NOTHING);
    const id = await withoutJob(26 * HOUR);
    await addJob(id, 25 * HOUR);
    expect(await sweep.run()).toEqual({ ...NOTHING, gaveUp: 1 });
    expect((await documentOf(id)).extractionState).toBe("extraction_unavailable");
    // The worker still reads it if it gets to it.
    expect(await (await queue.getJob(`ocr-${id}`))?.getState()).toBe("waiting");
  });

  it.each([
    ["first", { createdAt: ago(30 * 24 * HOUR) }],
    ["last", { requeueCount: 5, requeuedAt: ago(11 * MINUTE) }],
    ["last, a day ago,", { requeueCount: 5, requeuedAt: ago(25 * HOUR) }],
  ])("has a day from when its job was added, also on its %s turn", async (_which, state) => {
    const id = await withoutJob(48 * HOUR, state);
    await addJob(id);
    expect(await sweep.run()).toEqual(NOTHING);
    expect((await documentOf(id)).extractionState).toBe("ocr_pending");
    await (await queue.getJob(`ocr-${id}`))?.remove();
    await addJob(id, 25 * HOUR);
    expect(await sweep.run()).toEqual({ ...NOTHING, gaveUp: 1 });
  });

  it("gets its turn after others that fail", async () => {
    const ids = await Promise.all(Array.from({ length: 4 }, () => withoutJob(HOUR)));
    const [noAnswer, notSaved, ...others] = ids.sort();
    const getJob = queue.getJob.bind(queue);
    vi.spyOn(queue, "getJob").mockImplementation((id) =>
      id === `ocr-${noAnswer}` ? Promise.reject(new Error(id)) : getJob(id),
    );
    const add = queue.add.bind(queue);
    vi.spyOn(queue, "add").mockImplementation((name, data, options) =>
      data.documentId === notSaved ? Promise.reject(new Error(notSaved)) : add(name, data, options),
    );
    const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 2, failed: 2 });
    for (const id of others) expect(await getJob(`ocr-${id}`)).toBeDefined();
    expect(warn).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([
      [
        "codes_deleted=0 names_deleted=0 requeued=2 gave_up=0 failed=2 files_deleted=0 files_left=0",
      ],
    ]);
  });

  describe("of someone whose account is not ready", () => {
    const withdraw = () =>
      owner.consentRecord.updateMany({
        where: { userId: user.userId, kind: "health_data" },
        data: { withdrawnAt: new Date() },
      });
    const agreeAgain = () =>
      owner.consentRecord.updateMany({
        where: { userId: user.userId },
        data: { withdrawnAt: null },
      });
    afterEach(agreeAgain);

    it("is left alone however long it takes, and has its turn once it is ready", async () => {
      const [lost, lastTurn, oldJob] = [
        await withoutJob(HOUR),
        await withoutJob(48 * HOUR, { requeueCount: 4, requeuedAt: ago(47 * HOUR) }),
        await withoutJob(48 * HOUR, { requeueCount: 5, requeuedAt: ago(47 * HOUR) }),
      ];
      await addJob(oldJob, 47 * HOUR);
      const before = await owner.vaultDocument.findMany({ orderBy: { id: "asc" } });
      await withdraw();
      expect(await sweep.run()).toEqual(NOTHING);
      expect(await sweep.run()).toEqual(NOTHING);
      expect(await owner.vaultDocument.findMany({ orderBy: { id: "asc" } })).toEqual(before);
      expect(await queue.getJob(`ocr-${lost}`)).toBeUndefined();

      await (await queue.getJob(`ocr-${oldJob}`))?.remove();
      await owner.vaultDocument.delete({ where: { id: oldJob } });
      await agreeAgain();
      expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 2 });
      expect(await queue.getJob(`ocr-${lastTurn}`)).toBeDefined();
    });

    it("is not given up if they withdraw while the sweep looks at it", async () => {
      const id = await withoutJob(48 * HOUR);
      await addJob(id, 25 * HOUR);
      const getJob = queue.getJob.bind(queue);
      vi.spyOn(queue, "getJob").mockImplementationOnce(async (jobId) => {
        await withdraw();
        return getJob(jobId);
      });
      expect(await sweep.run()).toEqual(NOTHING);
      expect((await documentOf(id)).extractionState).toBe("ocr_pending");
    });

    it("does not take the turns of others", async () => {
      const other = await createUser(db, `${randomUUID()}@example.com`);
      const { id: _id, ...document } = await documentOf(await withoutJob(HOUR));
      await owner.vaultDocument.createMany({ data: Array.from({ length: 150 }, () => document) });
      const { userId, profileId } = other;
      const id = await withoutJob(HOUR, { userId, profileId });
      await withdraw();
      expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 1 });
      expect(await queue.getJob(`ocr-${id}`)).toBeDefined();
    });
  });

  it("loses no turn while Redis is down, and is not given up for that", async () => {
    const id = await withoutJob(48 * HOUR);
    const connection = new IORedis("redis://127.0.0.1:23599", {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    connection.on("error", () => {});
    const down = new Queue(queue.name, { connection });
    down.on("error", () => {});
    const server = new DocumentSweepService(
      app.get(SystemDbService),
      app.get(StorageService),
      down,
      app.get(EmailService),
    );
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    expect(await server.run()).toEqual(NOTHING);
    expect(warn.mock.calls).toEqual([["sweep of documents stopped early: NoAnswerFromRedis"]]);
    connection.disconnect();
    expect(await documentOf(id)).toMatchObject({
      extractionState: "ocr_pending",
      requeueCount: 0,
    });
    expect(await sweep.run()).toEqual({ ...NOTHING, requeued: 1 });
  }, 15_000);
});

describe("a stored file", () => {
  const files = async () =>
    (await readdir(uploads, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);

  /** As if the API had stopped after storing the file. Returns the file's name. */
  async function stopBeforeSaving(): Promise<string> {
    vi.spyOn(app.get(AuditService), "write").mockRejectedValueOnce(new Error("stopped"));
    vi.spyOn(app.get(StorageService), "delete").mockRejectedValueOnce(new Error("stopped"));
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
    await upload().expect(500);
    const [name = ""] = await files();
    return name;
  }
  const age = (ms: number) => owner.pendingUpload.updateMany({ data: { createdAt: ago(ms) } });

  it("is deleted a day later if its document was never saved", async () => {
    const name = await stopBeforeSaving();
    expect(name).not.toBe("");
    await age(23 * HOUR);
    expect(await sweep.run()).toEqual(NOTHING);
    expect(await files()).toEqual([name]);

    await age(25 * HOUR);
    const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
    expect(await sweep.run()).toEqual({ ...NOTHING, filesDeleted: 1 });
    expect(await files()).toEqual([]);
    expect(await owner.pendingUpload.count()).toBe(0);
    // Counts only
    expect(log.mock.calls).toEqual([
      [
        "codes_deleted=0 names_deleted=0 requeued=0 gave_up=0 failed=0 files_deleted=1 files_left=0",
      ],
    ]);
  });

  it("is tried again if it can't be deleted", async () => {
    const name = await stopBeforeSaving();
    await age(25 * HOUR);
    vi.spyOn(app.get(StorageService), "delete").mockRejectedValueOnce(new Error(name));
    const log = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
    expect(await sweep.run()).toEqual({ ...NOTHING, filesLeft: 1 });
    expect(JSON.stringify(log.mock.calls)).not.toContain(name);
    expect(await sweep.run()).toEqual({ ...NOTHING, filesDeleted: 1 });
    expect(await files()).toEqual([]);
  });

  it("is kept if it has a document, or if nothing is known about it", async () => {
    const { id } = (await upload().expect(201)).body;
    expect(await owner.pendingUpload.count()).toBe(0);
    await owner.vaultDocument.update({
      where: { id },
      data: { createdAt: ago(1000 * HOUR), extractionState: "review_pending" },
    });
    await app.get(StorageService).put("users/x/documents/y", Buffer.from("x"), "text/plain");
    expect(await sweep.run()).toEqual(NOTHING);
    expect((await files()).sort()).toEqual([id, "y"].sort());
  });

  it("is deleted soon after its owner's account", async () => {
    const email = "deleted@example.com";
    const other = await createUser(db, email);
    await upload(other).expect(201);
    const { id } = (await upload().expect(201)).body;
    await owner.$queryRaw`SELECT app.delete_account(${other.userId}, ${email})`;
    expect(await sweep.run()).toEqual({ ...NOTHING, filesDeleted: 1 });
    expect(await files()).toEqual([id]);
    expect(await owner.pendingUpload.count()).toBe(0);
  });

  it("never gets a document once it is about to be deleted", async () => {
    const storage = app.get(StorageService);
    const put = storage.put.bind(storage);
    vi.spyOn(storage, "put").mockImplementationOnce(async (...file) => {
      await put(...file);
      await age(25 * HOUR);
      expect(await sweep.run()).toEqual({ ...NOTHING, filesDeleted: 1 });
    });
    await upload().expect(500);
    expect(await owner.vaultDocument.count()).toBe(0);
    expect(await files()).toEqual([]);
  });
});

it("sweeps a minute after the start, then 10 minutes after each one ends", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    const service = new DocumentSweepService(
      app.get(SystemDbService),
      app.get(StorageService),
      queue,
      app.get(EmailService),
    );
    let end = (_: typeof NOTHING) => {};
    const run = vi
      .spyOn(service, "run")
      .mockImplementation(() => new Promise((done) => (end = done)));
    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(run).toHaveBeenCalledTimes(1);
    // Never two at a time
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(run).toHaveBeenCalledTimes(1);
    end(NOTHING);
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    expect(run).toHaveBeenCalledTimes(2);

    const stopped = service.onModuleDestroy();
    end(NOTHING);
    await stopped;
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(run).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
