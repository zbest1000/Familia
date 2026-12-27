// Upload to finished scan, with the real worker process and its own restricted
// database user.

import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import { QueueEvents } from "bullmq";
import PDFDocument from "pdfkit";
import IORedis from "ioredis";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startWorker } from "./support/worker";

import type { INestApplication } from "@nestjs/common";
import type { Job, Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;

/** Another database than usual: the API and the worker must both use its number. */
const REDIS_URL = new URL("/5", process.env.REDIS_URL ?? "redis://localhost:6379").href;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
let queue: Queue;
let events: QueueEvents;
let redis: IORedis;
let worker: ReturnType<typeof startWorker>;
let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-scanning-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  process.env.REDIS_URL = REDIS_URL;
  // A queue of its own: other workers on this Redis server must not take the jobs.
  process.env.OCR_QUEUE_NAME = `ocr-test-${randomUUID()}`;
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
  queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  redis = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
  events = new QueueEvents(queue.name, { connection: redis });
  await events.waitUntilReady();
  worker = startWorker({
    WORKER_DATABASE_URL: db.workerUrl,
    OCR_QUEUE_NAME: queue.name,
    LOCAL_STORAGE_ROOT: uploads,
  });
});

afterAll(async () => {
  if (worker && worker.child.exitCode === null) {
    const exited = new Promise((done) => worker.child.once("exit", done));
    worker.child.kill("SIGTERM");
    await exited;
  }
  await events?.close();
  await redis?.quit();
  await queue?.obliterate({ force: true });
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
});

function pdfWith(text: string): Promise<Buffer> {
  return new Promise((done) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => done(Buffer.concat(chunks)));
    doc.text(text);
    doc.end();
  });
}

const http = () => request(app.getHttpServer());

async function upload(user: TestUser): Promise<string> {
  const res = await http()
    .post("/vault/documents")
    .set("Authorization", `Bearer ${user.bearer}`)
    .field("kind", "lab_report")
    .attach("file", await pdfWith("Lab report. HbA1c: 6.7 %. Cholesterol: 195 mg/dL"), {
      filename: "lab.pdf",
      contentType: "application/pdf",
    })
    .expect(201);
  return res.body.id;
}

async function documentOf(user: TestUser, id: string) {
  const res = await http()
    .get(`/vault/documents/${id}`)
    .set("Authorization", `Bearer ${user.bearer}`)
    .expect(200);
  return res.body;
}

it("scans an uploaded document, for its owner to accept", async () => {
  const id = await upload(a);
  // Asked of the database, because the API limits how often a route is called.
  const state = async () =>
    (await owner.vaultDocument.findUniqueOrThrow({ where: { id } })).extractionState;
  try {
    await vi.waitFor(async () => expect(await state()).toBe("review_pending"), {
      timeout: 50_000,
      interval: 200,
    });
  } catch (err) {
    throw new Error(`${(err as Error).message}\nWorker output:\n${worker.output()}`);
  }
  expect(await documentOf(a, id)).toMatchObject({ pagesRead: 1, pageCount: 1, isTextCut: false });
  // Not from the API, which tells nobody what was read until there is a page to check it.
  const { data } = await owner.stagedExtraction.findUniqueOrThrow({ where: { documentId: id } });
  expect((data as { rawText: string }).rawText).toContain("HbA1c: 6.7 %");

  await http()
    .post(`/vault/documents/${id}/extraction/accept`)
    .set("Authorization", `Bearer ${a.bearer}`)
    .expect(201);
  expect((await documentOf(a, id)).extractionState).toBe("review_accepted");
}, 60_000);

it("reads a document whose job was never added", async () => {
  vi.spyOn(queue, "add").mockRejectedValueOnce(new Error("Redis was down"));
  const id = await upload(a);
  const createdAt = new Date(Date.now() - 11 * 60_000);
  await owner.vaultDocument.update({ where: { id }, data: { createdAt } });
  await app.get(DocumentSweepService, { strict: false }).run();
  await vi.waitFor(
    async () => {
      const { extractionState } = await owner.vaultDocument.findUniqueOrThrow({ where: { id } });
      expect(extractionState).toBe("review_pending");
    },
    { timeout: 50_000, interval: 200 },
  );
}, 60_000);

it("reads a document only after its owner has agreed again, without another upload", async () => {
  const person = await createUser(db, "agrees-again@example.com");
  const consent = (withdrawnAt: Date | null) =>
    owner.consentRecord.updateMany({
      where: { userId: person.userId, kind: "health_data" },
      data: { withdrawnAt },
    });
  const add = queue.add.bind(queue);
  vi.spyOn(queue, "add").mockImplementationOnce(async (...job) => {
    await consent(new Date());
    return add(...job);
  });
  const id = await upload(person);
  const job = await queue.getJob(`ocr-${id}`);
  expect(await job?.waitUntilFinished(events, 25_000)).toEqual({
    ok: false,
    reason: "account_not_ready",
  });
  const read = () =>
    owner.vaultDocument.findUniqueOrThrow({ where: { id }, include: { stagedExtraction: true } });
  expect(await read()).toMatchObject({ extractionState: "ocr_pending", stagedExtraction: null });

  await consent(null);
  const createdAt = new Date(Date.now() - 11 * 60_000);
  await owner.vaultDocument.update({ where: { id }, data: { createdAt } });
  await app.get(DocumentSweepService, { strict: false }).run();
  await vi.waitFor(async () => expect((await read()).extractionState).toBe("review_pending"), {
    timeout: 50_000,
    interval: 200,
  });
}, 90_000);

it("keeps its jobs in the Redis database that REDIS_URL names", async () => {
  const keysIn = async (db: number) => {
    const other = new IORedis(new URL(`/${db}`, REDIS_URL).href);
    try {
      return await other.keys(`bull:${queue.name}:*`);
    } finally {
      await other.quit();
    }
  };
  expect(await keysIn(5)).not.toEqual([]);
  expect(await keysIn(0)).toEqual([]);
});

it("does not touch a document when the job names another user, or none", async () => {
  const id = randomUUID();
  await owner.vaultDocument.create({
    data: {
      id,
      userId: a.userId,
      profileId: a.profileId,
      kind: "lab_report",
      title: "Lab",
      storageKey: `users/${a.userId}/documents/${id}`,
      contentType: "application/pdf",
      sizeBytes: 1,
      contentHash: "synthetic",
      source: "manual",
      extractionState: "ocr_pending",
    },
  });
  const run = async (data: Record<string, unknown>) => {
    const job: Job = await queue.add("extract", data);
    return job.waitUntilFinished(events, 25_000);
  };
  expect(await run({ documentId: id, userId: b.userId })).toEqual({
    ok: false,
    reason: "document_not_found",
  });
  await expect(run({ documentId: id })).rejects.toThrow("no owner");

  const doc = await owner.vaultDocument.findUniqueOrThrow({
    where: { id },
    include: { stagedExtraction: true },
  });
  expect(doc).toMatchObject({ extractionState: "ocr_pending", stagedExtraction: null });
}, 60_000);

it("shows the worker's database user nothing until it names an owner", async () => {
  const id = await upload(b);
  const client = new PrismaClient({ datasourceUrl: db.workerUrl });
  try {
    expect(await client.vaultDocument.findMany()).toEqual([]);
    expect(await client.stagedExtraction.findMany()).toEqual([]);
    const [, own] = await client.$transaction([
      client.$executeRaw`SELECT set_config('app.current_user_id', ${b.userId}, true)`,
      client.vaultDocument.findMany(),
    ]);
    expect(own.map((d) => d.id)).toEqual([id]);
    await expect(client.condition.findMany()).rejects.toThrow("permission denied");
  } finally {
    await client.$disconnect();
  }
});

it("does not start the worker with only the API's database URL", async () => {
  const { child, output } = startWorker({ DATABASE_URL: db.appUrl });
  // If it does start, stop it: the exit code is then null.
  const timer = setTimeout(() => child.kill("SIGKILL"), 50_000);
  const code = await new Promise((done) => child.once("exit", done));
  clearTimeout(timer);
  expect(code, output()).toBe(1);
  expect(output()).toContain("WORKER_DATABASE_URL is required");
}, 60_000);
