// Applies the migrations that change family data to a database that already has some.

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDb, runPrismaCli, type TestDb } from "./support/db";

const PRISMA_DIR = resolve(__dirname, "../prisma");

/** A copy of our schema and migrations, without those that are not `wanted`. */
async function migrations(wanted: (name: string) => boolean) {
  const folder = await mkdtemp(join(tmpdir(), "familia-migrations-"));
  await cp(PRISMA_DIR, folder, {
    recursive: true,
    filter: (source) => !/^\d{14}_/.test(basename(source)) || wanted(basename(source)),
  });
  return {
    schema: join(folder, "schema.prisma"),
    remove: () => rm(folder, { recursive: true, force: true }),
  };
}

describe("an invite only connects two people", () => {
  const MIGRATION = "20261227060000_connect_only";
  let db: TestDb;
  let owner: PrismaClient;
  let before: Awaited<ReturnType<typeof migrations>>;
  let upTo: Awaited<ReturnType<typeof migrations>>;

  beforeAll(async () => {
    before = await migrations((name) => name < MIGRATION);
    upTo = await migrations((name) => name <= MIGRATION);
    db = await createTestDb(before.schema);
    owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  });

  afterAll(async () => {
    await owner?.$disconnect();
    await db?.drop();
    await before?.remove();
    await upTo?.remove();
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
    const grantsBefore = await grants();

    await runPrismaCli(["migrate", "deploy", "--schema", upTo.schema], db.ownerUrl);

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
    expect(await grants()).toEqual(grantsBefore);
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
});

describe("old connections become proposed families", () => {
  const MIGRATION = "20261228500000_connections_to_families";
  let db: TestDb;
  let owner: PrismaClient;
  let before: Awaited<ReturnType<typeof migrations>>;
  let upTo: Awaited<ReturnType<typeof migrations>>;

  type Row = Record<string, unknown>;
  const all = async (table: string) =>
    (
      await owner.$queryRawUnsafe<{ row: Row }[]>(
        `SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY to_jsonb(t)::text`,
      )
    ).map(({ row }) => row);
  const TABLES = [
    "Family",
    "FamilyMember",
    "FamilyRelationship",
    "PrivateNote",
    "FamilyInvite",
    "ConsentGrant",
    "Notice",
    "AuditEntry",
  ];
  const everything = async () => {
    const tables: Record<string, Row[]> = {};
    // eslint-disable-next-line security/detect-object-injection -- a fixed list of names
    for (const table of TABLES) tables[table] = await all(table).catch(() => []);
    return tables;
  };
  const deploy = () => runPrismaCli(["migrate", "deploy", "--schema", upTo.schema], db.ownerUrl);

  const DOZEN = Array.from({ length: 12 }, (_, n) => `friend${n + 1}`);
  const PEOPLE = [
    ...["ada", "ben", "cleo", "dan", "eve", "finn", "gus", "hal", "ida", "jon", "kay", "lou"],
    ...["max", "nobirthdate", "pat", "young", "rae", "mia", "gone", "sue", "self", ...DOZEN],
  ];
  let old: Awaited<ReturnType<typeof everything>>;
  // One-sided, about nobody or oneself, and of pairs that get no family.
  const NOTES = [
    ...["gus>hal 1", "gus>hal 2", "gus>nobody", "self", "mia>kay"],
    ...["ida>jon", "jon>ida", "young>rae", "rae>young", "gone>sue", "sue>gone"],
  ];

  /** Of both people in each family that is not that of `kay`, `lou` and `mia`. */
  const proposals = async () => {
    const families = await owner.family.findMany({
      where: { id: { not: "theirs" } },
      include: { members: { orderBy: { userId: "asc" } } },
    });
    return new Map(
      families.map((family) => [family.members.map((m) => m.userId).join(" "), family] as const),
    );
  };
  const rowsOf = (userId: string) =>
    owner.familyRelationship.findMany({ where: { userId }, orderBy: { id: "asc" } });

  beforeAll(async () => {
    before = await migrations((name) => name < MIGRATION);
    upTo = await migrations((name) => name <= MIGRATION);
    db = await createTestDb(before.schema);
    owner = new PrismaClient({ datasourceUrl: db.ownerUrl });

    await owner.user.createMany({
      data: PEOPLE.map((id) => ({
        id,
        firstName: `First ${id}`,
        lastName: `Last ${id}`,
        dateOfBirth: id === "nobirthdate" ? null : new Date("1980-02-03"),
        restrictedReason: id === "young" ? "under_18" : null,
        deletedAt: id === "gone" ? new Date("2026-04-01") : null,
      })),
    });
    type Said = {
      type?: string;
      blood?: boolean;
      muted?: boolean;
      notes?: string;
      day?: number;
      more?: object;
    };
    const say = (id: string, userId: string, relatedUserId: string | null, said: Said = {}) => ({
      id,
      userId,
      relatedUserId,
      type: said.type ?? "cousin",
      biologicalLink: said.blood ?? null,
      doNotAlert: said.muted ?? false,
      notes: said.notes ?? null,
      createdAt: new Date(Date.UTC(2026, 2, said.day ?? 1)),
      updatedAt: new Date(Date.UTC(2026, 2, said.day ?? 1)),
      ...said.more,
    });
    const bothWays = (one: string, other: string) => [
      say(`${one}>${other}`, one, other),
      say(`${other}>${one}`, other, one),
    ];
    await owner.familyRelationship.createMany({
      data: [
        // Ada sent the invite, although the row of Ben is older.
        say("ada>ben", "ada", "ben", { day: 2, type: "parent", blood: true }),
        say("ben>ada", "ben", "ada", { day: 1, type: "child" }),
        // Nobody knows who sent this one.
        say("cleo>dan", "cleo", "dan", { day: 5 }),
        say("dan>cleo", "dan", "cleo", { day: 4 }),
        // Connected in two ways.
        say("eve>finn 1", "eve", "finn", {
          day: 1,
          type: "sibling",
          blood: false,
          muted: true,
          notes: "One",
          more: { deceased: true, deceasedAt: new Date("2026-02-01"), relatedProfileGhostId: "g" },
        }),
        say("eve>finn 2", "eve", "finn", { day: 8, type: "caregiver", blood: true, notes: "Two" }),
        say("finn>eve 1", "finn", "eve", { day: 8, type: "sibling", blood: true }),
        say("finn>eve 2", "finn", "eve", { day: 1, type: "care_recipient" }),
        // One-sided, once in two ways, and about someone who deleted their account.
        say("gus>hal 1", "gus", "hal", { type: "cousin", blood: true, muted: true }),
        say("gus>hal 2", "gus", "hal", { type: "in_law", notes: "Mine" }),
        say("gus>nobody", "gus", null),
        ...bothWays("ida", "jon"),
        ...bothWays("kay", "lou"),
        say("kay>lou 2", "kay", "lou", { type: "in_law" }),
        ...DOZEN.flatMap((friend) => bothWays("max", friend)),
        ...bothWays("nobirthdate", "pat"),
        ...bothWays("young", "rae"),
        ...bothWays("gone", "sue"),
        // In a family of three with the other two, who have said nothing about her.
        say("mia>kay", "mia", "kay", { type: "parent", blood: true, muted: true }),
        say("self", "self", "self"),
      ],
    });

    await owner.personBlock.create({ data: { blockerId: "ida", blockedId: "jon" } });
    // Kay and Lou have found each other in a new family already.
    await owner.family.create({
      data: {
        id: "theirs",
        name: "Theirs",
        creatorUserId: "kay",
        state: "open",
        members: {
          create: ["kay", "lou", "mia"].map((userId) => ({
            userId,
            state: "member",
            joinedAt: new Date("2026-04-01"),
          })),
        },
      },
    });

    const [soon, past] = [new Date(Date.now() + 600_000), new Date("2026-03-01")];
    const invite = (state: string, senderUserId: string, more: object = {}) => ({
      id: `${state} ${senderUserId}`,
      senderUserId,
      state,
      tokenHash: `${state} ${senderUserId}`,
      proposedRelationship: "cousin",
      proposedPreset: "none",
      expiresAt: soon,
      ...more,
    });
    await owner.familyInvite.createMany({
      data: [
        invite("accepted", "ada", { recipientUserId: "ben", acceptedAt: past, expiresAt: past }),
        invite("pending", "ada"),
        invite("pending", "cleo", { expiresAt: past }),
        invite("consumed_pending_acceptance", "cleo", { recipientUserId: "dan" }),
        invite("declined", "cleo", { recipientUserId: "dan", declinedAt: past }),
        invite("revoked", "dan", { revokedAt: past }),
        invite("expired", "dan", { expiresAt: past }),
      ],
    });
    await owner.consentGrant.createMany({
      data: [
        ["ada", "ben", "active"],
        ["ben", "ada", "revoked"],
        ["ida", "jon", "active"],
        ["gus", "hal", "paused"],
      ].map(([grantorUserId = "", recipientUserId = "", state = ""]) => ({
        grantorUserId,
        recipientUserId,
        state,
        preset: "full_record",
        scopes: ["conditions"],
        consentTermsVersion: "test",
      })),
    });
    old = await everything();
  });

  afterAll(async () => {
    await owner?.$disconnect();
    await db?.drop();
    await before?.remove();
    await upTo?.remove();
  });

  it("gives up while someone else writes, without a change, and works the next time", async () => {
    await owner.$transaction(
      async (tx) => {
        await tx.$executeRaw`UPDATE "FamilyRelationship" SET notes = notes WHERE id = 'self'`;
        await expect(deploy()).rejects.toThrow(/lock timeout/);
      },
      { timeout: 60_000 },
    );
    expect(await everything()).toEqual(old);

    await runPrismaCli(
      ["migrate", "resolve", "--rolled-back", MIGRATION, "--schema", upTo.schema],
      db.ownerUrl,
    );
    await deploy();
  });

  it("makes one proposed family of two for each pair that was connected", async () => {
    const families = await proposals();
    expect([...families.keys()].sort()).toEqual(
      [
        "ada ben",
        "cleo dan",
        "eve finn",
        "nobirthdate pat",
        ...DOZEN.map((friend) => `${friend} max`),
      ].sort(),
    );
    for (const family of families.values()) {
      expect(family).toMatchObject({ name: "Family", state: "proposed", closedAt: null });
      for (const member of family.members) {
        expect(member).toMatchObject({ state: "proposed", joinedAt: null, endedAt: null });
      }
    }
    // Whoever sent the invite, or else the person of the older row.
    expect(families.get("ada ben")?.creatorUserId).toBe("ada");
    expect(families.get("cleo dan")?.creatorUserId).toBe("dan");
    // Those who had found each other keep the family they have.
    expect(await owner.family.count({ where: { state: "open" } })).toBe(1);
  });

  it("keeps one answer of each person in a pair", async () => {
    expect(await rowsOf("ada")).toMatchObject([
      { id: "ada>ben", type: "parent", biologicalLink: true, doNotAlert: false },
    ]);
    expect(await rowsOf("ben")).toMatchObject([
      { id: "ben>ada", type: "child", biologicalLink: null },
    ]);
    // The newest type, a "no" about blood, and no alerts if either row said so.
    expect(await rowsOf("eve")).toMatchObject([
      {
        id: "eve>finn 2",
        type: "caregiver",
        biologicalLink: false,
        biologicalConfidence: 0,
        doNotAlert: true,
        notes: "One\nTwo",
        deceased: true,
        deceasedAt: new Date("2026-02-01"),
        relatedProfileGhostId: "g",
        createdAt: new Date("2026-03-01"),
      },
    ]);
    expect(await rowsOf("finn")).toMatchObject([
      { id: "finn>eve 1", type: "sibling", biologicalLink: true, biologicalConfidence: 1 },
    ]);
  });

  it("moves every other row to the private notes, with all that it said", async () => {
    const moved = (old.FamilyRelationship ?? []).filter(({ id }) => NOTES.includes(String(id)));
    expect(moved).toHaveLength(NOTES.length);
    expect(await all("PrivateNote")).toEqual(
      expect.arrayContaining(
        moved.map(({ biologicalConfidence: _, updatedAt: _2, visibility: _3, ...said }) => said),
      ),
    );
    expect(await owner.privateNote.count()).toBe(NOTES.length);
  });

  it("changes nothing in the rows of all other pairs", async () => {
    const unchanged = (rows: Row[] = []) =>
      rows.filter(
        (row) =>
          !["ada", "ben", "eve", "finn"].includes(String(row.userId)) &&
          !NOTES.includes(String(row.id)),
      );
    const rows = await all("FamilyRelationship");
    expect(rows).toEqual(expect.arrayContaining(unchanged(old.FamilyRelationship)));
    expect(rows.filter(({ id }) => NOTES.includes(String(id)))).toEqual([]);
    expect(await rowsOf("kay")).toHaveLength(2);
  });

  it("ends open invites, and leaves the others as they were", async () => {
    const invites = await owner.familyInvite.findMany({ orderBy: { id: "asc" } });
    expect(invites.map(({ id, state }) => [id, state])).toEqual([
      ["accepted ada", "accepted"],
      ["consumed_pending_acceptance cleo", "expired"],
      ["declined cleo", "declined"],
      ["expired dan", "expired"],
      ["pending ada", "expired"],
      ["pending cleo", "expired"],
      ["revoked dan", "revoked"],
    ]);
  });

  it("leaves grants and logs as they are, and connects nobody", async () => {
    for (const table of ["ConsentGrant", "AuditEntry", "Notice"] as const) {
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      expect(await all(table)).toEqual(old[table]);
    }
    const app = new PrismaClient({ datasourceUrl: db.appUrl });
    try {
      for (const person of PEOPLE.filter((id) => !["kay", "lou", "mia"].includes(id))) {
        const [seen] = await app.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.current_user_id', ${person}, true)`;
          return tx.$queryRaw<object[]>`
            SELECT (SELECT count(*)::int FROM app.connected_people()) AS connected,
              (SELECT count(*)::int FROM app.alert_recipients()) AS alerts,
              (SELECT count(*)::int FROM app.my_families()) AS families`;
        });
        expect(seen, person).toEqual({ connected: 0, alerts: 0, families: 0 });
      }
    } finally {
      await app.$disconnect();
    }
  });

  it("can run a second time, and then does nothing", async () => {
    const first = await everything();
    const file = join(PRISMA_DIR, "migrations", MIGRATION, "migration.sql");
    await runPrismaCli(["db", "execute", "--file", file, "--url", db.ownerUrl], db.ownerUrl);
    expect(await everything()).toEqual(first);
  });
});

describe("an offer to take over a family from before it could be taken back", () => {
  const MIGRATION = "20261228500010_take_back_handover";
  let db: TestDb;
  let owner: PrismaClient;
  let app: PrismaClient;
  let before: Awaited<ReturnType<typeof migrations>>;
  let upTo: Awaited<ReturnType<typeof migrations>>;

  beforeAll(async () => {
    before = await migrations((name) => name < MIGRATION);
    upTo = await migrations((name) => name <= MIGRATION);
    db = await createTestDb(before.schema);
    owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
    app = new PrismaClient({ datasourceUrl: db.appUrl });
  });

  afterAll(async () => {
    await app?.$disconnect();
    await owner?.$disconnect();
    await db?.drop();
    await before?.remove();
    await upTo?.remove();
  });

  /** As the API does it, with the rights of its own login. */
  const as = async (me: string, call: string) => {
    const [, rows] = await app.$transaction([
      app.$executeRaw`SELECT set_config('app.current_user_id', ${me}, true)`,
      app.$queryRawUnsafe<{ value: unknown }[]>(`SELECT app.${call} AS value`),
    ]);
    return rows[0]?.value;
  };

  it("is still open after the migration, and can then be taken back", async () => {
    for (const statement of [
      `INSERT INTO "User" (id, "firstName", "updatedAt")
       VALUES ('a', 'Ada', now()), ('b', 'Ben', now()), ('c', 'Cem', now())`,
      `INSERT INTO "Family" (id, name, "creatorUserId", state) VALUES ('f', 'Ours', 'a', 'open')`,
      `INSERT INTO "FamilyMember" (id, "familyId", "userId", state, "joinedAt")
       VALUES ('ma', 'f', 'a', 'member', now()), ('mb', 'f', 'b', 'member', now()),
         ('mc', 'f', 'c', 'member', now())`,
    ]) {
      await owner.$executeRawUnsafe(statement);
    }
    // Made by the function of before.
    expect(await as("a", "offer_family('f', 'b')")).toBe(true);
    const offers = () => owner.familyHandover.findMany({ orderBy: { toUserId: "asc" } });
    const unseen = () =>
      owner.notice.findMany({ where: { seenAt: null }, select: { userId: true, kind: true } });
    const open = await offers();
    expect(open).toMatchObject([{ familyId: "f", toUserId: "b", state: "offered" }]);
    await expect(as("a", "take_back_offer('f')")).rejects.toThrow("does not exist");

    await runPrismaCli(["migrate", "deploy", "--schema", upTo.schema], db.ownerUrl);

    expect(await offers()).toEqual(open);
    expect(await unseen()).toEqual([{ userId: "b", kind: "handover_offered" }]);
    expect(await as("b", "take_back_offer('f')")).toBeNull();
    expect(await as("a", "take_back_offer('f')")).toBe(true);
    expect(await as("a", "take_back_offer('f')")).toBe(false);
    expect(await offers()).toMatchObject([{ toUserId: "b", state: "ended" }]);
    expect(await unseen()).toEqual([]);
    expect(await as("b", `answer_offer('${open[0]?.id}', true)`)).toBe(false);

    // The replaced function kept its rights, and ends an earlier offer in the same way.
    expect(await as("a", "offer_family('f', 'b')")).toBe(true);
    expect(await as("a", "offer_family('f', 'c')")).toBe(true);
    expect(await unseen()).toEqual([{ userId: "c", kind: "handover_offered" }]);
    await expect(as("a", "end_offer('f')")).rejects.toThrow("permission denied");
  });
});
