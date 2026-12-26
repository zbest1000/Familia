// What the worker may change in Postgres, and what happens when Postgres is silent.

import { randomUUID } from "node:crypto";
import { type AddressInfo, connect, createServer, type Server, type Socket } from "node:net";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createTestDb, createUser, type TestDb } from "../../../apps/api/tests/support/db";
import { DocumentStore } from "../src/documents";
import { createProcessor } from "../src/process-job";

import type { ExtractionResult } from "../src/answer";

let db: TestDb;
let owner: PrismaClient;
let documents: DocumentStore;
let user: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
  process.env.JWT_SECRET ??= randomUUID();
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  documents = new DocumentStore(db.workerUrl);
  user = await createUser(db, "a@example.com");
}, 60_000);
afterAll(async () => {
  await documents?.close();
  await owner?.$disconnect();
  await db?.drop();
});

async function waiting(): Promise<{ documentId: string; userId: string }> {
  const { id } = await owner.vaultDocument.create({
    data: {
      userId: user.userId,
      profileId: user.profileId,
      kind: "lab_report",
      title: "Lab",
      storageKey: randomUUID(),
      contentType: "image/png",
      sizeBytes: 1,
      contentHash: "synthetic",
      source: "manual",
      extractionState: "ocr_pending",
    },
  });
  return { documentId: id, userId: user.userId };
}

const resultWith = (rawText: string): ExtractionResult => ({
  rawText,
  rawTextLength: rawText.length,
  pages: 1,
  textLayerSource: "tesseract",
  durationMs: 1,
  analytes: [],
  modelVersion: "test",
});

const processor = (read: () => Promise<ExtractionResult>) =>
  createProcessor({
    documents,
    readDocument: async () => ({ buffer: Buffer.from("x"), contentType: null }),
    read,
    log: { info: () => {}, warn: () => {}, error: () => {} },
  });

const jobFor = (data: object, attemptsStarted = 1) =>
  ({ data, attemptsStarted, opts: { attempts: 3 } }) as never;

const setState = ({ documentId: id }: { documentId: string }, extractionState: string) =>
  owner.vaultDocument.update({ where: { id }, data: { extractionState } });

async function saved({ documentId: id }: { documentId: string }) {
  const doc = await owner.vaultDocument.findUniqueOrThrow({
    where: { id },
    include: { stagedExtraction: true },
  });
  const data = doc.stagedExtraction?.data as { rawText: string } | undefined;
  return { state: doc.extractionState, text: data?.rawText };
}

it.each(["review_pending", "review_accepted", "review_rejected"])(
  "does not read a document again that is in %s",
  async (state) => {
    const doc = await waiting();
    await processor(async () => resultWith("first"))(jobFor(doc));
    await setState(doc, state);
    const read = vi.fn(async () => resultWith("second"));
    // Delivered again, also when that was the last try: the worker died after it saved.
    for (const attempt of [1, 4]) {
      expect(await processor(read)(jobFor(doc, attempt))).toEqual({
        ok: false,
        reason: "already_read",
      });
    }
    expect(read).not.toHaveBeenCalled();
    expect(await saved(doc)).toEqual({ state, text: "first" });
  },
);

it.each([
  ["reads it", async () => resultWith("from the slow worker")],
  ["cannot read it", async () => Promise.reject(new Error("x"))],
])("keeps an accepted review when a frozen worker wakes up and %s", async (_, outcome) => {
  const doc = await waiting();
  const slow = processor(async () => {
    // Meanwhile another worker reads the document, and its owner accepts.
    await processor(async () => resultWith("accepted"))(jobFor(doc, 2));
    await setState(doc, "review_accepted");
    return outcome();
  });
  expect(await slow(jobFor(doc, 3))).toEqual({ ok: false, reason: "already_read" });
  expect(await saved(doc)).toEqual({ state: "review_accepted", text: "accepted" });
});

it("saves a text after another worker had given the document up", async () => {
  const doc = await waiting();
  await processor(async () => {
    await documents.markUnavailable(doc);
    return resultWith("read after all");
  })(jobFor(doc));
  expect(await saved(doc)).toEqual({ state: "review_pending", text: "read after all" });
});

it("gives up on a silent connection, and works again on a new one", async () => {
  const { hostname, port } = new URL(db.workerUrl);
  let silent = false;
  const sockets: Socket[] = [];
  const proxy: Server = createServer((client) => {
    const server = connect(Number(port), hostname);
    sockets.push(client, server);
    client.on("data", (data) => !silent && server.write(data));
    server.on("data", (data) => !silent && client.write(data));
    for (const socket of [client, server]) socket.on("error", () => {});
  });
  await new Promise<void>((done) => proxy.listen(0, "127.0.0.1", done));
  const url = new URL(db.workerUrl);
  url.hostname = "127.0.0.1";
  url.port = String((proxy.address() as AddressInfo).port);
  const store = new DocumentStore(url.href);
  try {
    const doc = await waiting();
    expect(await store.find(doc)).not.toBeNull();
    silent = true;
    const start = Date.now();
    await expect(store.find(doc)).rejects.toThrow();
    expect(Date.now() - start).toBeLessThan(25_000);
    silent = false;
    await vi.waitFor(async () => expect(await store.find(doc)).not.toBeNull(), 20_000);
  } finally {
    sockets.forEach((socket) => socket.destroy());
    proxy.close();
    await store.close();
  }
}, 60_000);
