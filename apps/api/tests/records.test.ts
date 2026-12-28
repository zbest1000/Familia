// Signed-in requests over HTTP, with the restricted database users.

import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AuditService } from "../src/audit/audit.service";
import { NOTIFIER_QUEUE_TOKEN, OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { StorageService } from "../src/storage/storage.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;
type Method = "get" | "post" | "patch" | "delete";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-records-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
  // No jobs: another worker on this Redis server must not pick them up.
  for (const token of [OCR_QUEUE_TOKEN, NOTIFIER_QUEUE_TOKEN]) {
    vi.spyOn(app.get<Queue>(token, { strict: false }), "add").mockResolvedValue({} as never);
  }
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
});

function as(user: TestUser, method: Method, path: string) {
  const http = request(app.getHttpServer());
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  return http[method](path).set("Authorization", `Bearer ${user.bearer}`);
}

function upload(user: TestUser, title: string) {
  return as(user, "post", "/vault/documents")
    .field("kind", "mental_health")
    .field("title", title)
    .attach("file", Buffer.from("synthetic file"), {
      filename: "note.txt",
      contentType: "text/plain",
    });
}

async function storedFiles(): Promise<string[]> {
  const entries = await readdir(uploads, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => e.name);
}

it("creates, reads, changes and removes a user's own records", async () => {
  for (const path of ["/health/conditions", "/health/medications"]) {
    const created = await as(a, "post", path)
      .send({ name: "First name", status: "active" })
      .expect(201);
    const one = `${path}/${created.body.id}`;
    await as(a, "patch", one).send({ name: "Second name" }).expect(200);
    expect((await as(a, "get", one).expect(200)).body.name).toBe("Second name");
    const ids = async () =>
      (await as(a, "get", path).expect(200)).body.map((r: { id: string }) => r.id);
    expect(await ids()).toEqual([created.body.id]);

    // Another user cannot see the record, so it does not exist for them.
    await as(b, "get", one).expect(404);
    await as(b, "patch", one).send({ name: "Mine now" }).expect(404);
    await as(b, "delete", `${one}?permanent=true`).expect(404);

    await as(a, "delete", `${one}?permanent=true`).expect(200);
    expect(await ids()).toEqual([]);
  }
});

it("answers for another user's records as for a user that does not exist, and notes nothing", async () => {
  const before = await owner.auditEntry.count();
  for (const route of ["conditions", "medications", "allergies", "immunizations", "visits"]) {
    const list = (id: string) => as(b, "get", `/health/${route}?userId=${id}`).expect(404);
    const theirs = await list(a.userId);
    for (const id of ["00000000-0000-4000-8000-000000000000", "nobody", ""]) {
      expect((await list(id)).body).toEqual(theirs.body);
    }
  }
  expect(await owner.auditEntry.count()).toBe(before);

  // Their own is read, and noted, with the ID or without.
  await as(b, "get", `/health/conditions?userId=${b.userId}`).expect(200);
  await as(b, "get", "/health/conditions").expect(200);
  expect(await owner.auditEntry.count()).toBe(before + 2);
});

it.each([
  ["/health/check-ins?limit=", 200],
  ["/wearables/summary?days=", 90],
])("refuses a number that makes no sense in %s", async (path, most) => {
  for (const value of ["abc", "", "0", "-1", "1.5", `${most + 1}`, "1&x[]=1&limit=2&days=2"]) {
    const { body } = await as(a, "get", `${path}${value}`).expect(400);
    expect(body.error).toBe("validation_error");
  }
  await as(a, "get", `${path}${most}`).expect(200);
  await as(a, "get", path.replace(/\?.*/, "")).expect(200);
});

describe("a check-in with the ID of its draft", () => {
  const post = (user: TestUser, body: object) =>
    as(user, "post", "/health/check-ins")
      .send(body)
      .then(({ status, body: saved }) => ({ status, saved }));
  const changes = (user: TestUser) =>
    owner.auditEntry.findMany({
      where: { actorUserId: user.userId, eventType: { startsWith: "record." } },
      select: { eventType: true, subjectId: true },
      orderBy: { createdAt: "asc" },
    });

  it("is saved once, however often it is sent", async () => {
    const me = await createUser(db, "repeats@example.com");
    const draft = { draftId: randomUUID(), pain: 3, symptoms: ["headache"], freeText: "Zebra" };
    const first = await post(me, draft);
    expect(first.status).toBe(201);
    // The first answer was lost. Upper case is the same ID.
    for (const draftId of [draft.draftId, draft.draftId.toUpperCase()]) {
      expect(await post(me, { ...draft, draftId })).toEqual(first);
    }
    expect(await owner.checkIn.count({ where: { userId: me.userId } })).toBe(1);
    expect(await changes(me)).toEqual([{ eventType: "record.created", subjectId: first.saved.id }]);
  });

  it("is saved once when both arrive at the same moment", async () => {
    const me = await createUser(db, "repeats-at-once@example.com");
    for (let round = 1; round <= 5; round++) {
      const draft = { draftId: randomUUID(), pain: 3 };
      const answers = await Promise.all([1, 2, 3, 4].map(() => post(me, draft)));
      expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
      expect(new Set(answers.map(({ saved }) => saved.id)).size).toBe(1);
      expect(await owner.checkIn.count({ where: { userId: me.userId } })).toBe(round);
      expect(await changes(me)).toHaveLength(round);
    }
  });

  it("has the newest answers when they were changed before it was sent again", async () => {
    const me = await createUser(db, "repeats-changed@example.com");
    const draftId = randomUUID();
    const first = await post(me, { draftId, pain: 3, mental: 5, freeText: "Before" });
    const second = await post(me, { draftId, pain: 4, freeText: "After" });
    // Another version, so that a correction made from the first one is refused.
    const { updatedAt } = second.saved;
    expect(Date.parse(updatedAt)).toBeGreaterThan(Date.parse(first.saved.updatedAt));
    const now = { pain: 4, mental: null, freeText: "After", updatedAt };
    expect(second.saved).toEqual({ ...first.saved, ...now });
    const all = await owner.checkIn.findMany({ where: { userId: me.userId } });
    expect(all).toMatchObject([{ pain: 4, mental: null, freeText: "After" }]);
    expect((await changes(me)).map((c) => c.eventType)).toEqual([
      "record.created",
      "record.updated",
    ]);
  });

  it("keeps a correction when an earlier try arrives after it", async () => {
    const me = await createUser(db, "repeats-late@example.com");
    const saved = async (draftId: string) => {
      const { freeText } = await owner.checkIn.findFirstOrThrow({ where: { draftId } });
      return freeText;
    };
    for (const [arriving, expected] of [
      [[2, 1], "Try 2"],
      [[1, 3, 2], "Try 3"],
      [[1, 2, 3], "Try 3"],
    ] as const) {
      const draftId = randomUUID();
      for (const draftTry of arriving) {
        const { status } = await post(me, { draftId, draftTry, freeText: `Try ${draftTry}` });
        expect(status).toBe(201);
      }
      expect(await saved(draftId)).toBe(expected);
    }
    // They went back to what they had written first, and that was saved already.
    const draftId = randomUUID();
    await post(me, { draftId, draftTry: 1, freeText: "One" });
    await post(me, { draftId, draftTry: 3, freeText: "One" });
    await post(me, { draftId, draftTry: 2, freeText: "Two" });
    expect(await saved(draftId)).toBe("One");
    // A form that doesn't count is taken as it comes.
    await post(me, { draftId, freeText: "Not counted" });
    expect(await saved(draftId)).toBe("Not counted");
    for (const draftTry of [0, 1.5, -1, "2", 2 ** 31]) {
      expect((await post(me, { draftId, draftTry, pain: 1 })).status).toBe(400);
    }
  });

  it("keeps the latest try when two arrive at the same moment", async () => {
    const me = await createUser(db, "repeats-race@example.com");
    const kept: (string | null)[] = [];
    for (let round = 0; round < 40; round++) {
      const draftId = randomUUID();
      const send = (draftTry: number) =>
        post(me, { draftId, draftTry, freeText: `Try ${draftTry}` });
      await send(1);
      const answers = await Promise.all([send(3), send(2)]);
      expect(answers.map(({ status }) => status)).toEqual([201, 201]);
      const { freeText } = await owner.checkIn.findFirstOrThrow({ where: { draftId } });
      kept.push(freeText);
    }
    expect(kept.filter((text) => text !== "Try 3")).toEqual([]);
  });

  it("neither blocks nor shows anything with the ID of someone else", async () => {
    const [me, other] = [
      await createUser(db, "repeats-mine@example.com"),
      await createUser(db, "repeats-other@example.com"),
    ];
    const draftId = randomUUID();
    const theirs = await post(other, { draftId, freeText: "Private" });
    const mine = await post(me, { draftId, freeText: "Mine" });
    expect(mine.status).toBe(201);
    expect(mine.saved.id).not.toBe(theirs.saved.id);
    expect(JSON.stringify(mine)).not.toContain("Private");
    const kept = await owner.checkIn.findMany({ where: { draftId }, orderBy: { scoredAt: "asc" } });
    expect(kept.map((c) => [c.userId, c.freeText])).toEqual([
      [other.userId, "Private"],
      [me.userId, "Mine"],
    ]);
  });

  it("can be left out, and must be a real ID", async () => {
    const me = await createUser(db, "repeats-without@example.com");
    for (let i = 0; i < 2; i++) expect((await post(me, { pain: 3 })).status).toBe(201);
    expect(await owner.checkIn.count({ where: { userId: me.userId } })).toBe(2);
    for (const draftId of ["", "1", "x".repeat(36)]) {
      expect((await post(me, { pain: 3, draftId })).status).toBe(400);
    }
  });
});

it("saves check-ins, wearable samples and a doctor packet", async () => {
  await as(a, "post", "/health/check-ins").send({ physical: 7 }).expect(201);
  const { body: latest } = await as(a, "get", "/health/check-ins/latest").expect(200);
  // Nobody said how often they do it.
  expect(latest).toMatchObject({ physical: 7, cadence: null });
  await as(a, "post", "/health/check-ins").send({ pain: 1, cadence: "weekly" }).expect(201);
  expect((await as(a, "get", "/health/check-ins/latest").expect(200)).body.cadence).toBe("weekly");
  // Nor is one saved that says nothing.
  for (const nothing of [
    {},
    { symptoms: [] },
    { freeText: "  " },
    { cadence: "daily" },
    { symptoms: [""] },
    { symptoms: [" "], pain: 1 },
  ]) {
    await as(a, "post", "/health/check-ins").send(nothing).expect(400);
  }
  expect((await as(a, "get", "/health/check-ins").expect(200)).body).toHaveLength(2);

  // No pain is an answer, also alone. No answer is not "no pain".
  expect(latest.pain).toBeNull();
  for (const pain of [0, 10]) {
    await as(a, "post", "/health/check-ins").send({ pain }).expect(201);
    expect((await as(a, "get", "/health/check-ins/latest").expect(200)).body.pain).toBe(pain);
  }
  for (const pain of [-1, 11, 2.5]) {
    await as(a, "post", "/health/check-ins").send({ pain }).expect(400);
  }
  for (const other of ["physical", "mental", "energy"]) {
    await as(a, "post", "/health/check-ins")
      .send({ [other]: 0 })
      .expect(400);
  }
  expect((await as(b, "get", "/health/check-ins").expect(200)).body).toEqual([]);

  const sample = {
    source: "manual",
    metric: "heart_rate",
    value: 61,
    capturedAt: new Date().toISOString(),
  };
  await as(a, "post", "/wearables/samples")
    .send({ samples: [sample] })
    .expect(201);
  expect((await as(a, "get", "/wearables/summary").expect(200)).body.sampleCount).toBe(1);
  expect((await as(b, "get", "/wearables/summary").expect(200)).body.sampleCount).toBe(0);

  const packet = await as(a, "post", "/exports/doctor-packet").send({}).expect(201);
  expect(packet.headers["content-type"]).toBe("application/pdf");
  expect(packet.body.subarray(0, 4).toString()).toBe("%PDF");
});

it("keeps documents private to their owner", async () => {
  const { id } = (await upload(a, "Mine").expect(201)).body;
  expect((await as(a, "get", `/vault/documents/${id}`).expect(200)).body.title).toBe("Mine");
  await as(a, "get", `/vault/documents/${id}/download`).expect(200);
  await as(b, "get", `/vault/documents/${id}`).expect(404);
  await as(b, "get", `/vault/documents/${id}/download`).expect(404);
  expect((await as(b, "get", "/vault/documents").expect(200)).body).toEqual([]);
});

it("says how much of a document was read, and nothing else of what was read", async () => {
  const { id } = (await upload(a, "Partly read").expect(201)).body;
  const marker = "Zebrafever";
  const show = async () => {
    const detail = (await as(a, "get", `/vault/documents/${id}`).expect(200)).body;
    const list = (await as(a, "get", "/vault/documents").expect(200)).body;
    const listed = list.find((d: { id: string }) => d.id === id);
    expect(JSON.stringify([detail, listed])).not.toContain(marker);
    expect(detail).toEqual(listed);
    const { pagesRead, pageCount, isTextCut } = detail;
    return [pagesRead, pageCount, isTextCut];
  };
  expect(await show()).toEqual([null, null, null]);

  const read = async (data: Prisma.InputJsonObject, pageCount: number | null) => {
    await owner.vaultDocument.update({
      where: { id },
      data: { pageCount, extractionState: "review_pending" },
    });
    const all = { data: { rawText: marker, analytes: [{ name: marker }], ...data } };
    const extraction = { kind: "lab_report", modelVersion: marker, overallConfidence: 0.7, ...all };
    await owner.stagedExtraction.upsert({
      where: { documentId: id },
      update: extraction,
      create: { documentId: id, ...extraction },
    });
    return show();
  };
  expect(await read({ pages: 20, totalPages: 22, rawTextLength: 50_000 }, 22)).toEqual([
    20,
    22,
    false,
  ]);
  expect(await read({ pages: 0, rawTextLength: 50_001 }, 1)).toEqual([0, 1, true]);
  // Read before the number of pages was saved: "pages" meant something else then.
  expect(await read({ pages: 20, rawTextLength: 7 }, null)).toEqual([null, null, false]);
  for (const odd of [{}, { pages: "20", rawTextLength: "7" }, { pages: 23 }, { pages: 1.5 }]) {
    expect(await read(odd, 22)).toEqual([null, null, null]);
  }
});

it("stores files that only the API's own system user can open", async () => {
  await upload(a, "Synthetic scan").expect(201);
  for (const entry of await readdir(uploads, { recursive: true, withFileTypes: true })) {
    const { mode } = await stat(join(entry.parentPath, entry.name));
    expect((mode & 0o777).toString(8)).toBe(entry.isDirectory() ? "700" : "600");
  }
});

it("saves no document when its file cannot be stored", async () => {
  const before = await owner.vaultDocument.count();
  const put = vi.spyOn(app.get(StorageService), "put").mockRejectedValueOnce(new Error("no disk"));
  await upload(a, "Unstored").expect(500);
  put.mockRestore();
  expect(await owner.vaultDocument.count()).toBe(before);
});

it("removes the stored file when the document cannot be saved", async () => {
  const documents = await owner.vaultDocument.count();
  const files = await storedFiles();
  const write = vi
    .spyOn(app.get(AuditService), "write")
    .mockRejectedValueOnce(new Error("audit write failed"));
  await upload(a, "Unsaved").expect(500);
  write.mockRestore();
  expect(await owner.vaultDocument.count()).toBe(documents);
  expect(await storedFiles()).toEqual(files);
});

it("keeps the document when the scanning queue is down or does not answer", async () => {
  const queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  vi.mocked(queue.add).mockRejectedValueOnce(new Error("queue down"));
  await upload(a, "Queue down").expect(201);
  vi.mocked(queue.add).mockReturnValueOnce(new Promise(() => {}));
  await upload(a, "Queue silent").expect(201);
  const titles = (await as(a, "get", "/vault/documents")).body.map(
    (d: { title: string }) => d.title,
  );
  expect(titles).toEqual(expect.arrayContaining(["Queue down", "Queue silent"]));
});

it("puts no health content anywhere in the audit trail", async () => {
  const secret = "Zebrafever";
  // The status of a condition or medication is a health fact too.
  for (const [path, before, after] of [
    ["/health/conditions", "active", "in_remission"],
    ["/health/conditions", "active", "inactive"],
    ["/health/medications", "active", "paused"],
    ["/health/medications", "active", "stopped"],
  ] as const) {
    const codes = { codeSystem: `urn:${secret}`, code: secret };
    const record = { name: secret, notes: secret, status: before, ...codes };
    const { id } = (await as(a, "post", path).send(record).expect(201)).body;
    const date = { value: "1907-03", precision: "month" };
    const dates = path.endsWith("medications") ? { stopDate: date } : { resolved: date };
    await as(a, "patch", `${path}/${id}`)
      .send({ notes: secret, status: after, ...dates })
      .expect(200);
    await as(a, "delete", `${path}/${id}?permanent=true`).expect(200);
    const entries = await owner.auditEntry.findMany({
      where: { subjectId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(entries.map((e) => [e.eventType, e.fromState, e.toState])).toEqual([
      ["record.created", null, "saved"],
      ["record.updated", "saved", "saved"],
      ["record.deleted", "saved", "removed"],
    ]);
  }
  await as(a, "post", "/health/check-ins").send({ freeText: secret, symptoms: [secret] });
  const capturedAt = new Date().toISOString();
  await as(a, "post", "/wearables/samples")
    .send({ samples: [{ source: "manual", metric: secret, value: 1, capturedAt }] })
    .expect(201);
  await as(a, "post", "/exports/doctor-packet").send({ reason: secret }).expect(201);
  await upload(a, secret).expect(201);

  const entries = await owner.auditEntry.findMany({ where: { targetUserId: a.userId } });
  expect(entries.length).toBeGreaterThan(9);
  const everyColumn = JSON.stringify(entries);
  expect(everyColumn).not.toContain(secret);
  expect(everyColumn).not.toContain("mental_health");
  expect(everyColumn).not.toContain("1907-03");
  // Whole values: a consent reason such as "no_active_grant" is not a health fact.
  for (const status of [
    "active",
    "inactive",
    "in_remission",
    "resolved",
    "paused",
    "completed",
    "stopped",
  ]) {
    expect(everyColumn).not.toContain(`"${status}"`);
  }
});
