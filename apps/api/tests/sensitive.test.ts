// The one-off script that marks sensitive records, what tells the person about it, and
// documents that the person marks as sensitive.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { markSensitive } from "../src/scripts/mark-sensitive";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, waitUntilBlocked, type TestDb } from "./support/db";
import { importRecord, KINDS as ALL_KINDS, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
const send = sender(() => app);

// Lab results came after the script. The API has marked them from the start.
const KINDS = ALL_KINDS.filter(({ kind }) => kind !== "labResult");
const [conditions, medications] = ALL_KINDS;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-sensitive-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  db = await createTestDb();
  app = await createTestApp(db);
  // Else each request opens the server or finds it open, and the one that opened it closes it
  // while others are still being answered.
  await app.listen(0);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  vi.spyOn(app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
});

const sensitivityOf = async (user: TestUser, path: string, id: string) =>
  (await send(user, "get", `${path}/${id}`).expect(200)).body.sensitivity as string;
const noticeOf = async (user: TestUser) =>
  (await send(user, "get", "/users/me").expect(200)).body.sensitiveNoticeAt as string | null;

const markedNothing = {
  ...{ Condition: 0, Medication: 0, Allergy: 0, Immunization: 0, Encounter: 0 },
  people: 0,
};

it("marks what looks sensitive once, and tells only the people it is about", async () => {
  const a = await createUser(db, "a@example.com");
  const b = await createUser(db, "b@example.com");
  const marked = await Promise.all(
    KINDS.map((kind) => importRecord(owner, a, kind, { [kind.name]: "HIV follow-up" })),
  );
  const inNotes = await importRecord(owner, a, medications, { notes: "For my Dépression" });
  const byWhom = await importRecord(owner, a, medications, { prescriber: "Dr. Test, psychiatry" });
  const plain = await importRecord(owner, a, conditions, { name: "Asthma" });
  const high = { name: "HIV", sensitivity: "highly_sensitive" };
  const highly = await importRecord(owner, a, conditions, high);
  const othersPlain = await importRecord(owner, b, conditions, { name: "Asthma" });
  const before = await owner.condition.findUniqueOrThrow({ where: { id: marked[0] as string } });

  // Two at a time, so that more than one round is needed.
  expect(await markSensitive(owner, 2)).toEqual({
    ...{ Condition: 1, Medication: 3, Allergy: 1, Immunization: 1, Encounter: 1 },
    people: 1,
  });
  for (const [i, { path }] of KINDS.entries()) {
    expect(await sensitivityOf(a, path, marked[i] as string)).toBe("sensitive");
  }
  expect(await sensitivityOf(a, medications.path, inNotes)).toBe("sensitive");
  expect(await sensitivityOf(a, medications.path, byWhom)).toBe("sensitive");
  expect(await sensitivityOf(a, conditions.path, plain)).toBe("standard");
  expect(await sensitivityOf(a, conditions.path, highly)).toBe("highly_sensitive");
  expect(await sensitivityOf(b, conditions.path, othersPlain)).toBe("standard");
  // Nobody changed the record, so it does not say so.
  const after = await owner.condition.findUniqueOrThrow({ where: { id: marked[0] as string } });
  expect(after).toEqual({ ...before, sensitivity: "sensitive" });

  expect(await noticeOf(a)).toEqual(expect.any(String));
  expect(await noticeOf(b)).toBeNull();

  // The person has seen the notice, and does not agree about one record.
  await send(a, "delete", "/account/sensitive-notice").expect(204);
  expect(await noticeOf(a)).toBeNull();
  const off = `${conditions.path}/${marked[0]}`;
  await send(a, "patch", off, { sensitivity: "standard" }).expect(200);

  expect(await markSensitive(owner)).toEqual(markedNothing);
  expect(await sensitivityOf(a, conditions.path, marked[0] as string)).toBe("standard");
  expect(await noticeOf(a)).toBeNull();
});

describe.each(KINDS)("the choice about a record of $path", ({ path, name, least }) => {
  // The notes, because a visit's type is one of a few.
  const looksSo = { ...least, [name]: "Mine", notes: "Depression" };

  it("is the person's once the client has sent it, also if it stays as it was", async () => {
    const user = await createUser(db, `chosen-${name}${path.replaceAll("/", "-")}@example.com`);
    const chosen = { ...looksSo, sensitivity: "standard" };
    const { body: created } = await send(user, "post", path, chosen).expect(201);
    const { body: later } = await send(user, "post", path, looksSo).expect(201);
    const { body: kept } = await send(user, "patch", `${path}/${later.id}`, {
      sensitivity: "standard",
    }).expect(200);
    for (const { text } of [
      await send(user, "get", path).expect(200),
      await send(user, "get", `${path}/${created.id}`).expect(200),
    ]) {
      expect(text).not.toContain("sensitivityChosen");
    }
    expect(await markSensitive(owner)).toEqual(markedNothing);
    for (const { id } of [created, kept]) {
      expect(await sensitivityOf(user, path, id)).toBe("standard");
    }
  });

  it("is still open if the client did not send it, whenever the record was added", async () => {
    const user = await createUser(db, `open-${name}${path.replaceAll("/", "-")}@example.com`);
    const { body } = await send(user, "post", path, looksSo).expect(201);
    await send(user, "patch", `${path}/${body.id}`, { [name]: "Changed" }).expect(200);
    expect(await markSensitive(owner)).toMatchObject({ people: 1 });
    expect(await sensitivityOf(user, path, body.id)).toBe("sensitive");
    expect(await noticeOf(user)).toEqual(expect.any(String));
  });
});

it("lets the person's choice stand that is saved while the script runs", async () => {
  const user = await createUser(db, "race@example.com");
  const id = await importRecord(owner, user, conditions, { name: "HIV" });
  let result: unknown;
  await owner.$transaction(async (tx) => {
    // As the API does it: first the person, then the record.
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${user.userId} FOR SHARE`;
    await tx.$queryRaw`SELECT 1 FROM "Condition" WHERE id = ${id} FOR UPDATE`;
    void markSensitive(owner).then((marked) => (result = marked));
    await waitUntilBlocked(owner, 1);
    await tx.condition.update({ where: { id }, data: { sensitivityChosen: true } });
  });
  await vi.waitFor(() => expect(result).toEqual(markedNothing), 5000);
  expect(await sensitivityOf(user, conditions.path, id)).toBe("standard");
  expect(await noticeOf(user)).toBeNull();
});

it("goes on while people change their records", async () => {
  const user = await createUser(db, "busy@example.com");
  const ids = await Promise.all(
    Array.from({ length: 60 }, () => importRecord(owner, user, conditions, { name: "HIV" })),
  );
  let isDone = false;
  const statuses = new Set<number>();
  const edit = async (offset: number) => {
    for (let i = offset; !isDone; i += 7) {
      const path = `${conditions.path}/${ids[i % ids.length]}`;
      statuses.add((await send(user, "patch", path, { notes: `Note ${i}` })).status);
      await setTimeout(10); // or they reach the limit of requests a minute
    }
  };
  const edits = Promise.all([0, 1, 2, 3, 4, 5].map(edit));
  try {
    expect(await markSensitive(owner, 20)).toMatchObject({ Condition: 60, people: 1 });
    // Again, with all of them open once more.
    await owner.condition.updateMany({
      where: { userId: user.userId },
      data: { sensitivity: "standard" },
    });
    expect(await markSensitive(owner, 20)).toMatchObject({ Condition: 60, people: 1 });
  } finally {
    isDone = true;
    await edits;
  }
  expect([...statuses]).toEqual([200]);
});

it("tries again when the database ends it to break a deadlock", async () => {
  const user = await createUser(db, "deadlock@example.com");
  const id = await importRecord(owner, user, conditions, { name: "HIV" });
  let result: unknown;
  // The wrong way round: first the record, then the person. The database ends the one that
  // finds out, which is whoever has waited for longer than its limit.
  await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL deadlock_timeout = '1min'`;
    await tx.$queryRaw`SELECT 1 FROM "Condition" WHERE id = ${id} FOR UPDATE`;
    void markSensitive(owner).then((marked) => (result = marked));
    await waitUntilBlocked(owner, 1);
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${user.userId} FOR SHARE`;
  });
  await vi.waitFor(() => expect(result).toMatchObject({ Condition: 1, people: 1 }), 5000);
  expect(await sensitivityOf(user, conditions.path, id)).toBe("sensitive");
});

it("clears only the person's own notice, and leaves no trace of what it was about", async () => {
  const a = await createUser(db, "c@example.com");
  const b = await createUser(db, "d@example.com");
  const sensitiveNoticeAt = new Date();
  await owner.user.updateMany({
    where: { id: { in: [a.userId, b.userId] } },
    data: { sensitiveNoticeAt },
  });
  await send(a, "delete", "/account/sensitive-notice").expect(204);
  await send(a, "delete", "/account/sensitive-notice").expect(204);
  expect(await noticeOf(a)).toBeNull();
  expect(await noticeOf(b)).toBe(sensitiveNoticeAt.toISOString());
  expect(await owner.auditEntry.count({ where: { targetUserId: a.userId } })).toBe(0);
});

it("a document is as sensitive as the person says, and a mental health one at least that", async () => {
  const user = await createUser(db, "e@example.com");
  const upload = async (fields: Record<string, string>, status = 201) => {
    const sent = send(user, "post", "/vault/documents");
    for (const [name, value] of Object.entries(fields)) void sent.field(name, value);
    const file = { filename: "note.txt", contentType: "text/plain" };
    const { body } = await sent.attach("file", Buffer.from("synthetic"), file).expect(status);
    return status === 201
      ? (await send(user, "get", `/vault/documents/${body.id}`).expect(200)).body.sensitivity
      : body.error;
  };
  expect(await upload({})).toBe("standard");
  expect(await upload({ sensitivity: "standard" })).toBe("standard");
  expect(await upload({ sensitivity: "sensitive" })).toBe("sensitive");
  expect(await upload({ kind: "mental_health" })).toBe("highly_sensitive");
  expect(await upload({ kind: "mental_health", sensitivity: "sensitive" })).toBe(
    "highly_sensitive",
  );
  expect(await upload({ kind: "mental_health", sensitivity: "standard" })).toBe("highly_sensitive");
  expect(await upload({ sensitivity: "highly_sensitive" }, 400)).toBe("validation_error");
});
