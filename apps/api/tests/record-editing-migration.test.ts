// Applies the migration to a database that already holds records, some of them removed.

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, runPrismaCli, type TestDb } from "./support/db";

const MIGRATION = "20261228600000_record_editing";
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
  for (const id of ["u", "v"]) {
    await owner.$executeRaw`
      INSERT INTO "User" (id, "firstName", "updatedAt") VALUES (${id}, 'Test', now())`;
    await owner.$executeRaw`
      INSERT INTO "Profile" (id, kind, "ownerUserId", "displayName", "updatedAt")
      VALUES (${`p-${id}`}, 'self', ${id}, 'Test', now())`;
  }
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
  { kind = "condition", target = "u" } = {},
) {
  await owner.$executeRaw`
    INSERT INTO "AuditEntry" ("eventId", "eventType", "subjectId", "actorUserId", "targetUserId",
      metadata, "policyVersion", "requestSource", "createdAt")
    VALUES (gen_random_uuid(), ${eventType}, ${subjectId}, ${target}, ${target},
      ${{ kind }}, 'test', 'api', ${at(minute)})`;
}

it("deletes a removed condition, and keeps whatever leaves a doubt", async () => {
  const CREATED = "record.created";
  const REMOVED = "record.soft_deleted";
  const UPDATED = "record.updated";

  // Removed, once or twice, also after a change.
  await condition("removed", "resolved", at(1));
  await entry("removed", CREATED, 0);
  await entry("removed", REMOVED, 1);
  await condition("removed-twice", "resolved", at(1));
  await entry("removed-twice", REMOVED, 1);
  await entry("removed-twice", REMOVED, 5);
  await condition("edited-then-removed", "resolved", at(5));
  await entry("edited-then-removed", UPDATED, 1);
  await entry("edited-then-removed", REMOVED, 5);
  await condition("edited-and-removed-again", "resolved", at(1));
  await entry("edited-and-removed-again", REMOVED, 1);
  await entry("edited-and-removed-again", UPDATED, 2);
  await entry("edited-and-removed-again", REMOVED, 3);

  // Not removed, or used again since.
  await condition("untouched", "active", at(0));
  await entry("untouched", CREATED, 0);
  await condition("resolved", "resolved", at(1));
  await entry("resolved", UPDATED, 1);
  await condition("removed-then-edited", "resolved", at(2));
  await entry("removed-then-edited", REMOVED, 1);
  await entry("removed-then-edited", UPDATED, 2);
  await condition("same-moment", "resolved", at(1));
  await entry("same-moment", REMOVED, 1);
  await entry("same-moment", UPDATED, 1);
  // The entries leave a doubt.
  await condition("active-again", "active", at(1));
  await entry("active-again", REMOVED, 1);
  await condition("changed-without-entry", "resolved", at(30));
  await entry("changed-without-entry", REMOVED, 1);
  await condition("entry-of-another", "resolved", at(1));
  await entry("entry-of-another", REMOVED, 1, { target: "v" });
  await condition("entry-of-another-kind", "resolved", at(1));
  await entry("entry-of-another-kind", REMOVED, 1, { kind: "medication" });

  // "Mark as completed" on the website wrote the same entry as removing a medicine.
  await medication("completed", "completed", at(1));
  await entry("completed", REMOVED, 1, { kind: "medication" });
  await medication("taken", "active", at(0));
  await owner.$executeRaw`
    INSERT INTO "Allergy" (id, "userId", "profileId", allergen, "allergyType", severity, source, "updatedAt")
    VALUES ('allergy', 'u', 'p-u', 'Peanut', 'food', 'unknown', 'manual', now())`;
  await owner.$executeRaw`
    INSERT INTO "Encounter" (id, "userId", "profileId", type, "startTime", source, "updatedAt")
    VALUES ('visit', 'u', 'p-u', 'dental', '2025-03-04 14:30:00', 'manual', now())`;

  type Row = Record<string, unknown> & { id: string };
  const read = async (table: string) =>
    (
      await owner.$queryRawUnsafe<{ row: Row }[]>(
        `SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY 1`,
      )
    ).map(({ row }) => row);
  const conditions = await read("Condition");
  const others = [
    ...(await read("Medication")),
    ...(await read("Allergy")),
    ...(await read("Encounter")),
  ];
  const entries = await read("AuditEntry");

  await runPrismaCli(["migrate", "deploy"], db.ownerUrl);

  const gone = ["removed", "removed-twice", "edited-then-removed", "edited-and-removed-again"];
  const added = { originalValues: null, changedByUserAt: null };
  const byId = (rows: Row[]) => new Map(rows.map((row) => [row.id, row]));
  expect(byId(await read("Condition"))).toEqual(
    byId(conditions.filter(({ id }) => !gone.includes(id)).map((row) => ({ ...row, ...added }))),
  );
  // Every other record is as it was.
  const now = [
    ...(await read("Medication")),
    ...(await read("Allergy")),
    ...(await read("Encounter")),
  ];
  expect(now).toEqual(others.map((row) => expect.objectContaining({ ...row, ...added })));
  expect(now.at(-1)).toMatchObject({ startOffsetMinutes: null, endOffsetMinutes: null });

  // One entry for each that went: whose it was, its ID and kind, and nothing of its content.
  const isNew = (row: Row) => row.eventType === "record.deleted";
  const after = await read("AuditEntry");
  expect(after.filter((row) => !isNew(row))).toEqual(entries);
  const deleted = after.filter(isNew);
  expect(deleted.map(({ subjectId }) => subjectId).sort()).toEqual([...gone].sort());
  for (const row of deleted) {
    expect(row).toMatchObject({
      actorUserId: null,
      targetUserId: "u",
      metadata: { kind: "condition" },
      requestSource: "scheduled_job",
    });
  }
  expect(JSON.stringify(after)).not.toContain("Zebra");
});
