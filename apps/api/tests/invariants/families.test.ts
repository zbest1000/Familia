// Families: who may do what, what each person learns about the others, and what is left when
// two things happen at the same moment. Run as the app's restricted database user.

import { randomUUID } from "node:crypto";

import {
  ageOn,
  FAMILY_LIMITS,
  FamilyHandoverState,
  FamilyJoinRequestState,
  FamilyMemberState,
  FamilyState,
  NoticeKind,
  TEXT_LIMITS,
} from "@familia/domain";
import { ConfigService } from "@nestjs/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { UserDbService } from "../../src/common/user-db.service";
import { createTestDb, createUser, type TestDb } from "../support/db";

let db: TestDb;
let owner: PrismaClient;
let userDb: UserDbService;

const { sql } = Prisma;
const DAY = 86_400_000;
const NOBODY = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  process.env.DATABASE_URL = db.appUrl;
  userDb = new UserDbService(new ConfigService());
});

afterAll(async () => {
  await userDb?.onModuleDestroy();
  await owner?.$disconnect();
  await db?.drop();
});

// ─── Calling the functions ───────────────────────────────────────────────

const rows = <T>(userId: string, call: Prisma.Sql) =>
  userDb.run(userId, (tx) => tx.$queryRaw<T[]>`SELECT * FROM ${call}`);

async function value<T>(userId: string, call: Prisma.Sql): Promise<T | null | undefined> {
  return (await rows<{ value: T | null }>(userId, sql`${call} AS value`))[0]?.value;
}

type Person = { userId: string; firstName: string; lastName: string; age: number | null };
type Member = Person & { state: string; joinedAt: Date };
type Request = Omit<Person, "userId"> & { id: string; i_blocked_them: boolean };
type MyFamily = {
  id: string;
  name: string;
  isCreator: boolean;
  creatorFirstName: string;
  openRequests: number | null;
};
type Grants = { id: string; state: string }[];

const createFamily = (me: string, name = "The Tests") =>
  value<string>(me, sql`app.create_family(${name})`);
const myFamilies = (me: string) => rows<MyFamily>(me, sql`app.my_families()`);
const familyPeople = (me: string, id: string) => rows<Member>(me, sql`app.family_people(${id})`);
const connectedPeople = (me: string) => rows<Person>(me, sql`app.connected_people()`);
const setLink = (me: string, familyId: string, hash: string = randomUUID()) =>
  value<Date>(me, sql`app.set_family_link(${familyId}, ${hash}, 'encrypted')`);
const endLink = (me: string, id: string) => value<boolean>(me, sql`app.end_family_link(${id})`);
const preview = (me: string, hash: string) => rows<object>(me, sql`app.preview_family(${hash})`);
const ask = (me: string, hash: string) => value<string>(me, sql`app.ask_to_join(${hash})`);
const requests = (me: string, id: string) => rows<Request>(me, sql`app.join_requests(${id})`);
const decide = (me: string, requestId: string, approve: boolean) =>
  value<boolean>(me, sql`app.decide_join_request(${requestId}, ${approve})`);
const cancel = (me: string, id: string) => value<boolean>(me, sql`app.cancel_join_request(${id})`);
const leave = (me: string, id: string) => value<Grants>(me, sql`app.leave_family(${id})`);
const removeMember = (me: string, id: string, userId: string) =>
  value<Grants>(me, sql`app.remove_member(${id}, ${userId})`);
const close = (me: string, id: string) => value<Grants>(me, sql`app.close_family(${id})`);
const leaveAll = (me: string) => value<Grants>(me, sql`app.leave_all_families()`);
const offer = (me: string, id: string, to: string) =>
  value<boolean>(me, sql`app.offer_family(${id}, ${to})`);
const answer = (me: string, offerId: string, accept: boolean) =>
  value<boolean>(me, sql`app.answer_offer(${offerId}, ${accept})`);
const block = (me: string, userId: string) => value<boolean>(me, sql`app.block_person(${userId})`);
const unblock = (me: string, userId: string) =>
  value<boolean>(me, sql`app.unblock_person(${userId})`);
const blockedIn = (me: string, hash: string) => value<boolean>(me, sql`app.blocked_in(${hash})`);

// ─── People and families to test with ────────────────────────────────────

/** Someone with a name that nobody else has, who is as old as `age`. */
async function newPerson(age = 40): Promise<string> {
  const { userId } = await createUser(db, `${randomUUID()}@example.com`);
  const born = new Date();
  born.setUTCFullYear(born.getUTCFullYear() - age, 0, 1);
  await owner.user.update({
    where: { id: userId },
    data: { firstName: `First ${userId}`, lastName: `Last ${userId}`, dateOfBirth: born },
  });
  return userId;
}

/** A family of `creator`, with its link. */
async function newFamily(creator: string, ...members: string[]) {
  const id = await createFamily(creator);
  if (!id) throw new Error("the family was not created");
  const hash = randomUUID();
  await setLink(creator, id, hash);
  for (const member of members) await join(creator, hash, member);
  return { id, hash };
}

async function askOk(person: string, hash: string): Promise<string> {
  const requestId = await ask(person, hash);
  if (!requestId || requestId.length !== NOBODY.length) throw new Error(`no request: ${requestId}`);
  return requestId;
}

async function join(creator: string, hash: string, person: string): Promise<void> {
  if (!(await decide(creator, await askOk(person, hash), true))) throw new Error("not approved");
}

/** Many people at once, straight into the tables. */
async function addMembers(familyId: string, count: number): Promise<string[]> {
  const people = Array.from({ length: count }, () => ({ id: randomUUID(), firstName: "Extra" }));
  await owner.user.createMany({ data: people });
  await owner.familyMember.createMany({
    data: people.map((p) => ({ familyId, userId: p.id, state: "member", joinedAt: new Date() })),
  });
  return people.map((p) => p.id);
}

/** What each says about the other, and a sharing grant in both directions. */
async function relate(a: string, b: string): Promise<void> {
  const consent = { preset: "emergency", consentTermsVersion: "test", state: "active" };
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    await owner.familyRelationship.create({
      data: { userId: from, relatedUserId: to, type: "cousin" },
    });
    await owner.consentGrant.create({
      data: { ...consent, grantorUserId: from, recipientUserId: to },
    });
  }
}

/** What is left of that. */
async function between(a: string, b: string) {
  const both = { in: [a, b] };
  return {
    answers: await owner.familyRelationship.count({
      where: { userId: both, relatedUserId: both },
    }),
    grants: await owner.consentGrant.count({
      where: { grantorUserId: both, recipientUserId: both, state: "active" },
    }),
  };
}
const ALL = { answers: 2, grants: 2 };
const NONE = { answers: 0, grants: 0 };

const stateIn = async (familyId: string, userId: string) =>
  (await owner.familyMember.findUnique({ where: { familyId_userId: { familyId, userId } } }))
    ?.state;
const familyState = async (id: string) =>
  (await owner.family.findUniqueOrThrow({ where: { id } })).state;
const creatorOf = async (id: string) =>
  (await owner.family.findUniqueOrThrow({ where: { id } })).creatorUserId;
const requestState = async (id: string) =>
  (await owner.familyJoinRequest.findUniqueOrThrow({ where: { id } })).state;
const openOffer = async (familyId: string) =>
  (await owner.familyHandover.findFirstOrThrow({ where: { familyId, state: "offered" } })).id;
const notices = async (userId: string) =>
  (await userDb.run(userId, (tx) => tx.notice.findMany({ orderBy: [{ createdAt: "asc" }] }))).map(
    (n) => n.kind,
  );

/** Everything that every reading function tells `me`, as text. */
async function everythingFor(me: string, familyIds: string[], hashes: string[]): Promise<string> {
  const seen: unknown[] = [await myFamilies(me), await connectedPeople(me)];
  for (const id of familyIds) seen.push(await familyPeople(me, id), await requests(me, id));
  for (const hash of hashes) seen.push(await preview(me, hash), await blockedIn(me, hash));
  return JSON.stringify(seen);
}

const person = (userId: string, age: number | null) => ({
  userId,
  firstName: `First ${userId}`,
  lastName: `Last ${userId}`,
  age,
});

// New for each test. Ada and Ben are in the first family, Ben and Cem in the second. Ada
// made the first and Cem the second. Dia is in neither.
let ada: string;
let ben: string;
let cem: string;
let dia: string;
let first: { id: string; hash: string };
let second: { id: string; hash: string };

beforeEach(async () => {
  [ada, ben, cem, dia] = await Promise.all([
    newPerson(41),
    newPerson(42),
    newPerson(43),
    newPerson(44),
  ]);
  first = await newFamily(ada, ben);
  second = await newFamily(cem, ben);
});

// ─── The tables and the shared constants ─────────────────────────────────

describe("the tables", () => {
  it.each([
    ["Family_state_check", FamilyState.options],
    ["FamilyMember_state_check", FamilyMemberState.options],
    ["FamilyJoinRequest_state_check", FamilyJoinRequestState.options],
    ["FamilyHandover_state_check", FamilyHandoverState.options],
    ["Notice_kind_check", NoticeKind.options],
  ])("%s takes the values that the app knows", async (name, options) => {
    const [check] = await owner.$queryRaw<{ definition: string }[]>`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = ${name}`;
    const values = [...(check?.definition ?? "").matchAll(/'(\w+)'/g)].map((match) => match[1]);
    expect(values).toEqual(options);
  });

  it("let people mark their own notices as seen, and change nothing else", async () => {
    await askOk(dia, first.hash);
    const update = (me: string, data: object) =>
      userDb.run(me, (tx) => tx.notice.updateMany({ where: { kind: "request_waiting" }, data }));
    expect((await update(ben, { seenAt: new Date() })).count).toBe(0);
    expect((await update(ada, { seenAt: new Date() })).count).toBe(1);
    await expect(update(ada, { kind: "joined" })).rejects.toThrow("permission denied");
    await expect(update(ada, { userId: ben })).rejects.toThrow("permission denied");
  });

  it("have helper functions that no role can run", async () => {
    const functions = await owner.$queryRaw<{ name: string }[]>`
      SELECT DISTINCT p.proname AS name
      FROM pg_proc p CROSS JOIN pg_roles r
      WHERE p.pronamespace = 'app'::regnamespace AND NOT p.prosecdef
        AND r.rolname IN ('familia_app', 'familia_system', 'familia_worker')
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
      ORDER BY 1`;
    // All from before there were families.
    expect(functions.map((f) => f.name)).toEqual([
      "current_user_id",
      "keep_grant_recipient",
      "lock_two_people",
      "preset_scopes",
    ]);
  });
});

// ─── Names and ages ──────────────────────────────────────────────────────

describe("names and ages", () => {
  it("are shown to the members of a family, and to nobody across families", async () => {
    expect(await familyPeople(ada, first.id)).toEqual([
      { ...person(ben, 42), state: "member", joinedAt: expect.any(Date) },
    ]);
    expect((await connectedPeople(ben)).sort((a, b) => (a.age ?? 0) - (b.age ?? 0))).toEqual([
      person(ada, 41),
      person(cem, 43),
    ]);
    expect(await connectedPeople(ada)).toEqual([person(ben, 42)]);
    expect(await connectedPeople(dia)).toEqual([]);

    const ids = [first.id, second.id];
    expect(await everythingFor(ada, ids, [])).not.toContain(cem);
    expect(await everythingFor(cem, ids, [])).not.toContain(ada);
    expect(await everythingFor(dia, ids, [])).toBe("[[],[],[],[],[],[]]");
  });

  it("list each person once who is in two families of mine", async () => {
    await newFamily(ada, ben);
    expect(await connectedPeople(ada)).toEqual([person(ben, 42)]);
  });

  it("are those of the account today", async () => {
    await owner.user.update({ where: { id: ben }, data: { firstName: "New", lastName: null } });
    expect(await familyPeople(ada, first.id)).toMatchObject([{ firstName: "New", lastName: null }]);
  });

  it("are for nobody before approval, except the creator who decides", async () => {
    const before = await everythingFor(ben, [first.id], []);
    const id = await askOk(dia, first.hash);
    expect(await requests(ada, first.id)).toEqual([
      {
        id,
        firstName: `First ${dia}`,
        lastName: `Last ${dia}`,
        age: 44,
        i_blocked_them: false,
      },
    ]);
    expect(await familyPeople(ada, first.id)).toHaveLength(1);
    expect(await connectedPeople(ada)).toHaveLength(1);
    expect(await everythingFor(ben, [first.id], [])).toBe(before);
    // Of the family, the person who asks has seen only what the link shows.
    expect(await everythingFor(dia, [first.id], [])).toBe("[[],[],[],[]]");
    expect(await preview(dia, first.hash)).toEqual([
      { name: "The Tests", creatorFirstName: `First ${ada}`, members: 2 },
    ]);
  });

  it("are gone for whoever leaves; the others see the name for 30 days, and no age", async () => {
    await leave(ben, first.id);
    expect(await everythingFor(ben, [first.id], [])).not.toContain(ada);
    const left = [{ ...person(ben, null), state: "ended", joinedAt: expect.any(Date) }];
    expect(await familyPeople(ada, first.id)).toEqual(left);
    expect(await connectedPeople(ada)).toEqual([]);
    const { leftDays } = FAMILY_LIMITS;
    const where = { familyId_userId: { familyId: first.id, userId: ben } };
    const setEnd = (msAgo: number) =>
      owner.familyMember.update({
        where,
        data: {
          joinedAt: new Date(Date.now() - 60 * DAY),
          endedAt: new Date(Date.now() - msAgo),
        },
      });
    await owner.familyMember.updateMany({
      where: { userId: ada },
      data: { joinedAt: new Date(Date.now() - 60 * DAY) },
    });
    await setEnd(leftDays * DAY - 60_000);
    expect(await familyPeople(ada, first.id)).toEqual(left);
    await setEnd(leftDays * DAY + 60_000);
    expect(await familyPeople(ada, first.id)).toEqual([]);
  });

  it("of someone who left are not shown to those who came later", async () => {
    await leave(ben, first.id);
    await join(ada, first.hash, dia);
    expect(await familyPeople(dia, first.id)).toMatchObject([{ userId: ada }]);
    expect(await familyPeople(ada, first.id)).toHaveLength(2);
    // Nor is there anything left once they are back.
    await join(ada, first.hash, ben);
    expect(await familyPeople(ada, first.id)).toMatchObject([
      { userId: dia, state: "member" },
      { userId: ben, state: "member", age: 42 },
    ]);
  });

  it("show nothing to a connection with no user set", async () => {
    const client = new PrismaClient({ datasourceUrl: db.appUrl });
    const call = async (fn: Prisma.Sql) =>
      (await client.$queryRaw<{ value: unknown }[]>`SELECT * FROM ${fn} AS value`)[0]?.value;
    try {
      for (const fn of [
        sql`app.my_families()`,
        sql`app.connected_people()`,
        sql`app.family_people(${first.id})`,
        sql`app.join_requests(${first.id})`,
      ]) {
        expect(await client.$queryRaw`SELECT * FROM ${fn}`).toEqual([]);
      }
      expect(await call(sql`app.create_family('Name')`)).toBeNull();
      expect(await call(sql`app.ask_to_join(${first.hash})`)).toBeNull();
      expect(await call(sql`app.leave_all_families()`)).toEqual([]);
      expect(await call(sql`app.block_person(${ada})`)).toBe(false);
      expect(await call(sql`app.close_family(${first.id})`)).toBeNull();
    } finally {
      await client.$disconnect();
    }
  });
});

describe("an age", () => {
  const ageAt = async (born: string, zone: string | null, at: string) => {
    const [row] = await owner.$queryRaw<{ age: number }[]>`
      SELECT app.age_in_years(${born}::date, ${zone}, ${at}::timestamptz) AS age`;
    return row?.age;
  };

  it.each([
    ["2008-06-15", "2026-06-14"],
    ["2008-06-15", "2026-06-15"],
    ["2008-02-29", "2026-02-28"],
    ["2008-02-29", "2026-03-01"],
    ["2008-02-29", "2028-02-28"],
    ["2008-02-29", "2028-02-29"],
    ["1930-12-31", "2026-01-01"],
  ])("of someone born on %s is on %s what the app counts too", async (born, today) => {
    expect(await ageAt(born, null, `${today}T12:00:00Z`)).toBe(ageOn(born, today));
  });

  it("changes at midnight where that person lives", async () => {
    const inNewYork = (at: string) => ageAt("2000-06-15", "America/New_York", at);
    expect(await inNewYork("2026-06-15T03:59:00Z")).toBe(25);
    expect(await inNewYork("2026-06-15T04:00:00Z")).toBe(26);
  });

  it("uses the time zone of that person, not of whoever looks", async () => {
    // One of the two is always a day ahead of the other.
    const [ahead, behind] = ["Pacific/Kiritimati", "Etc/GMT+12"];
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: ahead }).format(new Date());
    const dateOfBirth = new Date(`${Number(today.slice(0, 4)) - 30}${today.slice(4)}`);
    const set = (id: string, timezone: string) =>
      owner.user.update({ where: { id }, data: { dateOfBirth, timezone } });
    await set(ada, behind);
    await set(ben, ahead);
    expect((await connectedPeople(ada))[0]?.age).toBe(30);
    expect((await connectedPeople(ben)).find((p) => p.userId === ada)?.age).toBe(29);
  });

  it("does not fail on a time zone that nobody knows", async () => {
    for (const zone of ["Mars/Olympus", "", "'"]) {
      expect(await ageAt("2000-06-15", zone, "2026-06-15T00:00:00Z")).toBe(26);
    }
  });
});

// ─── Refusals ────────────────────────────────────────────────────────────

describe("a refusal", () => {
  const byMember = {
    family_people: (me: string, id: string) => familyPeople(me, id),
    leave_family: (me: string, id: string) => leave(me, id),
  };
  const byCreator = {
    set_family_link: (me: string, id: string) => setLink(me, id),
    end_family_link: (me: string, id: string) => endLink(me, id),
    join_requests: (me: string, id: string) => requests(me, id),
    remove_member: (me: string, id: string, member: string) => removeMember(me, id, member),
    close_family: (me: string, id: string) => close(me, id),
    offer_family: (me: string, id: string, member: string) => offer(me, id, member),
  };

  /** Every row of every family table. */
  const snapshot = async () =>
    JSON.stringify([
      await owner.family.findMany({ orderBy: { id: "asc" } }),
      await owner.familyMember.findMany({ orderBy: { id: "asc" } }),
      await owner.familyLink.findMany({ orderBy: { id: "asc" } }),
      await owner.familyJoinRequest.findMany({ orderBy: { id: "asc" } }),
      await owner.familyHandover.findMany({ orderBy: { id: "asc" } }),
      await owner.personBlock.findMany({ orderBy: { createdAt: "asc" } }),
      await owner.notice.findMany({ orderBy: { id: "asc" } }),
    ]);

  it.each(Object.entries({ ...byMember, ...byCreator }))(
    "of %s is the same for a stranger, a former member and a family that does not exist",
    async (_name, call) => {
      await join(ada, first.hash, cem);
      await leave(cem, first.id);
      await askOk(await newPerson(), first.hash);
      const before = await snapshot();
      const unknown = await call(dia, NOBODY, ben);
      expect([null, false, []]).toContainEqual(unknown);
      expect(await call(dia, first.id, ben)).toEqual(unknown);
      expect(await call(cem, first.id, ben)).toEqual(unknown);
      expect(await snapshot()).toBe(before);
    },
  );

  it.each(Object.entries(byCreator))(
    "of %s is the same for a member who is not the creator",
    async (_name, call) => {
      await askOk(dia, first.hash);
      await join(ada, first.hash, cem);
      const before = await snapshot();
      expect(await call(ben, first.id, cem)).toEqual(await call(ben, NOBODY, cem));
      expect(await snapshot()).toBe(before);
      expect(await call(ada, first.id, cem)).not.toEqual(await call(ada, NOBODY, cem));
    },
  );

  it("comes to a creator who names someone who is not a member", async () => {
    await join(ada, first.hash, cem);
    await leave(cem, first.id);
    for (const who of [ada, cem, dia, NOBODY]) {
      expect(await removeMember(ada, first.id, who)).toBeNull();
      expect(await offer(ada, first.id, who)).toBe(false);
    }
  });

  it("comes to everyone but the creator who answers a request, and the person who takes it back", async () => {
    const id = await askOk(dia, first.hash);
    for (const who of [ben, cem, dia]) {
      expect(await decide(who, id, true)).toBe(false);
      expect(await decide(who, id, false)).toBe(false);
    }
    for (const who of [ada, ben, cem]) expect(await cancel(who, id)).toBe(false);
    expect(await decide(ada, NOBODY, true)).toBe(false);
    expect(await cancel(dia, NOBODY)).toBe(false);
    expect(await requestState(id)).toBe("waiting");
  });

  it("comes to everyone but the member who was offered the family", async () => {
    await join(ada, first.hash, cem);
    await offer(ada, first.id, ben);
    const id = await openOffer(first.id);
    for (const who of [ada, cem, dia]) expect(await answer(who, id, true)).toBe(false);
    expect(await answer(ben, NOBODY, true)).toBe(false);
    expect(await creatorOf(first.id)).toBe(ada);
  });

  it("does not wait for a change in a family that is not mine", async () => {
    const id = await askOk(dia, first.hash);
    await offer(ada, first.id, ben);
    const offerId = await openOffer(first.id);
    await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Family" WHERE id = ${first.id} FOR UPDATE`;
      // If one of these waited, it would be for the end of this transaction.
      for (const call of Object.values(byCreator)) await call(cem, first.id, ben);
      await leave(cem, first.id);
      await decide(cem, id, true);
      await cancel(cem, id);
      await answer(cem, offerId, true);
      await block(ada, dia);
    });
  });
});

// ─── Creating, links and asking ──────────────────────────────────────────

describe("creating a family", () => {
  it("makes me its creator and only member", async () => {
    const id = await createFamily(dia, "Dia's");
    expect(await myFamilies(dia)).toEqual([
      { id, name: "Dia's", isCreator: true, creatorFirstName: `First ${dia}`, openRequests: 0 },
    ]);
    expect(await myFamilies(ben)).toMatchObject([
      { id: first.id, isCreator: false, creatorFirstName: `First ${ada}`, openRequests: null },
      { id: second.id, isCreator: false, creatorFirstName: `First ${cem}`, openRequests: null },
    ]);
  });

  it("needs a name that fits, and does not repeat one that does not", async () => {
    expect(await createFamily(dia, "ü".repeat(TEXT_LIMITS.familyName))).toBeTruthy();
    expect(await createFamily(dia, "ü".repeat(TEXT_LIMITS.familyName + 1))).toBeNull();
    expect(await createFamily(dia, "")).toBeNull();
  });

  it("stops at 10 families", async () => {
    const { familiesPerPerson } = FAMILY_LIMITS;
    const ids = [];
    for (let i = 0; i < familiesPerPerson; i++) ids.push(await createFamily(dia));
    expect(ids).not.toContain(null);
    expect(await createFamily(dia)).toBeNull();
    expect(await ask(dia, first.hash)).toBe("full");
    // Those that are over do not count.
    await leave(dia, ids[0] ?? "");
    expect(await createFamily(dia)).toBeTruthy();
  });
});

describe("a link", () => {
  const all = async (hash: string) => [
    await preview(dia, hash),
    await ask(dia, hash),
    await blockedIn(dia, hash),
  ];
  const NOT_WORKING = [[], null, false];

  it("works for 7 days", async () => {
    const hash = randomUUID();
    const expiresAt = await setLink(ada, first.id, hash);
    const inDays = ((expiresAt?.getTime() ?? 0) - Date.now()) / DAY;
    expect(inDays).toBeCloseTo(FAMILY_LIMITS.linkDays, 2);
    expect(await preview(dia, hash)).toHaveLength(1);
    await owner.familyLink.update({ where: { tokenHash: hash }, data: { expiresAt: new Date() } });
    expect(await all(hash)).toEqual(NOT_WORKING);
  });

  it("gives the same answers when it is unknown, replaced, ended or of a closed family", async () => {
    expect(await all("unknown")).toEqual(NOT_WORKING);

    const replacement = randomUUID();
    await setLink(ada, first.id, replacement);
    expect(await all(first.hash)).toEqual(NOT_WORKING);
    expect(await preview(dia, replacement)).toHaveLength(1);

    expect(await endLink(ada, first.id)).toBe(true);
    expect(await endLink(ada, first.id)).toBe(false);
    expect(await all(replacement)).toEqual(NOT_WORKING);

    await close(cem, second.id);
    expect(await all(second.hash)).toEqual(NOT_WORKING);
  });

  it("cannot be one that another family has, and trying says nothing and ends nothing", async () => {
    expect(await setLink(ada, first.id, second.hash)).toBeNull();
    expect(await preview(dia, first.hash)).toHaveLength(1);
    expect(await preview(dia, second.hash)).toEqual([
      { name: "The Tests", creatorFirstName: `First ${cem}`, members: 2 },
    ]);
  });

  it("can be opened before signing in, by the sign-in user, who can do nothing else", async () => {
    const system = new PrismaClient({ datasourceUrl: db.systemUrl });
    try {
      expect(await system.$queryRaw`SELECT * FROM app.preview_family(${first.hash})`).toEqual(
        await preview(dia, first.hash),
      );
      await expect(system.$queryRaw`SELECT app.ask_to_join(${first.hash})`).rejects.toThrow(
        "permission denied",
      );
    } finally {
      await system.$disconnect();
    }
  });
});

describe("asking to join", () => {
  it("waits for the creator, who is told once until they look", async () => {
    const id = await askOk(dia, first.hash);
    expect(await ask(dia, first.hash)).toBe(id);
    expect((await myFamilies(ada))[0]?.openRequests).toBe(1);
    await askOk(cem, first.hash);
    expect((await myFamilies(ada))[0]?.openRequests).toBe(2);
    // One of the first two is from when Ben asked, and was not seen either.
    expect(await notices(ada)).toEqual(["request_waiting"]);

    expect(await decide(ada, id, true)).toBe(true);
    expect(await decide(ada, id, true)).toBe(false);
    expect(await notices(dia)).toEqual(["joined"]);
    expect(await ask(dia, first.hash)).toBe("member");
    expect(await ask(ada, first.hash)).toBe("member");
  });

  it("does not work twice with a link after a no, but does with a new one", async () => {
    expect(await decide(ada, await askOk(dia, first.hash), false)).toBe(true);
    expect(await notices(dia)).toEqual(["not_accepted"]);
    expect(await notices(ben)).not.toContain("not_accepted");
    expect(await ask(dia, first.hash)).toBe("declined");
    const hash = randomUUID();
    await setLink(ada, first.id, hash);
    await askOk(dia, hash);
  });

  it("can be taken back, and done again", async () => {
    const id = await askOk(dia, first.hash);
    expect(await cancel(dia, id)).toBe(true);
    expect(await cancel(dia, id)).toBe(false);
    expect(await decide(ada, id, true)).toBe(false);
    expect(await requests(ada, first.id)).toEqual([]);
    expect(await askOk(dia, first.hash)).not.toBe(id);
  });

  it("outlives the link, and ends after 30 days", async () => {
    const id = await askOk(dia, first.hash);
    await endLink(ada, first.id);
    expect(await requests(ada, first.id)).toHaveLength(1);
    const { createdAt, expiresAt } = await owner.familyJoinRequest.findUniqueOrThrow({
      where: { id },
    });
    expect((expiresAt.getTime() - createdAt.getTime()) / DAY).toBe(FAMILY_LIMITS.requestDays);

    await owner.familyJoinRequest.update({ where: { id }, data: { expiresAt: new Date() } });
    expect(await requests(ada, first.id)).toEqual([]);
    expect((await myFamilies(ada))[0]?.openRequests).toBe(0);
    expect(await decide(ada, id, true)).toBe(false);
    expect(await cancel(dia, id)).toBe(false);
  });

  it("stops at 20 open requests", async () => {
    for (let i = 0; i < FAMILY_LIMITS.openRequestsPerFamily; i++) {
      await askOk(await newPerson(), first.hash);
    }
    expect(await ask(dia, first.hash)).toBe("full");
  });

  it("stops at 30 members, and a request from before then keeps waiting", async () => {
    const id = await askOk(dia, first.hash);
    const [extra] = await addMembers(first.id, FAMILY_LIMITS.membersPerFamily - 2);
    expect(await decide(ada, id, true)).toBe(false);
    expect(await requests(ada, first.id)).toHaveLength(1);
    expect(await ask(cem, first.hash)).toBe("full");
    await leave(extra ?? "", first.id);
    expect(await decide(ada, id, true)).toBe(true);
  });

  it("ends for a person who is in 10 families by then, without saying so", async () => {
    const id = await askOk(dia, first.hash);
    for (let i = 0; i < FAMILY_LIMITS.familiesPerPerson; i++) await createFamily(dia);
    expect(await decide(ada, id, true)).toBe(false);
    // As if they had taken it back.
    expect(await requests(ada, first.id)).toEqual([]);
    expect(await requestState(id)).toBe("ended");
  });
});

// ─── Leaving ─────────────────────────────────────────────────────────────

describe("when two people share no family any more", () => {
  beforeEach(async () => {
    await join(ada, first.hash, cem);
    await relate(ada, ben);
    await relate(ben, cem);
    await relate(ada, cem);
  });

  it("leaving deletes what they said and revokes grants, but not between others", async () => {
    const mine = await owner.consentGrant.findMany({
      where: { OR: [{ grantorUserId: ben }, { recipientUserId: ben }] },
      select: { id: true, grantorUserId: true, recipientUserId: true },
    });
    const withAda = mine.filter((g) => [g.grantorUserId, g.recipientUserId].includes(ada));
    const revoked = await leave(ben, first.id);
    expect(revoked?.map((g) => g.id).sort()).toEqual(withAda.map((g) => g.id).sort());
    expect(revoked?.map((g) => g.state)).toEqual(["active", "active"]);
    expect(await between(ada, ben)).toEqual(NONE);
    // Ben and Cem still have the second family.
    expect(await between(ben, cem)).toEqual(ALL);
    expect(await between(ada, cem)).toEqual(ALL);
    await leave(ben, second.id);
    expect(await between(ben, cem)).toEqual(NONE);
  });

  it("removing someone does the same, and ends the link", async () => {
    const revoked = await removeMember(ada, first.id, cem);
    expect(await between(ada, cem)).toEqual(NONE);
    expect(await between(ben, cem)).toEqual(ALL);
    expect(revoked).toHaveLength(2);
    expect(await ask(cem, first.hash)).toBeNull();
    expect(await familyPeople(ben, first.id)).toMatchObject([
      { userId: ada, state: "member" },
      { userId: cem, state: "ended", age: null },
    ]);
  });

  it("tells the creator nothing about grants between others", async () => {
    await leave(ben, second.id);
    const revoked = await removeMember(ada, first.id, cem);
    expect(await between(ben, cem)).toEqual(NONE);
    expect(revoked).toHaveLength(2);
  });

  it("closing a family does it for everyone, and tells them", async () => {
    const id = await askOk(dia, first.hash);
    await offer(ada, first.id, ben);
    expect(await close(ada, first.id)).toHaveLength(4);
    expect(await between(ada, ben)).toEqual(NONE);
    expect(await between(ada, cem)).toEqual(NONE);
    expect(await between(ben, cem)).toEqual(ALL);
    expect(await myFamilies(ada)).toEqual([]);
    expect(await everythingFor(ben, [first.id], [])).not.toContain(ada);
    expect(await requestState(id)).toBe("ended");
    expect(await notices(ben)).toContain("family_closed");
    expect(await notices(ada)).not.toContain("family_closed");
    await expect(openOffer(first.id)).rejects.toThrow();
  });

  it("revokes every grant that is not already over, and only those", async () => {
    const where = { grantorUserId: ada, recipientUserId: ben };
    for (const state of ["proposed", "paused", "declined", "expired", "superseded"]) {
      await owner.consentGrant.create({
        data: { ...where, preset: "emergency", consentTermsVersion: "test", state },
      });
    }
    const revoked = await leave(ben, first.id);
    expect(revoked?.map((g) => g.state).sort()).toEqual(["active", "active", "paused", "proposed"]);
    const left = await owner.consentGrant.findMany({ where, orderBy: { state: "asc" } });
    expect(left.map((g) => g.state)).toEqual([
      "declined",
      "expired",
      "revoked",
      "revoked",
      "revoked",
      "superseded",
    ]);
  });
});

describe("the creator", () => {
  it("cannot leave the others, and closes the family by leaving last", async () => {
    expect(await leave(ada, first.id)).toBeNull();
    expect(await stateIn(first.id, ada)).toBe("member");
    await leave(ben, first.id);
    expect(await leave(ada, first.id)).toEqual([]);
    expect(await familyState(first.id)).toBe("closed");
    expect(await myFamilies(ada)).toEqual([]);
  });

  it("hands over to a member who accepts, and can then leave", async () => {
    expect(await offer(ada, first.id, ben)).toBe(true);
    expect(await notices(ben)).toContain("handover_offered");
    const id = await openOffer(first.id);
    expect(await answer(ben, id, true)).toBe(true);
    expect(await answer(ben, id, true)).toBe(false);
    expect((await myFamilies(ada))[0]).toMatchObject({ isCreator: false, openRequests: null });
    expect(await close(ada, first.id)).toBeNull();
    expect(await leave(ada, first.id)).toEqual([]);
    expect(await creatorOf(first.id)).toBe(ben);
  });

  it("stays the creator after a no, or when the offer is not open any more", async () => {
    await offer(ada, first.id, ben);
    expect(await answer(ben, await openOffer(first.id), false)).toBe(true);

    // A later offer replaces an earlier one.
    await join(ada, first.hash, dia);
    await offer(ada, first.id, ben);
    const toBen = await openOffer(first.id);
    await offer(ada, first.id, dia);
    const toDia = await openOffer(first.id);
    expect(await answer(ben, toBen, true)).toBe(false);

    await removeMember(ada, first.id, dia);
    await setLink(ada, first.id, "again");
    await join(ada, "again", dia);
    expect(await answer(dia, toDia, true)).toBe(false);
    expect(await creatorOf(first.id)).toBe(ada);
  });
});

describe("leaving all families", () => {
  it("ends every membership and open request, and passes on what I manage", async () => {
    await join(ada, first.hash, dia); // Ben has been there longer
    const alone = await newFamily(ada);
    const third = await newFamily(dia, ada);
    const id = await askOk(ada, second.hash);
    await offer(ada, first.id, dia);
    await relate(ada, ben);
    await relate(ada, dia);
    await relate(ben, dia);

    expect(await leaveAll(ada)).toHaveLength(4);
    expect(await myFamilies(ada)).toEqual([]);
    expect(await connectedPeople(ada)).toEqual([]);
    expect(await requestState(id)).toBe("ended");
    expect(await between(ada, ben)).toEqual(NONE);
    expect(await between(ada, dia)).toEqual(NONE);
    expect(await between(ben, dia)).toEqual(ALL);

    expect(await creatorOf(first.id)).toBe(ben);
    expect(await notices(ben)).toContain("now_creator");
    expect(await notices(dia)).not.toContain("now_creator");
    await expect(openOffer(first.id)).rejects.toThrow();
    expect(await creatorOf(third.id)).toBe(dia);
    expect(await familyState(alone.id)).toBe("closed");
    expect(await leaveAll(ada)).toEqual([]);
  });

  it("does not let a request of mine be approved afterwards", async () => {
    const id = await askOk(dia, first.hash);
    await leaveAll(dia);
    expect(await decide(ada, id, true)).toBe(false);
    expect(await stateIn(first.id, dia)).toBeUndefined();
  });
});

// ─── Blocks ──────────────────────────────────────────────────────────────

describe("a block", () => {
  // Ben and Dia are both members of Ada's family, and neither manages it.
  beforeEach(async () => {
    await join(ada, first.hash, dia);
  });

  it.each(["who blocked", "who is blocked"])(
    "hides two members from each other: the one %s",
    async (which) => {
      const [me, them] = which === "who blocked" ? [ben, dia] : [dia, ben];
      const before = await familyPeople(me, first.id);
      const links = await preview(me, first.hash);
      await block(ben, dia);
      // Exactly the missing person, and nothing else that would tell.
      expect(await familyPeople(me, first.id)).toEqual(before.filter((p) => p.userId !== them));
      expect(await connectedPeople(me)).not.toContainEqual(
        expect.objectContaining({ userId: them }),
      );
      expect(await everythingFor(me, [first.id], [])).not.toContain(them);
      expect(await preview(me, first.hash)).toEqual(links);
      expect(await familyPeople(ada, first.id)).toHaveLength(2);

      // Nor does either see that the other has left.
      await leave(them, first.id);
      expect(await everythingFor(me, [first.id], [])).not.toContain(them);

      await unblock(ben, dia);
      expect(await familyPeople(me, first.id)).toMatchObject([
        { userId: ada },
        { userId: them, state: "ended" },
      ]);
    },
  );

  it.each(["by the creator", "of the creator"])(
    "%s leaves both names, and no age",
    async (which) => {
      if (which === "by the creator") await block(ada, ben);
      else await block(ben, ada);
      for (const [me, them] of [
        [ada, ben],
        [ben, ada],
      ] as const) {
        const seen = (await familyPeople(me, first.id)).find((p) => p.userId === them);
        expect(seen).toMatchObject(person(them, null));
        // Alerts go by this list.
        expect((await connectedPeople(me)).map((p) => p.userId)).not.toContain(them);
      }
      await leave(ben, first.id);
      expect((await familyPeople(ada, first.id)).map((p) => p.userId)).toEqual([dia]);
    },
  );

  it("shows in a request only that the creator made it, and hides the age both ways", async () => {
    await leave(ben, first.id);
    await leave(dia, first.id);
    await block(ada, ben);
    await block(dia, ada);
    await askOk(ben, first.hash);
    await askOk(dia, first.hash);
    expect(await requests(ada, first.id)).toMatchObject([
      { firstName: `First ${ben}`, age: null, i_blocked_them: true },
      { firstName: `First ${dia}`, age: null, i_blocked_them: false },
    ]);
  });

  it("is for people I am or was in a family with, and everyone else is unknown", async () => {
    expect(await block(ben, cem)).toBe(true);
    // Long ago, when nobody can see any more that Ben was there.
    await leave(ben, first.id);
    const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
    const at = (userId: string, data: object) =>
      owner.familyMember.updateMany({ where: { userId, familyId: first.id }, data });
    await at(dia, { joinedAt: daysAgo(80) });
    await at(ben, { joinedAt: daysAgo(90), endedAt: daysAgo(50) });
    expect(await familyPeople(dia, first.id)).toMatchObject([{ userId: ada }]);
    expect(await block(ben, dia)).toBe(true);
    for (const who of [NOBODY, cem, ada, ""]) expect(await block(ada, who)).toBe(false);
    // Someone who joined after I left was never there with me.
    await join(ada, first.hash, cem);
    await leave(cem, first.id);
    const late = await newPerson();
    await join(ada, first.hash, late);
    expect(await block(cem, late)).toBe(false);
    expect(await block(late, cem)).toBe(false);
    expect(await owner.personBlock.count({ where: { blockerId: { in: [ada, cem, late] } } })).toBe(
      0,
    );
  });

  it("is still possible after someone left and came back", async () => {
    await leave(dia, first.id);
    await leave(ben, first.id);
    await join(ada, first.hash, dia);
    expect(await block(ben, dia)).toBe(true);
    expect(await block(dia, ben)).toBe(true);
  });

  it("gives the same answer whether or not they blocked me, or I did before", async () => {
    await block(dia, ben);
    expect(await block(ben, dia)).toBe(true);
    expect(await block(ben, dia)).toBe(true);
    expect(await unblock(ben, dia)).toBe(true);
    // Only my own: Dia's stays, and I do not learn of it.
    expect(await unblock(ben, dia)).toBe(false);
    expect(await userDb.run(ben, (tx) => tx.personBlock.findMany())).toEqual([]);
    expect(await owner.personBlock.count({ where: { blockerId: dia, blockedId: ben } })).toBe(1);
  });

  it("warns the one who made it before joining, and tells them when the other joins", async () => {
    await leave(ben, first.id);
    await block(ben, dia);
    await block(cem, ben);
    await join(cem, second.hash, dia);
    // To Ben, who is in the second family. To nobody else.
    expect(await notices(ben)).toContain("blocked_person_joined");
    expect(await notices(cem)).not.toContain("blocked_person_joined");
    expect(await notices(dia)).not.toContain("blocked_person_joined");

    expect(await blockedIn(ben, first.hash)).toBe(true);
    expect(await blockedIn(dia, second.hash)).toBe(false); // says nothing about being blocked
    await leave(dia, first.id);
    expect(await blockedIn(ben, first.hash)).toBe(false);
  });
});

// ─── Old connections that have not agreed yet ────────────────────────────

describe("a proposed family", () => {
  let proposed: string;

  beforeEach(async () => {
    const family = await owner.family.create({
      data: {
        name: "Family",
        creatorUserId: ada,
        state: "proposed",
        members: {
          create: [
            { userId: ada, state: "proposed" },
            { userId: dia, state: "proposed" },
          ],
        },
        links: {
          create: { tokenHash: `of ${ada}`, tokenEncrypted: "x", expiresAt: new Date(9e12) },
        },
      },
    });
    proposed = family.id;
  });

  it.each(["proposed", "member"])("opens nothing while my place in it is '%s'", async (state) => {
    await owner.familyMember.updateMany({
      where: { familyId: proposed, userId: ada },
      data: { state, joinedAt: state === "member" ? new Date() : null },
    });
    expect((await myFamilies(ada)).map((f) => f.id)).toEqual([first.id]);
    for (const me of [ada, dia]) {
      const them = me === ada ? dia : ada;
      expect(await familyPeople(me, proposed)).toEqual([]);
      expect((await connectedPeople(me)).map((p) => p.userId)).not.toContain(them);
      expect(await block(me, them)).toBe(false);
      expect(await leave(me, proposed)).toBeNull();
    }
    expect(await preview(cem, `of ${ada}`)).toEqual([]);
    expect(await ask(cem, `of ${ada}`)).toBeNull();
    expect(await setLink(ada, proposed)).toBeNull();
    expect(await close(ada, proposed)).toBeNull();
    expect(await offer(ada, proposed, dia)).toBe(false);
    expect(await familyState(proposed)).toBe("proposed");
  });

  it("does not count as shared when two people end their last open one", async () => {
    await join(ada, first.hash, dia);
    await relate(ada, dia);
    await leave(dia, first.id);
    expect(await between(ada, dia)).toEqual(NONE);
  });

  it("ends when one of the two leaves all families, and leaves no trace", async () => {
    expect(await leaveAll(dia)).toEqual([]);
    expect(await familyState(proposed)).toBe("closed");
    expect(await stateIn(proposed, ada)).toBe("ended");
    expect(await stateIn(first.id, ada)).toBe("member");
    expect(await notices(ada)).not.toContain("now_creator");
    expect(await block(ada, dia)).toBe(false);
  });

  it("shows nobody who was only proposed for a family that is open", async () => {
    const place = await owner.familyMember.create({
      data: { familyId: first.id, userId: dia, state: "proposed" },
    });
    for (const state of ["proposed", "ended"]) {
      const endedAt = state === "ended" ? new Date() : null;
      await owner.familyMember.update({ where: { id: place.id }, data: { state, endedAt } });
      expect(await familyPeople(dia, first.id)).toEqual([]);
      expect((await familyPeople(ada, first.id)).map((p) => p.userId)).toEqual([ben]);
      expect(await block(ada, dia)).toBe(false);
    }
  });
});

// ─── The same moment ─────────────────────────────────────────────────────

describe("two things at the same moment", () => {
  const ROUNDS = 30;
  const TIMEOUT = 120_000;

  /** Runs `round` 30 times. In every second one the two calls start in the other order. */
  async function rounds(
    round: (
      together: <A, B>(a: () => Promise<A>, b: () => Promise<B>) => Promise<[A, B]>,
    ) => Promise<void>,
  ): Promise<void> {
    for (let i = 0; i < ROUNDS; i++) {
      await round(async (a, b) => {
        // A deadlock is an error in one of the two, and fails the test here.
        if (i % 2 === 0) return Promise.all([a(), b()]);
        const later = b();
        return Promise.all([a(), later]);
      });
    }
  }

  it(
    "approve twice: one approval",
    async () => {
      await rounds(async (together) => {
        const guest = await newPerson();
        const id = await askOk(guest, first.hash);
        const approve = () => decide(ada, id, true);
        expect((await together(approve, approve)).sort()).toEqual([false, true]);
        expect(await stateIn(first.id, guest)).toBe("member");
        expect(await notices(guest)).toEqual(["joined"]);
        await leave(guest, first.id);
      });
    },
    TIMEOUT,
  );

  it(
    "approve and cancel: one of the two",
    async () => {
      await rounds(async (together) => {
        const guest = await newPerson();
        const id = await askOk(guest, first.hash);
        const [approved, cancelled] = await together(
          () => decide(ada, id, true),
          () => cancel(guest, id),
        );
        expect(cancelled).toBe(!approved);
        expect(await requestState(id)).toBe(approved ? "approved" : "cancelled");
        expect(await stateIn(first.id, guest)).toBe(approved ? "member" : undefined);
        if (approved) await leave(guest, first.id);
      });
    },
    TIMEOUT,
  );

  it(
    "approve and withdraw consent: never a member afterwards",
    async () => {
      await rounds(async (together) => {
        const guest = await newPerson();
        const other = await newFamily(guest, dia);
        const id = await askOk(guest, first.hash);
        const [approved] = await together(
          () => decide(ada, id, true),
          () => leaveAll(guest),
        );
        expect(await requestState(id)).toBe(approved ? "approved" : "ended");
        expect(await stateIn(first.id, guest)).toBe(approved ? "ended" : undefined);
        expect(await myFamilies(guest)).toEqual([]);
        expect(await connectedPeople(guest)).toEqual([]);
        expect(await creatorOf(other.id)).toBe(dia);
        await leaveAll(dia);
      });
    },
    TIMEOUT,
  );

  it(
    "two people leave two shared families in opposite order: nothing is left between them",
    async () => {
      await rounds(async (together) => {
        const [x, y] = [await newPerson(), await newPerson()];
        const one = await newFamily(ada, x, y);
        const two = await newFamily(cem, y, x);
        await relate(x, y);
        await together(
          async () => [await leave(x, one.id), await leave(x, two.id)],
          async () => [await leave(y, two.id), await leave(y, one.id)],
        );
        expect(await between(x, y)).toEqual(NONE);
        await leaveAll(ada);
        await leaveAll(cem);
      });
    },
    TIMEOUT,
  );

  it(
    "each leaves another one of two shared families, for good: nothing is left between them",
    async () => {
      await rounds(async (together) => {
        const [x, y] = [await newPerson(), await newPerson()];
        const one = await newFamily(ada, x, y);
        const two = await newFamily(cem, y, x);
        await relate(x, y);
        await together(
          () => leave(x, one.id),
          () => leave(y, two.id),
        );
        expect(await between(x, y)).toEqual(NONE);
        await leaveAll(ada);
        await leaveAll(cem);
      });
    },
    TIMEOUT,
  );

  it(
    "both leave all families: nothing is left between them",
    async () => {
      await rounds(async (together) => {
        const [x, y] = [await newPerson(), await newPerson()];
        const families = [await newFamily(x, y), await newFamily(y, x)];
        await relate(x, y);
        await together(
          () => leaveAll(x),
          () => leaveAll(y),
        );
        expect(await between(x, y)).toEqual(NONE);
        for (const { id } of families) expect(await familyState(id)).toBe("closed");
      });
    },
    TIMEOUT,
  );

  it(
    "two families with the same people close: nothing is left between any two of them",
    async () => {
      await rounds(async (together) => {
        const people = [ada, ben, cem, dia];
        const one = await newFamily(ada, dia, cem, ben);
        const two = await newFamily(cem, ben, ada, dia);
        await owner.familyMember.updateMany({
          where: { familyId: { in: [first.id, second.id] } },
          data: { state: "ended", endedAt: new Date() },
        });
        for (const [a, b] of [
          [ada, ben],
          [ben, cem],
          [cem, dia],
        ] as const) {
          await relate(a, b);
        }
        await together(
          () => close(ada, one.id),
          () => close(cem, two.id),
        );
        const left = { userId: { in: people } };
        expect(await owner.familyRelationship.count({ where: left })).toBe(0);
      });
    },
    TIMEOUT,
  );

  it(
    "leave one family and be approved in another: they are connected, with old answers or none",
    async () => {
      await rounds(async (together) => {
        const [x, y] = [await newPerson(), await newPerson()];
        const one = await newFamily(ada, x, y);
        const two = await newFamily(y);
        const id = await askOk(x, two.hash);
        await relate(x, y);
        const [left, approved] = await together(
          () => leave(x, one.id),
          () => decide(y, id, true),
        );
        expect(left).not.toBeNull();
        expect(approved).toBe(true);
        expect((await connectedPeople(x)).map((p) => p.userId)).toEqual([y]);
        // Both or neither: never the answer of one, or answers without their grants.
        expect([ALL, NONE]).toContainEqual(await between(x, y));
        await leave(x, two.id);
        expect(await between(x, y)).toEqual(NONE);
        await leaveAll(ada);
      });
    },
    TIMEOUT,
  );

  it(
    "approve the 30th and the 31st member: one of them",
    async () => {
      const { membersPerFamily } = FAMILY_LIMITS;
      await addMembers(first.id, membersPerFamily - 3);
      const members = () =>
        owner.familyMember.count({ where: { familyId: first.id, state: "member" } });
      await rounds(async (together) => {
        expect(await members()).toBe(membersPerFamily - 1);
        const [x, y] = [await newPerson(), await newPerson()];
        const [ofX, ofY] = [await askOk(x, first.hash), await askOk(y, first.hash)];
        const [xIn, yIn] = await together(
          () => decide(ada, ofX, true),
          () => decide(ada, ofY, true),
        );
        expect(yIn).toBe(!xIn);
        expect(await members()).toBe(membersPerFamily);
        await leave(xIn ? x : y, first.id);
        await cancel(xIn ? y : x, xIn ? ofY : ofX);
      });
    },
    TIMEOUT,
  );

  it(
    "approve one person in a 10th and an 11th family: one of them",
    async () => {
      const guest = await newPerson();
      for (let i = 1; i < FAMILY_LIMITS.familiesPerPerson; i++) await createFamily(guest);
      await rounds(async (together) => {
        const [toAda, toCem] = [await askOk(guest, first.hash), await askOk(guest, second.hash)];
        const [byAda, byCem] = await together(
          () => decide(ada, toAda, true),
          () => decide(cem, toCem, true),
        );
        expect(byCem).toBe(!byAda);
        expect(await myFamilies(guest)).toHaveLength(FAMILY_LIMITS.familiesPerPerson);
        await leave(guest, byAda ? first.id : second.id);
      });
    },
    TIMEOUT,
  );

  it(
    "accept a handover while the creator closes: the family is closed or has the new creator",
    async () => {
      await rounds(async (together) => {
        const { id } = await newFamily(ada, ben);
        await relate(ada, ben);
        await offer(ada, id, ben);
        const offerId = await openOffer(id);
        const [closed, accepted] = await together(
          () => close(ada, id),
          () => answer(ben, offerId, true),
        );
        expect(accepted).toBe(closed === null);
        expect(await familyState(id)).toBe(accepted ? "open" : "closed");
        expect(await creatorOf(id)).toBe(accepted ? ben : ada);
        if (accepted) await close(ben, id);
        await owner.familyRelationship.deleteMany({ where: { userId: { in: [ada, ben] } } });
      });
    },
    TIMEOUT,
  );
});
