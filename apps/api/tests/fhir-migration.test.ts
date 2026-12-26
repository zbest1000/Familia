// Applies the FHIR migration to a database that already holds records.

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, runPrismaCli, type TestDb } from "./support/db";

const MIGRATION = "20261227040000_fhir_fields";
const PRISMA_DIR = resolve(__dirname, "../prisma");
const TABLES = ["Condition", "Medication", "Allergy", "Immunization", "Encounter"];

let db: TestDb;
let owner: PrismaClient;
let earlier: string;

beforeAll(async () => {
  // Our migrations up to, and without, the one under test.
  earlier = await mkdtemp(join(tmpdir(), "familia-migrations-"));
  await cp(PRISMA_DIR, earlier, {
    recursive: true,
    filter: (source) => !(/^\d{14}_/.test(basename(source)) && basename(source) >= MIGRATION),
  });
  db = await createTestDb(join(earlier, "schema.prisma"));
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
  if (earlier) await rm(earlier, { recursive: true, force: true });
});

type Row = Record<string, unknown> & { id: string };
const readAll = async () => {
  const tables = await Promise.all(
    TABLES.map((table) =>
      owner.$queryRawUnsafe<{ row: Row }[]>(
        `SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY id`,
      ),
    ),
  );
  return tables.flat().map(({ row }) => row);
};

it("keeps every record and says how much of each old date is known", async () => {
  // Plain SQL, because the Prisma client already has the new columns.
  for (const statement of [
    `INSERT INTO "User" (id, "firstName", "updatedAt") VALUES ('u', 'Test', now())`,
    `INSERT INTO "Profile" (id, kind, "ownerUserId", "displayName", "updatedAt")
     VALUES ('p', 'self', 'u', 'Test', now())`,
    `INSERT INTO "Condition"
       (id, "userId", "profileId", name, status, "onsetDate", "resolvedDate", source, "updatedAt")
     VALUES
       ('c1', 'u', 'p', 'x', 'active', '2019-01-01', NULL, 'manual', now()),
       ('c2', 'u', 'p', 'x', 'resolved', NULL, '2025-03-04 17:45:10.123', 'manual', now()),
       ('c3', 'u', 'p', 'x', 'in_remission', NULL, NULL, 'manual', now())`,
    `INSERT INTO "Medication"
       (id, "userId", "profileId", name, status, "startDate", "stopDate", source, "updatedAt")
     VALUES
       ('m1', 'u', 'p', 'x', 'completed', '2018-06-01', '2025-03-04 17:45:10.123', 'manual', now()),
       ('m2', 'u', 'p', 'x', 'paused', NULL, NULL, 'manual', now())`,
    `INSERT INTO "Allergy" (id, "userId", "profileId", allergen, "allergyType", severity,
       "firstObserved", source, "updatedAt")
     VALUES ('a1', 'u', 'p', 'x', 'food', 'mild', '2001-02-03', 'manual', now())`,
    `INSERT INTO "Immunization"
       (id, "userId", "profileId", name, "administeredAt", source, "updatedAt")
     VALUES ('i1', 'u', 'p', 'x', '2024-10-11', 'manual', now())`,
    `INSERT INTO "Encounter"
       (id, "userId", "profileId", type, "startTime", "endTime", source, "updatedAt")
     VALUES
       ('e1', 'u', 'p', 'dental', '2025-03-04 14:30:00', '2025-03-04 15:15:00', 'manual', now()),
       ('e2', 'u', 'p', 'dental', NULL, NULL, 'manual', now())`,
  ]) {
    await owner.$executeRawUnsafe(statement);
  }
  const before = await readAll();
  expect(before).toHaveLength(9);
  expect(before[0]).not.toHaveProperty("onsetDatePrecision");

  await runPrismaCli(["migrate", "deploy"], db.ownerUrl);

  // Every old value, statuses and times of day included, is as it was.
  const after = await readAll();
  expect(after).toEqual(before.map((row) => expect.objectContaining(row)));

  const byId = new Map(after.map((row) => [row.id, row]));
  const days = { onsetDatePrecision: "day", resolvedDatePrecision: "day" };
  for (const id of ["c1", "c2", "c3"]) expect(byId.get(id)).toMatchObject(days);
  for (const id of ["m1", "m2"]) {
    expect(byId.get(id)).toMatchObject({ startDatePrecision: "day", stopDatePrecision: "day" });
  }
  expect(byId.get("a1")).toMatchObject({ firstObservedPrecision: "day", status: "active" });
  expect(byId.get("i1")).toMatchObject({ administeredAtPrecision: "day", status: "completed" });
  expect(byId.get("e1")).toMatchObject({
    startTime: "2025-03-04T14:30:00",
    startTimePrecision: "time",
    endTimePrecision: "time",
  });
});
