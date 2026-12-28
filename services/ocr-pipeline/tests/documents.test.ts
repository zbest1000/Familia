// What the worker may change in Postgres, and what happens when Postgres is silent.

import { randomUUID } from "node:crypto";
import { type AddressInfo, connect, createServer, type Server, type Socket } from "node:net";

import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  createTestDb,
  createUser,
  type TestDb,
  waitUntilBlocked,
} from "../../../apps/api/tests/support/db";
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
  totalPages: 1,
  textLayerSource: "tesseract",
  durationMs: 1,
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

describe("a document of someone whose account is not ready", () => {
  const HELD = { ok: false, reason: "account_not_ready" };
  const withdraw = () =>
    owner.consentRecord.updateMany({
      where: { userId: user.userId, kind: "health_data" },
      data: { withdrawnAt: new Date() },
    });
  const restrict = (restrictedReason: string | null) =>
    owner.user.update({ where: { id: user.userId }, data: { restrictedReason } });
  const makeReady = async () => {
    await restrict(null);
    await owner.user.update({ where: { id: user.userId }, data: { country: "US" } });
    await owner.consentRecord.updateMany({
      where: { userId: user.userId },
      data: { withdrawnAt: null },
    });
  };
  afterEach(makeReady);

  const text = async () => resultWith("read");
  const requeueCount = async ({ documentId: id }: { documentId: string }) =>
    (await owner.vaultDocument.findUniqueOrThrow({ where: { id } })).requeueCount;

  it.each([
    ["withdrew", withdraw],
    ["is restricted", () => restrict("under_18")],
    [
      "has no country",
      () => owner.user.update({ where: { id: user.userId }, data: { country: null } }),
    ],
  ])("is not downloaded or read when they %s, until they are ready", async (_, change) => {
    const doc = await waiting();
    await change();
    const readDocument = vi.fn(async () => ({ buffer: Buffer.from("x"), contentType: null }));
    const read = vi.fn(text);
    const log = { info: () => {}, warn: () => {}, error: () => {} };
    const process = createProcessor({ documents, readDocument, read, log });
    // Also when its last try is over, as after workers that died.
    for (const attempt of [1, 3, 4]) expect(await process(jobFor(doc, attempt))).toEqual(HELD);
    expect(readDocument).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(await saved(doc)).toEqual({ state: "ocr_pending", text: undefined });

    await makeReady();
    expect(await process(jobFor(doc))).toMatchObject({ ok: true });
    expect(await saved(doc)).toEqual({ state: "review_pending", text: "read" });
  });

  it.each([
    ["it was read", text],
    ["it has no text", async () => resultWith(" ")],
    ["it can't be read", async () => Promise.reject(new Error("x"))],
  ])("keeps waiting when they withdraw while %s", async (_, outcome) => {
    const doc = await waiting();
    const processed = processor(async () => {
      await withdraw();
      return outcome();
    })(jobFor(doc, 3));
    expect(await processed).toEqual(HELD);
    expect(await saved(doc)).toEqual({ state: "ocr_pending", text: undefined });
  });

  it("is not saved when they withdraw at the moment of saving", async () => {
    const doc = await waiting();
    let saving: Promise<unknown> = Promise.resolve();
    await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${user.userId}, true)`;
      await tx.$executeRaw`SELECT app.withdraw_consent('health_data')`;
      // It began before the withdrawal is saved, and must wait to see it.
      saving = documents.stageForReview(doc, {
        kind: "lab_report",
        modelVersion: "test",
        overallConfidence: 0.7,
        pageCount: 1,
        data: { rawText: "too late" },
      });
      saving.catch(() => {});
      await waitUntilBlocked(owner, 1);
    });
    await expect(saving).rejects.toThrow("AccountNotReady");
    expect(await saved(doc)).toEqual({ state: "ocr_pending", text: undefined });
  });

  it("gets back the turn that the sweep gave it", async () => {
    const doc = await waiting();
    await owner.vaultDocument.update({ where: { id: doc.documentId }, data: { requeueCount: 5 } });
    await withdraw();
    expect(await processor(text)(jobFor(doc))).toEqual(HELD);
    expect(await requeueCount(doc)).toBe(4);
    // It had none from the sweep.
    const first = await waiting();
    expect(await processor(text)(jobFor(first))).toEqual(HELD);
    expect(await requeueCount(first)).toBe(0);
  });

  it("waits again if the sweep had given it up before its job began", async () => {
    const doc = await waiting();
    await setState(doc, "extraction_unavailable");
    await withdraw();
    expect(await processor(text)(jobFor(doc))).toEqual(HELD);
    expect((await saved(doc)).state).toBe("ocr_pending");
  });

  it("stays as it is if it was read before", async () => {
    const doc = await waiting();
    await processor(text)(jobFor(doc));
    await setState(doc, "review_accepted");
    await withdraw();
    await processor(text)(jobFor(doc));
    expect(await saved(doc)).toEqual({ state: "review_accepted", text: "read" });
  });
});

/** A store whose connection can go silent without closing. */
async function silentStore() {
  const url = new URL(db.workerUrl);
  const { hostname, port } = url;
  const sockets: Socket[] = [];
  const line = { silent: false, silentBefore: "" };
  const proxy: Server = createServer((client) => {
    const server = connect(Number(port), hostname);
    sockets.push(client, server);
    client.on("data", (data) => {
      if (line.silentBefore && data.includes(line.silentBefore)) line.silent = true;
      if (!line.silent) server.write(data);
    });
    server.on("data", (data) => !line.silent && client.write(data));
    for (const socket of [client, server]) socket.on("error", () => {});
  });
  await new Promise<void>((done) => proxy.listen(0, "127.0.0.1", done));
  url.hostname = "127.0.0.1";
  url.port = String((proxy.address() as AddressInfo).port);
  // The proxy looks for words in the messages, which it could not in encrypted ones.
  url.searchParams.set("sslmode", "disable");
  const store = new DocumentStore(url.href);
  const close = async () => {
    sockets.forEach((socket) => socket.destroy());
    proxy.close();
    await store.close();
  };
  return { store, line, close };
}

it("gives up on a silent connection, and works again on a new one", async () => {
  const { store, line, close } = await silentStore();
  try {
    const doc = await waiting();
    expect(await store.find(doc)).not.toBeNull();
    line.silent = true;
    const start = Date.now();
    await expect(store.find(doc)).rejects.toThrow();
    expect(Date.now() - start).toBeLessThan(25_000);
    line.silent = false;
    await vi.waitFor(async () => expect(await store.find(doc)).not.toBeNull(), 20_000);
  } finally {
    await close();
  }
}, 60_000);

it("does not keep a document locked when the connection goes silent before the COMMIT", async () => {
  const { store, line, close } = await silentStore();
  const found = { kind: "lab_report", modelVersion: "test", overallConfidence: 0.7, pageCount: 1 };
  try {
    const doc = await waiting();
    line.silentBefore = "COMMIT";
    await expect(
      store.stageForReview(doc, { ...found, data: { rawText: "lost" } }),
    ).rejects.toThrow();
    expect(line.silent).toBe(true);
    // The API waits 30 seconds before the next try.
    await vi.waitFor(
      async () =>
        expect(await documents.stageForReview(doc, { ...found, data: { rawText: "saved" } })).toBe(
          true,
        ),
      30_000,
    );
    expect(await saved(doc)).toEqual({ state: "review_pending", text: "saved" });
  } finally {
    await close();
  }
}, 90_000);

it.each(["discharge_summary", "imaging_report", "generic_medical", "non_medical"])(
  "keeps the kind %s that the person chose",
  async (kind) => {
    const doc = await waiting();
    await owner.vaultDocument.update({ where: { id: doc.documentId }, data: { kind } });
    await processor(async () => resultWith("LDL 110"))(jobFor(doc));
    const { kind: now, stagedExtraction } = await owner.vaultDocument.findUniqueOrThrow({
      where: { id: doc.documentId },
      include: { stagedExtraction: true },
    });
    expect([now, stagedExtraction?.kind]).toEqual([kind, kind]);
    expect(stagedExtraction?.data).toMatchObject({ kind });
  },
);

it("keeps the kind lab_report for a text without lab values", async () => {
  const doc = await waiting();
  await processor(async () => resultWith("nothing known"))(jobFor(doc));
  const staged = await owner.stagedExtraction.findUniqueOrThrow({
    where: { documentId: doc.documentId },
  });
  expect(staged.kind).toBe("lab_report");
});

it("saves how many pages there are, and how many of them were read", async () => {
  const doc = await waiting();
  const read = async () => ({ ...resultWith("text"), pages: 20, totalPages: 22 });
  await processor(read)(jobFor(doc));
  const { pageCount, stagedExtraction } = await owner.vaultDocument.findUniqueOrThrow({
    where: { id: doc.documentId },
    include: { stagedExtraction: true },
  });
  expect(pageCount).toBe(22);
  expect(stagedExtraction?.data).toMatchObject({ pages: 20, totalPages: 22 });
});
