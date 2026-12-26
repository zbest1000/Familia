// Applies the migration for "an invite only connects two people" to a database that
// already has relatives, an open invite and a grant.

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, runPrismaCli, type TestDb } from "./support/db";

const MIGRATION = "20261227060000_connect_only";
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
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
  if (earlier) await rm(earlier, { recursive: true, force: true });
});

const grants = () => owner.$queryRaw`SELECT to_jsonb(g) AS row FROM "ConsentGrant" g`;

it("keeps people connected and grants as they are, and forgets answers nobody gave", async () => {
  // Plain SQL, because the Prisma client already has the new columns.
  for (const statement of [
    `INSERT INTO "User" (id, "firstName", "updatedAt")
     VALUES ('a', 'Ada', now()), ('b', 'Grace', now())`,
    // The old form started with "biological sibling" and a tick for the blood relation.
    `INSERT INTO "FamilyRelationship"
       (id, "userId", "relatedUserId", type, "biologicalLink", "updatedAt")
     VALUES
       ('r1', 'a', 'b', 'biological_parent', true, now()),
       ('r2', 'b', 'a', 'biological_child', true, now()),
       ('r3', 'a', 'b', 'cousin', false, now())`,
    `INSERT INTO "FamilyInvite" (id, "senderUserId", "proposedRelationship",
       "proposedBiologicalLink", "proposedPreset", state, "tokenHash", "expiresAt")
     VALUES ('i', 'a', 'biological_half_sibling', true, 'care_bundle', 'pending', 'h',
       now() + interval '10 minutes')`,
    `INSERT INTO "ConsentGrant" (id, "grantorUserId", "recipientUserId", preset, scopes,
       "consentTermsVersion", state, "updatedAt")
     VALUES ('g', 'a', 'b', 'full_record', '{conditions}', 'test', 'active', now())`,
  ]) {
    await owner.$executeRawUnsafe(statement);
  }
  const before = await grants();

  await runPrismaCli(["migrate", "deploy"], db.ownerUrl);

  const rows = await owner.familyRelationship.findMany({ orderBy: { id: "asc" } });
  expect(rows.map((r) => [r.id, r.type, r.biologicalLink])).toEqual([
    ["r1", "parent", null],
    ["r2", "child", null],
    ["r3", "cousin", null],
  ]);
  expect(await owner.familyInvite.findUniqueOrThrow({ where: { id: "i" } })).toMatchObject({
    proposedRelationship: "half_sibling",
    proposedBiologicalLink: null,
    state: "pending",
    endedForUserIds: [],
  });
  expect(await grants()).toEqual(before);
});
