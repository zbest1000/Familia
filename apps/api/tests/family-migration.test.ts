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
    // The same two people, connected with the old word and the new one.
    `INSERT INTO "FamilyRelationship"
       (id, "userId", "relatedUserId", type, "biologicalLink", "doNotAlert", deceased, notes,
        "createdAt", "updatedAt")
     VALUES
       ('s1', 'a', 'b', 'sibling', false, false, false, 'One', '2026-02-02', now()),
       ('s2', 'a', 'b', 'biological_sibling', true, true, false, 'Two', '2026-01-01', now()),
       ('s3', 'b', 'a', 'biological_sibling', true, false, false, NULL, '2026-01-01', now()),
       ('s4', 'b', NULL, 'biological_sibling', true, false, false, NULL, '2026-01-01', now()),
       ('s5', 'b', NULL, 'sibling', true, false, false, NULL, '2026-01-01', now())`,
    `INSERT INTO "FamilyInvite" (id, "senderUserId", "proposedRelationship",
       "proposedBiologicalLink", "proposedPreset", state, "tokenHash", "expiresAt")
     VALUES ('i', 'a', 'biological_half_sibling', true, 'care_bundle', 'pending', 'h',
       now() + interval '10 minutes'),
       ('i2', 'a', 'cousin', true, 'none', 'consumed_pending_acceptance', 'h2',
       now() + interval '10 minutes'),
       ('i3', 'a', 'cousin', true, 'none', 'declined', 'h3', now() + interval '10 minutes')`,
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
    // One of the two that said the same, with what was chosen in either.
    ["s1", "sibling", null],
    ["s3", "sibling", null],
    // Nobody is named in these, so they can be about two people.
    ["s4", "sibling", null],
    ["s5", "sibling", null],
  ]);
  expect(rows.find((r) => r.id === "s1")).toMatchObject({
    doNotAlert: true,
    notes: "One\nTwo",
    createdAt: new Date("2026-01-01"),
  });
  expect(await owner.familyInvite.findUniqueOrThrow({ where: { id: "i" } })).toMatchObject({
    proposedRelationship: "half_sibling",
    proposedBiologicalLink: null,
    endedForUserIds: [],
  });
  // An open one can come with a relation by blood that was only ticked in advance.
  const invites = await owner.familyInvite.findMany({ orderBy: { id: "asc" } });
  expect(invites.map((i) => i.state)).toEqual(["expired", "expired", "declined"]);
  expect(await grants()).toEqual(before);
});

it("believes nothing about blood from an invite that the old API still made", async () => {
  await owner.$executeRawUnsafe(`INSERT INTO "User" (id, "firstName", "updatedAt")
     VALUES ('c', 'Cleo', now()), ('d', 'Dan', now())`);
  await owner.$executeRawUnsafe(`INSERT INTO "FamilyInvite" (id, "senderUserId",
       "proposedRelationship", "proposedBiologicalLink", "proposedPreset", state, "tokenHash",
       "expiresAt")
     VALUES
       ('o1', 'a', 'biological_parent', true, 'none', 'pending', 'o1', now() + interval '1 day'),
       ('o2', 'a', 'cousin', true, 'care_bundle', 'pending', 'o2', now() + interval '1 day')`);
  const accept = (user: string, hash: string, type: string, inverse: string) =>
    owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${user}, true)`;
      const [found] = await tx.$queryRaw<{ proposedRelationship: string }[]>`
        SELECT * FROM app.find_family_invite(${hash})`;
      await tx.$queryRaw`SELECT app.accept_family_invite(${hash}, ${type}, ${inverse}, NULL)`;
      return found?.proposedRelationship;
    });
  expect(await accept("c", "o1", "biological_parent", "biological_child")).toBe("parent");
  expect(await accept("d", "o2", "cousin", "cousin")).toBe("cousin");
  const rows = await owner.familyRelationship.findMany({
    where: { OR: [{ userId: { in: ["c", "d"] } }, { relatedUserId: { in: ["c", "d"] } }] },
    orderBy: [{ type: "asc" }],
  });
  expect(rows.map((r) => [r.type, r.biologicalLink])).toEqual([
    ["child", null],
    ["cousin", null],
    ["cousin", null],
    ["parent", null],
  ]);
});
