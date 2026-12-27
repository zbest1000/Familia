// Signed-in requests over HTTP, with the restricted database users.

import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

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
    await as(b, "delete", one).expect(404);

    await as(a, "delete", one).expect(200);
    expect(await ids()).toEqual([]);
  }
});

it("refuses to list another user's records and tells that user about the attempt", async () => {
  for (const [scope, route] of [
    ["conditions", "conditions"],
    ["medications", "medications"],
    ["allergies", "allergies"],
    ["immunizations", "immunizations"],
    ["encounters", "visits"],
  ]) {
    await as(b, "get", `/health/${route}?userId=${a.userId}`).expect(403);
    const audit = await as(a, "get", "/audit?eventType=consent.access_evaluated").expect(200);
    expect(audit.body.items).toContainEqual(
      expect.objectContaining({
        subjectId: `${scope}:${a.userId}`,
        byMe: false,
        toState: "deny",
      }),
    );
    expect(audit.text).not.toContain(b.userId);
    // The entry itself still says who it was.
    const stored = { subjectId: `${scope}:${a.userId}`, actorUserId: b.userId, toState: "deny" };
    expect(await owner.auditEntry.count({ where: stored })).toBe(1);
    await as(b, "get", `/health/${route}?userId=00000000-0000-4000-8000-000000000000`).expect(404);
    await as(b, "get", `/health/${route}?userId=nobody`).expect(404);
  }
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
    await as(a, "delete", `${path}/${id}`).expect(200);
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
