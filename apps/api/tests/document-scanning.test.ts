// Upload to finished scan, with the real worker process and its own restricted
// database user.

import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { PrismaClient } from "@prisma/client";
import { QueueEvents } from "bullmq";
import PDFDocument from "pdfkit";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";
import type { Job, Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;

const WORKER_ROOT = resolve(__dirname, "../../../services/ocr-pipeline");
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
let queue: Queue;
let events: QueueEvents;
let worker: ChildProcess;
let workerOutput = "";
let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-scanning-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  // A queue of its own: other workers on this Redis server must not take the jobs.
  process.env.OCR_QUEUE_NAME = `ocr-test-${randomUUID()}`;
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
  queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  const { hostname, port } = new URL(REDIS_URL);
  events = new QueueEvents(queue.name, {
    connection: { host: hostname, port: Number(port || 6379) },
  });
  await events.waitUntilReady();
  worker = startWorker({ WORKER_DATABASE_URL: db.workerUrl });
});

afterAll(async () => {
  if (worker && worker.exitCode === null) {
    const exited = new Promise((done) => worker.once("exit", done));
    worker.kill("SIGTERM");
    await exited;
  }
  await events?.close();
  await queue?.obliterate({ force: true });
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
});

/** The worker's whole environment: it gets no other database URL. */
function startWorker(databaseUrl: Record<string, string>): ChildProcess {
  const tsx = createRequire(join(WORKER_ROOT, "package.json")).resolve("tsx");
  const child = spawn(process.execPath, ["--import", tsx, "src/index.ts"], {
    cwd: WORKER_ROOT,
    env: {
      PATH: process.env.PATH,
      REDIS_URL,
      OCR_QUEUE_NAME: process.env.OCR_QUEUE_NAME,
      LOCAL_STORAGE_ROOT: uploads,
      ...databaseUrl,
    },
  });
  const collect = (chunk: Buffer) => (workerOutput += chunk.toString());
  child.stdout?.on("data", collect);
  child.stderr?.on("data", collect);
  return child;
}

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
      timeout: 25_000,
      interval: 200,
    });
  } catch (err) {
    throw new Error(`${(err as Error).message}\nWorker output:\n${workerOutput}`);
  }
  const doc = await documentOf(a, id);
  const names = doc.extraction.data.analytes.map((x: { name: string }) => x.name);
  expect(names).toEqual(expect.arrayContaining(["HbA1c", "Cholesterol (total)"]));

  await http()
    .post(`/vault/documents/${id}/extraction/accept`)
    .set("Authorization", `Bearer ${a.bearer}`)
    .expect(201);
  expect((await documentOf(a, id)).extractionState).toBe("review_accepted");
}, 40_000);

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
    return job.waitUntilFinished(events, 20_000);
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
}, 45_000);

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
  workerOutput = "";
  const child = startWorker({ DATABASE_URL: db.appUrl });
  // If it does start, stop it: the exit code is then null.
  const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
  const code = await new Promise((done) => child.once("exit", done));
  clearTimeout(timer);
  expect(code).toBe(1);
  expect(workerOutput).toContain("WORKER_DATABASE_URL is required");
});
