// The real worker process with real Tesseract, Postgres and Redis, and no way to
// reach another computer.

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { PrismaClient } from "@prisma/client";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createTestDb, createUser, type TestDb } from "../../../apps/api/tests/support/db";
import { startWorker } from "../../../apps/api/tests/support/worker";

import { brokenPicture, pdfWithText, picture, scannedPdf } from "./support/files";
import { noNetwork } from "./support/no-network";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const TITLE = "Secret title";

let folder: string;
let network: ReturnType<typeof noNetwork>;
let db: TestDb;
let owner: PrismaClient;
let user: Awaited<ReturnType<typeof createUser>>;
let redis: IORedis;
let queue: Queue;
let worker: ReturnType<typeof startWorker>;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "ocr-worker-"));
  network = noNetwork(folder);
  process.env.JWT_SECRET ??= randomUUID();
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  user = await createUser(db, "a@example.com");
  redis = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
  queue = new Queue(`ocr-test-${randomUUID()}`, { connection: redis });
  worker = startWorker({
    WORKER_DATABASE_URL: db.workerUrl,
    REDIS_URL,
    OCR_QUEUE_NAME: queue.name,
    LOCAL_STORAGE_ROOT: folder,
    NODE_OPTIONS: network.nodeOptions,
  });
}, 60_000);

afterAll(async () => {
  if (worker && worker.child.exitCode === null) {
    const exited = new Promise((done) => worker.child.once("exit", done));
    // A job that never ends would hold up a polite stop.
    worker.child.kill("SIGKILL");
    await exited;
  }
  await queue?.obliterate({ force: true });
  await queue?.close();
  await redis?.quit();
  await owner?.$disconnect();
  await db?.drop();
  await rm(folder, { recursive: true, force: true });
});

async function upload(
  content: Buffer | null,
  contentType: string,
  attempts?: number,
): Promise<string> {
  const id = randomUUID();
  const storageKey = `users/${user.userId}/documents/${id}`;
  if (content) {
    await mkdir(dirname(join(folder, storageKey)), { recursive: true });
    await writeFile(join(folder, storageKey), content);
  }
  await owner.vaultDocument.create({
    data: {
      id,
      userId: user.userId,
      profileId: user.profileId,
      kind: "lab_report",
      title: TITLE,
      storageKey,
      contentType,
      sizeBytes: content?.length ?? 1,
      contentHash: "synthetic",
      source: "manual",
      extractionState: "ocr_pending",
    },
  });
  await queue.add(
    "extract",
    { documentId: id, userId: user.userId },
    { jobId: `ocr-${id}`, attempts },
  );
  return id;
}

const read = (id: string) =>
  owner.vaultDocument.findUniqueOrThrow({ where: { id }, include: { stagedExtraction: true } });

async function endsAs(id: string, state: string) {
  try {
    await vi.waitFor(async () => expect((await read(id)).extractionState).toBe(state), {
      timeout: 50_000,
      interval: 200,
    });
  } catch (err) {
    throw new Error(`${(err as Error).message}\nAsked for: ${network.asked()}\n${worker.output()}`);
  }
  return read(id);
}

it("is really cut off, in threads too", async () => {
  const control = noNetwork(await mkdtemp(join(folder, "control-")));
  const ask = `require("node:http").get("http://blocked.example.invalid"); setTimeout(process.exit, 200)`;
  const inThread = `new (require("node:worker_threads").Worker)(${JSON.stringify(ask)}, { eval: true })`;
  await promisify(execFile)(process.execPath, ["--eval", inThread], {
    env: { ...process.env, NODE_OPTIONS: control.nodeOptions },
    timeout: 50_000,
  });
  expect(control.asked()).toEqual(["blocked.example.invalid"]);
});

it("reads photos and scanned PDFs, two at a time, without another computer", async () => {
  const ids = [
    await upload(picture(), "image/png"),
    await upload(picture(), "image/png"),
    await upload(scannedPdf(2), "application/pdf"),
  ];
  for (const id of ids) {
    const doc = await endsAs(id, "review_pending");
    const data = doc.stagedExtraction?.data as { rawText: string };
    expect(data.rawText).toContain("Cholesterol: 195");
    expect(data.rawText).toContain("LDL: 110 mg/dL");
    // Lab values are not stored: see the roadmap.
    expect(Object.keys(data)).not.toContain("analytes");
  }
  expect(network.asked()).toEqual([]);
}, 120_000);

it("says that a broken file could not be read, and reads the next one", async () => {
  const broken = [
    await upload(brokenPicture(), "image/png"),
    await upload(Buffer.from("%PDF-1.7 and nothing else"), "application/pdf"),
    await upload(Buffer.from("a sentence nobody may log"), "text/plain"),
    await upload(null, "image/png"),
  ];
  const good = await upload(picture(), "image/png");
  for (const id of broken) await endsAs(id, "extraction_unavailable");
  await endsAs(good, "review_pending");
  for (const id of broken) expect(await queue.getJobState(`ocr-${id}`)).toBe("failed");
}, 120_000);

it.each([
  // Cut after 50,000 characters, which is in the middle of an emoji.
  ["an emoji at the cut", `x${"~".repeat(25_100)}`, `x${"\u{1F600}".repeat(24_999)}\uFFFD`],
  ["NUL characters", `LDL: ^110 mg/dL ${"and more ".repeat(5)}`, "LDL: 110 mg/dL and more"],
])(
  "saves a text with %s",
  async (_, text, saved) => {
    const id = await upload(pdfWithText(text), "application/pdf");
    const { stagedExtraction } = await endsAs(id, "review_pending");
    const { rawText } = stagedExtraction?.data as { rawText: string };
    expect(rawText.slice(0, saved.length) === saved).toBe(true);
  },
  60_000,
);

it("ends as failed when Postgres refuses the text on every try", async () => {
  await owner.$executeRawUnsafe(`ALTER TABLE "StagedExtraction" ADD CONSTRAINT refuse
    CHECK ("data"->>'rawText' NOT LIKE '%REFUSED%')`);
  const text = `REFUSED ${"and more ".repeat(5)}`;
  const id = await upload(pdfWithText(text), "application/pdf", 3);
  await endsAs(id, "extraction_unavailable");
  await vi.waitFor(async () => expect(await queue.getJobState(`ocr-${id}`)).toBe("failed"), 15_000);
  const lines = worker.output().split("\n");
  const last = lines.find((line) => line.includes(id) && line.includes("marked unavailable"));
  expect(JSON.parse(last ?? "{}")).toMatchObject({
    attempt: 3,
    errorClass: expect.stringContaining("Prisma"),
  });
}, 60_000);

it("leaves an accepted review alone when the job is delivered twice", async () => {
  const id = await upload(picture(), "image/png");
  const { stagedExtraction } = await endsAs(id, "review_pending");
  await owner.vaultDocument.update({ where: { id }, data: { extractionState: "review_accepted" } });
  await queue.add("extract", { documentId: id, userId: user.userId }, { jobId: "again" });
  await vi.waitFor(async () => expect(await queue.getJobState("again")).toBe("completed"), 20_000);
  const after = await read(id);
  expect(after.extractionState).toBe("review_accepted");
  expect(after.stagedExtraction).toEqual(stagedExtraction);
}, 60_000);

it("logs document IDs, never a document's text, title or storage key", () => {
  const output = worker.output();
  expect(output).toContain('"documentId"');
  for (const secret of [
    "Cholesterol",
    "mg/dL",
    "sentence nobody",
    "REFUSED",
    TITLE,
    "users/",
    " at ",
  ]) {
    expect(output).not.toContain(secret);
  }
});
