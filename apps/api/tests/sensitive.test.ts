// The one-off script that marks sensitive records, what tells the person about it, and
// documents that the person marks as sensitive.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { markSensitive } from "../src/scripts/mark-sensitive";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { importRecord, KINDS, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
const send = sender(() => app);

const [conditions, medications] = KINDS;
/** From before records could be marked by hand. */
const OLD = { createdAt: new Date("2026-01-02") };

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-sensitive-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  db = await createTestDb();
  app = await createTestApp(db);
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

it("marks what looks sensitive once, and tells only the people it is about", async () => {
  const a = await createUser(db, "a@example.com");
  const b = await createUser(db, "b@example.com");
  const marked = await Promise.all(
    KINDS.map((kind) => importRecord(owner, a, kind, { ...OLD, [kind.name]: "HIV follow-up" })),
  );
  const inNotes = await importRecord(owner, a, medications, { ...OLD, notes: "For my Dépression" });
  const plain = await importRecord(owner, a, conditions, { ...OLD, name: "Asthma" });
  const high = { ...OLD, name: "HIV", sensitivity: "highly_sensitive" };
  const highly = await importRecord(owner, a, conditions, high);
  const othersPlain = await importRecord(owner, b, conditions, { ...OLD, name: "Asthma" });
  const before = await owner.condition.findUniqueOrThrow({ where: { id: marked[0] as string } });

  // Two at a time, so that more than one round is needed.
  expect(await markSensitive(owner, 2)).toEqual({
    ...{ Condition: 1, Medication: 2, Allergy: 1, Immunization: 1, Encounter: 1 },
    people: 1,
  });
  for (const [i, { path }] of KINDS.entries()) {
    expect(await sensitivityOf(a, path, marked[i] as string)).toBe("sensitive");
  }
  expect(await sensitivityOf(a, medications.path, inNotes)).toBe("sensitive");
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

  // Running it again changes nothing, and nothing that was typed since.
  const typed = { name: "Depression", status: "active", sensitivity: "standard" };
  const { body: later } = await send(a, "post", conditions.path, typed).expect(201);
  expect(await markSensitive(owner)).toEqual({
    ...{ Condition: 0, Medication: 0, Allergy: 0, Immunization: 0, Encounter: 0 },
    people: 0,
  });
  expect(await sensitivityOf(a, conditions.path, marked[0] as string)).toBe("standard");
  expect(await sensitivityOf(a, conditions.path, later.id)).toBe("standard");
  expect(await noticeOf(a)).toBeNull();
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
