// Everything that shows a person's records or documents leaves an entry in their
// activity log, and the website has a sentence for each entry.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { activityOf } from "@familia/domain";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { AuditService } from "../src/audit/audit.service";
import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;
type Entry = {
  eventType: string;
  subjectId: string;
  toState: string | null;
  metadata: Record<string, unknown>;
};

const TITLE = "Synthetic title nobody may see";

let db: TestDb;
let app: INestApplication;
let uploads: string;
let person: TestUser;
let other: TestUser;
let documentId: string;

const get = (user: TestUser, path: string) =>
  request(app.getHttpServer()).get(path).set("Authorization", `Bearer ${user.bearer}`);

const entries = async (user: TestUser): Promise<Entry[]> =>
  (await get(user, "/audit?limit=200").expect(200)).body.items;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-activity-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  db = await createTestDb();
  app = await createTestApp(db);
  person = await createUser(db, "person@example.com");
  other = await createUser(db, "other@example.com");
  // No jobs: another worker on this Redis server must not pick them up.
  const queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  vi.spyOn(queue, "add").mockResolvedValue({} as never);
  const res = await request(app.getHttpServer())
    .post("/vault/documents")
    .set("Authorization", `Bearer ${person.bearer}`)
    .field("kind", "mental_health")
    .field("title", TITLE)
    .attach("file", Buffer.from("synthetic"), { filename: "x.pdf", contentType: "application/pdf" })
    .expect(201);
  documentId = res.body.id;
});

afterAll(async () => {
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
});

const READS: [string, () => string, string][] = [
  ["medications", () => "/health/medications", "medicationsViewed"],
  ["conditions", () => "/health/conditions", "conditionsViewed"],
  ["allergies", () => "/health/allergies", "recordsViewed"],
  ["lab results", () => "/health/lab-results", "recordsViewed"],
  ["vaccines", () => "/health/immunizations", "recordsViewed"],
  ["visits", () => "/health/visits", "recordsViewed"],
  ["past check-ins", () => "/health/check-ins", "checkInsViewed"],
  ["the last check-in", () => "/health/check-ins/latest", "checkInsViewed"],
  ["measurements", () => "/wearables/summary", "measurementsViewed"],
  ["weights and blood pressure", () => "/health/measurements", "measurementsViewed"],
  ["the care team", () => "/health/care-team", "careTeamViewed"],
  ["insurance plans", () => "/health/insurance-plans", "insuranceViewed"],
  ["what came from elsewhere", () => "/connections/to-check", "importedViewed"],
  ["reminders", () => "/reminders", "remindersViewed"],
  ["the list of documents", () => "/vault/documents", "documentsViewed"],
  ["a document", () => `/vault/documents/${documentId}`, "documentViewed"],
  ["what a health app brought in", () => "/wearables/imported", "measurementsViewed"],
  ["a download", () => `/vault/documents/${documentId}/download`, "documentDownloaded"],
];

it.each(READS)("a look at %s is in the log", async (_, path, activity) => {
  const before = (await entries(person)).length;
  await get(person, path()).expect(200);
  const now = await entries(person);
  expect(now).toHaveLength(before + 1);
  const [latest] = now;
  expect(latest).toBeDefined();
  expect(activityOf(latest as Entry, { familyEnabled: false })).toBe(activity);
  // Neither what kind of document it is, nor its title.
  expect(JSON.stringify(latest)).not.toMatch(/mental|synthetic/i);
});

it.each(READS)("nothing is shown when the entry for %s can't be written", async (_, path) => {
  const write = vi.spyOn(app.get(AuditService, { strict: false }), "write");
  write.mockRejectedValueOnce(new Error("no log"));
  try {
    const res = await get(person, path()).expect(500);
    expect(res.text).not.toContain(TITLE);
  } finally {
    write.mockRestore();
  }
});

it("someone else's document leaves no entry with either person: it does not exist", async () => {
  const before = [(await entries(person)).length, (await entries(other)).length];
  await get(other, `/vault/documents/${documentId}`).expect(404);
  expect([(await entries(person)).length, (await entries(other)).length]).toEqual(before);
});
