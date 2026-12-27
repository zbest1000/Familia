// A database of the site as it was with families, and people in them, gets the migrations for
// editing records and for the health questions.

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { LEGAL } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, runPrismaCli, type TestDb } from "./support/db";
import { proposeFamily, shareFamily } from "./support/families";

/** The first one that came after the families. */
const LATER = "20261228600000";
const PRISMA_DIR = resolve(__dirname, "../prisma");

let db: TestDb;
let owner: PrismaClient;
let earlier: string;

beforeAll(async () => {
  earlier = await mkdtemp(join(tmpdir(), "familia-migrations-"));
  await cp(PRISMA_DIR, earlier, {
    recursive: true,
    filter: (source) => !(/^\d{14}_/.test(basename(source)) && basename(source) >= LATER),
  });
  db = await createTestDb(join(earlier, "schema.prisma"));
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
  if (earlier) await rm(earlier, { recursive: true, force: true });
});

type Row = Record<string, unknown>;
async function readAll(): Promise<Map<string, Row[]>> {
  const tables = await owner.$queryRaw<{ name: string }[]>`
    SELECT tablename AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`;
  const all = new Map<string, Row[]>();
  for (const { name } of tables) {
    const rows = await owner.$queryRawUnsafe<{ row: Row }[]>(
      `SELECT to_jsonb(t) AS row FROM "${name}" t ORDER BY 1`,
    );
    all.set(
      name,
      rows.map(({ row }) => row),
    );
  }
  return all;
}

/** `row` with only the columns of `before`, so that a new column doesn't count. */
const asBefore = (before: Row, row: Row | undefined) =>
  Object.fromEntries(Object.entries(row ?? {}).filter(([column]) => column in before));

it("keeps every row of people with families, records and agreements as it was", async () => {
  // Plain SQL where the Prisma client already has the new columns.
  for (const id of ["ada", "ben", "cleo"]) {
    await owner.$executeRaw`
      INSERT INTO "User" (id, "firstName", "sexAtBirth", "updatedAt")
      VALUES (${id}, 'Test', 'female', now())`;
    await owner.$executeRaw`
      INSERT INTO "Profile" (id, kind, "ownerUserId", "displayName", "updatedAt")
      VALUES (${`p-${id}`}, 'self', ${id}, 'Test', now())`;
    await owner.consentRecord.createMany({
      data: [
        { userId: id, kind: "terms", version: LEGAL.terms.version },
        { userId: id, kind: "health_data", version: "2026-12-27-3" },
        { userId: id, kind: "family_name_age", version: LEGAL.family_name_age.version },
      ],
    });
  }
  const family = await shareFamily(owner, "ada", "ben");
  await proposeFamily(owner, "ada", "cleo");
  const link = await owner.familyLink.create({
    data: {
      familyId: family,
      tokenHash: "hash",
      tokenEncrypted: "secret",
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  await owner.familyJoinRequest.create({
    data: {
      ...{ familyId: family, linkId: link.id, userId: "cleo", state: "waiting" },
      expiresAt: link.expiresAt,
    },
  });
  await owner.personBlock.create({ data: { blockerId: "ben", blockedId: "cleo" } });
  for (const [id, status] of [
    ["now", "active"],
    ["over", "resolved"],
  ] as const) {
    await owner.$executeRaw`
      INSERT INTO "Condition" (id, "userId", "profileId", name, status, source, "updatedAt")
      VALUES (${id}, 'ada', 'p-ada', 'Zebrafever', ${status}, 'manual', now())`;
  }
  await owner.$executeRaw`
    INSERT INTO "Medication" (id, "userId", "profileId", name, status, source, "updatedAt")
    VALUES ('taken', 'ada', 'p-ada', 'Zebramycin', 'active', 'manual', now())`;
  await owner.$executeRaw`
    INSERT INTO "Allergy" (id, "userId", "profileId", allergen, "allergyType", severity, source, "updatedAt")
    VALUES ('allergy', 'ben', 'p-ben', 'Peanut', 'food', 'severe', 'manual', now())`;

  const before = await readAll();
  for (const table of ["Family", "FamilyMember", "FamilyJoinRequest", "PersonBlock", "Condition"]) {
    expect(before.get(table), table).not.toEqual([]);
  }

  await runPrismaCli(["migrate", "deploy"], db.ownerUrl);

  const after = await readAll();
  for (const [table, rows] of before) {
    const now = after.get(table) ?? [];
    expect(now, table).toHaveLength(rows.length);
    expect(
      rows.map((row, i) => asBefore(row, now[i])),
      table,
    ).toEqual(rows);
  }
  // Nobody has answered anything yet.
  expect([after.get("HealthProfile"), after.get("FamilyHistoryEntry")]).toEqual([[], []]);
});

it("lets nobody say that they have none of what they had recorded before", async () => {
  const say = (profileId: string, statement: string) =>
    owner.healthProfile.create({
      data: { profileId, answers: { [statement]: { state: "answered", value: true } } },
    });
  await expect(say("p-ada", "noConditions")).rejects.toThrow("contradicts a record");
  await expect(say("p-ada", "noMedications")).rejects.toThrow("contradicts a record");
  await expect(say("p-ben", "noAllergies")).rejects.toThrow("contradicts a record");
  await say("p-ben", "noConditions");
});

it("leads to the same tables as an empty database", async () => {
  const empty = await createTestDb();
  try {
    const columns = async (client: PrismaClient) =>
      client.$queryRaw`
        SELECT table_name, column_name, data_type, column_default, is_nullable
        FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`;
    const fresh = new PrismaClient({ datasourceUrl: empty.ownerUrl });
    try {
      expect(await columns(owner)).toEqual(await columns(fresh));
    } finally {
      await fresh.$disconnect();
    }
  } finally {
    await empty.drop();
  }
});
