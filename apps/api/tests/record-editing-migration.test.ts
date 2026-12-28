// Applies the migration to a database that already holds records, some of them removed.

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, runPrismaCli, type TestDb } from "./support/db";

const MIGRATION = "20261228600000_record_editing";
const TABLES = ["Condition", "Medication", "Allergy", "Immunization", "Encounter"];
const PRISMA_DIR = resolve(__dirname, "../prisma");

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
  // Plain SQL, because the Prisma client already has the new columns.
  await owner.$executeRaw`
      INSERT INTO "User" (id, "firstName", "updatedAt") VALUES ('u', 'Test', now())`;
  await owner.$executeRaw`
      INSERT INTO "Profile" (id, kind, "ownerUserId", "displayName", "updatedAt")
      VALUES ('p-u', 'self', 'u', 'Test', now())`;
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
  if (earlier) await rm(earlier, { recursive: true, force: true });
});

const at = (minute: number) => new Date(Date.UTC(2026, 5, 1, 12, minute));

async function condition(id: string, status: string, updatedAt: Date) {
  await owner.$executeRaw`
    INSERT INTO "Condition"
      (id, "userId", "profileId", name, status, source, "createdAt", "updatedAt")
    VALUES (${id}, 'u', 'p-u', 'Zebrafever', ${status}, 'manual', ${at(0)}, ${updatedAt})`;
}

async function medication(id: string, status: string, updatedAt: Date) {
  await owner.$executeRaw`
    INSERT INTO "Medication"
      (id, "userId", "profileId", name, status, source, "createdAt", "updatedAt")
    VALUES (${id}, 'u', 'p-u', 'Zebramycin', ${status}, 'manual', ${at(0)}, ${updatedAt})`;
}

async function entry(
  subjectId: string,
  eventType: string,
  minute: number,
  { kind = "condition" } = {},
) {
  await owner.$executeRaw`
    INSERT INTO "AuditEntry" ("eventId", "eventType", "subjectId", "actorUserId", "targetUserId",
      metadata, "policyVersion", "requestSource", "createdAt")
    VALUES (gen_random_uuid(), ${eventType}, ${subjectId}, 'u', 'u',
      ${{ kind }}, 'test', 'api', ${at(minute)})`;
}

it("deletes and changes no record, also not one that somebody had removed", async () => {
  const REMOVED = "record.soft_deleted";
  // Removing a condition marked it as resolved, and removing a medicine as completed. The
  // person can have done just that by hand, and the entries don't tell.
  await condition("removed", "resolved", at(1));
  await entry("removed", REMOVED, 1);
  await condition("resolved", "resolved", at(1));
  await entry("resolved", "record.updated", 1);
  await condition("active", "active", at(0));
  await medication("removed", "completed", at(1));
  await entry("removed", REMOVED, 1, { kind: "medication" });
  await medication("taken", "active", at(0));
  await owner.$executeRaw`
    INSERT INTO "Allergy" (id, "userId", "profileId", allergen, "allergyType", severity, source, "updatedAt")
    VALUES ('allergy', 'u', 'p-u', 'Peanut', 'food', 'unknown', 'manual', now())`;
  await owner.$executeRaw`
    INSERT INTO "Immunization" (id, "userId", "profileId", name, source, "updatedAt")
    VALUES ('vaccine', 'u', 'p-u', 'Tetanus', 'manual', now())`;
  await owner.$executeRaw`
    INSERT INTO "Encounter" (id, "userId", "profileId", type, "startTime", source, "updatedAt")
    VALUES ('visit', 'u', 'p-u', 'dental', '2025-03-04 14:30:00', 'manual', now())`;

  type Row = Record<string, unknown>;
  const read = async (table: string) =>
    (
      await owner.$queryRawUnsafe<{ row: Row }[]>(
        `SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY 1`,
      )
    ).map(({ row }) => row);
  const readAll = async () => {
    const all = new Map<string, Row[]>();
    for (const table of [...TABLES, "AuditEntry"]) all.set(table, await read(table));
    return all;
  };
  const before = await readAll();

  await runPrismaCli(["migrate", "deploy"], db.ownerUrl);

  const added = {
    ...{ originalValues: null, changedByUserAt: null, sensitivityChosen: false },
    ...{ draftId: null, hasImportDoubts: null }, // of later migrations
  };
  const offsets = { startOffsetMinutes: null, endOffsetMinutes: null };
  const expected = [...before].map(([table, rows]): [string, Row[]] => {
    if (table === "AuditEntry") return [table, rows];
    const more = table === "Encounter" ? { ...added, ...offsets } : added;
    return [table, rows.map((row) => ({ ...row, ...more }))];
  });
  expect(await readAll()).toEqual(new Map(expected));
});
