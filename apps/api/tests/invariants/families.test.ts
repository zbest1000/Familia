// Families: who may do what, what each person learns about the others, and what is left when
// two things happen at the same moment. Run as the app's restricted database user.

import { randomUUID } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { sha256 } from "@familia/crypto";
import {
  activityOf,
  ageOn,
  canBeSeen,
  hasHiddenCharacters,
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
import { proposeFamily } from "../support/families";

let db: TestDb;
let owner: PrismaClient;
let userDb: UserDbService;

const { sql } = Prisma;
const DAY = 86_400_000;
const NOBODY = "00000000-0000-4000-8000-000000000000";
const VERSIONS = countingVersions();

/** The hash of a new link. */
const newHash = () => sha256(randomUUID());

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
const setLink = (me: string, familyId: string, hash: string = newHash()) =>
  value<Date>(me, sql`app.set_family_link(${familyId}, ${hash}, 'encrypted')`);
const endLink = (me: string, id: string) => value<boolean>(me, sql`app.end_family_link(${id})`);
const preview = (me: string, hash: string) => rows<object>(me, sql`app.preview_family(${hash})`);
const ask = (me: string, hash: string) => value<string>(me, sql`app.ask_to_join(${hash})`);
const requests = (me: string, id: string) => rows<Request>(me, sql`app.join_requests(${id})`);
const decideCall = (requestId: string, approve: boolean) =>
  sql`app.decide_join_request(${requestId}, ${approve}, ${VERSIONS.terms}::text[],
    ${VERSIONS.health_data}::text[])`;
const decide = (me: string, requestId: string, approve: boolean) =>
  value<string>(me, decideCall(requestId, approve));
const cancel = (me: string, id: string) => value<boolean>(me, sql`app.cancel_join_request(${id})`);
const leave = (me: string, id: string) => value<Grants>(me, sql`app.leave_family(${id})`);
const removeMember = (me: string, id: string, userId: string) =>
  value<Grants>(me, sql`app.remove_member(${id}, ${userId})`);
const close = (me: string, id: string) => value<Grants>(me, sql`app.close_family(${id})`);
const leaveAll = (me: string) => value<Grants>(me, sql`app.leave_all_families()`);
const offer = (me: string, id: string, to: string) =>
  value<boolean>(me, sql`app.offer_family(${id}, ${to})`);
/** Null if it is not my family, or else whether there was an offer. */
const takeBack = (me: string, id: string) => value<boolean>(me, sql`app.take_back_offer(${id})`);
const answer = (me: string, offerId: string, accept: boolean) =>
  value<boolean>(me, sql`app.answer_offer(${offerId}, ${accept})`);
const block = (me: string, userId: string) => value<boolean>(me, sql`app.block_person(${userId})`);
const unblock = (me: string, userId: string) =>
  value<boolean>(me, sql`app.unblock_person(${userId})`);
const blockedPeople = (me: string) => rows<object>(me, sql`app.blocked_people()`);
const familyLink = (me: string, id: string) => rows<object>(me, sql`app.family_link(${id})`);
const familyOfLink = (me: string, hash: string) =>
  value<string>(me, sql`app.my_family_of_link(${hash})`);
const myRequests = (me: string) =>
  rows<{ id: string; familyName: string; expiresAt: Date }>(me, sql`app.my_join_requests()`);
const myOffers = (me: string) => rows<{ id: string; familyId: string }>(me, sql`app.my_offers()`);
const addressFor = (me: string, requestId: string) =>
  value<string>(me, sql`app.address_for_request(${requestId})`);
type Proposed = { id: string; name: string; userId: string; firstName: string; iAgreed: boolean };
const PROPOSED = sql`app.my_proposed_families(${VERSIONS.terms}::text[],
  ${VERSIONS.health_data}::text[], ${VERSIONS.family_name_age}::text[])`;
const proposedFamilies = (me: string) => rows<Proposed>(me, PROPOSED);
const agreeCall = (id: string) =>
  sql`app.agree_to_family(${id}, ${VERSIONS.terms}::text[], ${VERSIONS.health_data}::text[],
    ${VERSIONS.family_name_age}::text[])`;
const agree = (me: string, id: string) => value<string>(me, agreeCall(id));
const decline = (me: string, id: string) =>
  value<Grants>(me, sql`app.decline_proposed_family(${id})`);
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
  const hash = newHash();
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
  const answer = await decide(creator, await askOk(person, hash), true);
  if (answer !== "approved") throw new Error(`not approved: ${answer}`);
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

/** Everything that the reading functions tell `me` about others, as text. */
async function everythingFor(me: string, familyIds: string[], hashes: string[]): Promise<string> {
  const seen: unknown[] = [
    await myFamilies(me),
    await connectedPeople(me),
    await proposedFamilies(me),
  ];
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
    // None is about families. They run as whoever calls them.
    expect(functions.map((f) => f.name)).toEqual([
      "current_user_id",
      "emergency_card_view",
      "is_against_none",
      "keep_grant_recipient",
      "lock_two_people",
      "preset_scopes",
      "statements_with_records",
      "take_ended_answers",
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
    expect(await everythingFor(dia, ids, [])).toBe("[[],[],[],[],[],[],[]]");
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
    expect(await everythingFor(dia, [first.id], [])).toBe("[[],[],[],[],[]]");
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
        sql`app.family_link(${first.id})`,
        sql`app.my_join_requests()`,
        sql`app.my_offers()`,
        sql`app.blocked_people()`,
        PROPOSED,
      ]) {
        expect(await client.$queryRaw`SELECT * FROM ${fn}`).toEqual([]);
      }
      expect(await call(sql`app.create_family('Name')`)).toBeNull();
      expect(await call(sql`app.ask_to_join(${first.hash})`)).toBeNull();
      expect(await call(sql`app.my_family_of_link(${first.hash})`)).toBeNull();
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
    family_link: (me: string, id: string) => familyLink(me, id),
    end_family_link: (me: string, id: string) => endLink(me, id),
    join_requests: (me: string, id: string) => requests(me, id),
    remove_member: (me: string, id: string, member: string) => removeMember(me, id, member),
    close_family: (me: string, id: string) => close(me, id),
    offer_family: (me: string, id: string, member: string) => offer(me, id, member),
    take_back_offer: (me: string, id: string) => takeBack(me, id),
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
      expect(await decide(who, id, true)).toBeNull();
      expect(await decide(who, id, false)).toBeNull();
    }
    for (const who of [ada, ben, cem]) expect(await cancel(who, id)).toBe(false);
    expect(await decide(ada, NOBODY, true)).toBeNull();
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
    const over = await askOk(cem, first.hash);
    await cancel(cem, over);
    const id = await askOk(dia, first.hash);
    await offer(ada, first.id, ben);
    const offerId = await openOffer(first.id);
    await answer(ben, offerId, false);
    await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "Family" WHERE id = ${first.id} FOR UPDATE`;
      // If one of these waited, it would be for the end of this transaction.
      for (const call of Object.values(byCreator)) await call(cem, first.id, ben);
      await leave(cem, first.id);
      await decide(cem, id, true);
      await cancel(cem, id);
      await answer(cem, offerId, true);
      // Nor for what is over, in a family that is or was.
      await cancel(cem, over);
      await decide(ada, over, true);
      await answer(ben, offerId, true);
      await block(ada, dia);
    });
  });
});

// ─── Creating, links and asking ──────────────────────────────────────────

describe("creating a family", () => {
  it("makes me its creator and only member", async () => {
    const id = await createFamily(dia, "Dia's");
    expect(await myFamilies(dia)).toEqual([
      {
        id,
        name: "Dia's",
        isCreator: true,
        creatorFirstName: `First ${dia}`,
        openRequests: 0,
        offeredToUserId: null,
      },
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

  it("trims the name, and refuses one that nobody can see", async () => {
    const id = await createFamily(dia, `\u3000 Dia's family\n\uFEFF${" ".repeat(60)}`);
    expect(await myFamilies(dia)).toMatchObject([{ id, name: "Dia's family" }]);
    for (const name of [
      "   ",
      "\u200B",
      " \u2060\uFE0F ",
      "\u3164",
      "\u{E0020}",
      "a\nb",
      "a\u202Eb",
    ]) {
      expect(await createFamily(dia, name)).toBeNull();
    }
  });

  it("agrees with the app on every character, whether it is refused and is trimmed", async () => {
    const all = Array.from({ length: 0x10ffff }, (_, i) => i + 1).filter(
      (code) => code < 0xd800 || code > 0xdfff,
    );
    const unlike = (test: (char: string) => boolean) =>
      all.filter((code) => !test(String.fromCodePoint(code)));
    const inDatabase = (test: Prisma.Sql) =>
      owner.$queryRaw<{ code: number }[]>`
        SELECT code FROM generate_series(1, 1114111) code
        WHERE code NOT BETWEEN 55296 AND 57343 AND ${test} ORDER BY code`;
    const hidden = await inDatabase(sql`app.family_name(chr(code)) IS NULL`);
    expect(hidden.map((row) => row.code)).toEqual(
      unlike((char) => canBeSeen(char) && !hasHiddenCharacters(char)),
    );
    const trimmed = await inDatabase(sql`app.family_name(chr(code) || 'x' || chr(code)) = 'x'`);
    expect(trimmed.map((row) => row.code)).toEqual(unlike((char) => char.trim() !== ""));

    // And next to others, on which the rule depends for some. Without the large blocks in which
    // all characters are alike, as this asks for each of them many times.
    const ranges = [
      [1, 0x3500],
      [0x9f00, 0xac10],
      [0xd7a0, 0xd7ff],
      [0xe000, 0xe010],
      [0xf800, 0x12100],
      [0x1b000, 0x1fc00],
      [0x1fff0, 0x20010],
      [0x3fff0, 0x40010],
      [0xe0000, 0xe1010],
    ] as const;
    const some = all.filter((code) => ranges.some(([from, to]) => code >= from && code <= to));
    const refusedOf = async (name: Prisma.Sql) => {
      const rows = await owner.$queryRaw<{ code: number }[]>`
        SELECT code FROM unnest(${some}::int[]) code
        WHERE app.family_name(${name}) IS NULL ORDER BY code`;
      return rows.map((row) => row.code);
    };
    const hiddenIn = (name: (char: string) => string) =>
      some.filter((code) => hasHiddenCharacters(name(String.fromCodePoint(code))));
    for (const [before, after] of [
      ["a", "b"],
      ["\u0645", "\u0646"], // Arabic
      ["\u0915\u094D", "\u0937"], // Devanagari
      ["\u{1F468}", "\u{1F469}"], // emoji
      ["\u2764\uFE0F", "\u{1F525}"],
      ["\u8FBB", "\u8FBB"], // Han
      ["\u1820", "\u1820"], // Mongolian
      ["\u{1F3F4}", "\u{E007F}"], // a flag
    ] as const) {
      expect(await refusedOf(sql`${before} || chr(code) || ${after}`)).toEqual(
        hiddenIn((char) => before + char + after),
      );
    }
    // Every character before and after those that depend on one.
    for (const hidden of [
      "\u200C",
      "\u200D",
      "\uFE0F",
      "\uFE00",
      "\u{E0100}",
      "\u180B",
      "\u{E0062}",
    ]) {
      expect(await refusedOf(sql`'a' || chr(code) || ${hidden} || chr(code) || 'a'`)).toEqual(
        hiddenIn((char) => `a${char}${hidden}${char}a`),
      );
    }
  }, 120_000);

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
    const hash = newHash();
    const expiresAt = await setLink(ada, first.id, hash);
    const inDays = ((expiresAt?.getTime() ?? 0) - Date.now()) / DAY;
    expect(inDays).toBeCloseTo(FAMILY_LIMITS.linkDays, 2);
    expect(await preview(dia, hash)).toHaveLength(1);
    await owner.familyLink.update({ where: { tokenHash: hash }, data: { expiresAt: new Date() } });
    expect(await all(hash)).toEqual(NOT_WORKING);
  });

  it("gives the same answers when it is unknown, replaced, ended or of a closed family", async () => {
    expect(await all("unknown")).toEqual(NOT_WORKING);

    const replacement = newHash();
    await setLink(ada, first.id, replacement);
    expect(await all(first.hash)).toEqual(NOT_WORKING);
    expect(await preview(dia, replacement)).toHaveLength(1);

    expect(await endLink(ada, first.id)).toBe(true);
    expect(await endLink(ada, first.id)).toBe(false);
    expect(await all(replacement)).toEqual(NOT_WORKING);

    await close(cem, second.id);
    expect(await all(second.hash)).toEqual(NOT_WORKING);
  });

  it("needs a hash that is one, and does not fail on anything else", async () => {
    // Long and random, so that the index could not hold it.
    const long = Array.from({ length: 200 }, newHash).join("");
    for (const hash of ["", "x", newHash().toUpperCase(), `${newHash()}\n`, long]) {
      expect(await setLink(ada, first.id, hash)).toBeNull();
    }
    expect(await preview(dia, first.hash)).toHaveLength(1);
  });

  it("can be shown again to the creator, while it works", async () => {
    const expected = { tokenHash: first.hash, tokenEncrypted: "encrypted" };
    expect(await familyLink(ada, first.id)).toEqual([{ ...expected, expiresAt: expect.any(Date) }]);
    const hash = newHash();
    const expiresAt = await setLink(ada, first.id, hash);
    expect(await familyLink(ada, first.id)).toEqual([{ ...expected, tokenHash: hash, expiresAt }]);
    await owner.familyLink.update({ where: { tokenHash: hash }, data: { expiresAt: new Date() } });
    expect(await familyLink(ada, first.id)).toEqual([]);
    expect(await endLink(ada, first.id)).toBe(false); // nothing worked until now
    await setLink(ada, first.id);
    await endLink(ada, first.id);
    expect(await familyLink(ada, first.id)).toEqual([]);
  });

  it("leads a member to the family, and tells nobody else which one it is", async () => {
    for (const me of [ada, ben]) expect(await familyOfLink(me, first.hash)).toBe(first.id);
    await askOk(dia, first.hash);
    expect(await familyOfLink(dia, first.hash)).toBeNull();
    expect(await familyOfLink(ada, "unknown")).toBeNull();
    await leave(ben, first.id);
    expect(await familyOfLink(ben, first.hash)).toBeNull();
    await endLink(ada, first.id);
    expect(await familyOfLink(ada, first.hash)).toBeNull();
  });

  it("leaves nothing behind when it is replaced, except for requests made with it", async () => {
    await decide(ada, await askOk(dia, first.hash), false);
    for (let i = 0; i < 10; i++) await setLink(ada, first.id);
    const kept = await owner.familyLink.findMany({ where: { familyId: first.id } });
    expect(kept.filter((link) => link.endedAt === null)).toHaveLength(1);
    expect(kept).toHaveLength(2);
    expect(await ask(dia, first.hash)).toBeNull();
  });

  it("ends with the family", async () => {
    await close(ada, first.id);
    const where = { familyId: first.id, endedAt: null };
    expect(await owner.familyLink.count({ where })).toBe(0);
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

    expect(await decide(ada, id, true)).toBe("approved");
    expect(await decide(ada, id, true)).toBeNull();
    expect(await notices(dia)).toEqual(["joined"]);
    expect(await ask(dia, first.hash)).toBe("member");
    expect(await ask(ada, first.hash)).toBe("member");
  });

  it("does not work twice with a link after a no, but does with a new one", async () => {
    expect(await decide(ada, await askOk(dia, first.hash), false)).toBe("declined");
    expect(await notices(dia)).toEqual(["not_accepted"]);
    expect(await notices(ben)).not.toContain("not_accepted");
    expect(await ask(dia, first.hash)).toBe("declined");
    const hash = newHash();
    await setLink(ada, first.id, hash);
    await askOk(dia, hash);
  });

  it("can be taken back, and done again", async () => {
    const id = await askOk(dia, first.hash);
    expect(await cancel(dia, id)).toBe(true);
    expect(await cancel(dia, id)).toBe(false);
    expect(await decide(ada, id, true)).toBeNull();
    expect(await requests(ada, first.id)).toEqual([]);
    await askOk(dia, first.hash);
    expect(await requests(ada, first.id)).toHaveLength(1);
  });

  it("keeps one row for each person, however often they ask", async () => {
    for (let i = 0; i < 20; i++) await cancel(dia, await askOk(dia, first.hash));
    const where = { familyId: first.id, userId: dia };
    expect(await owner.familyJoinRequest.count({ where })).toBe(1);
    // It is as good as new.
    const id = await askOk(dia, first.hash);
    expect(await owner.familyJoinRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({
      state: "waiting",
      decidedAt: null,
    });
    await decide(ada, id, false);
    expect(await ask(dia, first.hash)).toBe("declined");
    expect(await owner.familyJoinRequest.count({ where })).toBe(1);
  });

  it("shows me what I asked for, and nobody else", async () => {
    const id = await askOk(dia, first.hash);
    const other = await askOk(dia, second.hash);
    const mine = [
      { id, familyName: "The Tests", expiresAt: expect.any(Date) },
      { id: other, familyName: "The Tests", expiresAt: expect.any(Date) },
    ];
    expect(await myRequests(dia)).toEqual(mine);
    for (const me of [ada, ben, cem]) expect(await myRequests(me)).toEqual([]);
    await decide(ada, id, false);
    expect(await myRequests(dia)).toEqual(mine.slice(1));
    await owner.familyJoinRequest.update({
      where: { id: other },
      data: { expiresAt: new Date() },
    });
    expect(await myRequests(dia)).toEqual([]);
  });

  it.each([
    ["has no birth date", { dateOfBirth: null }],
    ["is restricted", { restrictedReason: "country_closed" }],
    ["withdrew a consent", "withdraw" as const],
  ])("ends when the creator approves someone who %s, without a reason", async (_what, change) => {
    const id = await askOk(dia, first.hash);
    if (change === "withdraw") {
      await rows(dia, sql`app.withdraw_consent('health_data')`);
    } else {
      await owner.user.update({ where: { id: dia }, data: change });
    }
    expect(await decide(ada, id, true)).toBe("ended");
    expect(await requestState(id)).toBe("ended");
    expect(await requests(ada, first.id)).toEqual([]);
    expect(await stateIn(first.id, dia)).toBeUndefined();
    expect(await notices(ben)).not.toContain("blocked_person_joined");
  });

  it("ends if nobody says which versions of the legal texts count", async () => {
    const id = await askOk(dia, first.hash);
    const call = sql`app.decide_join_request(${id}, true, '{}', NULL)`;
    expect(await value<string>(ada, call)).toBe("ended");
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
    expect(await decide(ada, id, true)).toBeNull();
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
    await addMembers(first.id, FAMILY_LIMITS.membersPerFamily - 2);
    expect(await decide(ada, id, true)).toBe("full");
    expect(await requests(ada, first.id)).toHaveLength(1);
    expect(await ask(cem, first.hash)).toBe("full");
    await leave(ben, first.id);
    expect(await decide(ada, id, true)).toBe("approved");
  });

  it("ends for a person who is in 10 families by then, without saying so", async () => {
    const id = await askOk(dia, first.hash);
    for (let i = 0; i < FAMILY_LIMITS.familiesPerPerson; i++) await createFamily(dia);
    expect(await decide(ada, id, true)).toBe("ended");
    expect(await requests(ada, first.id)).toEqual([]);
    expect(await requestState(id)).toBe("ended");
  });
});

describe("the address for an email about a request", () => {
  const emailOf = async (id: string) =>
    (await owner.user.findUniqueOrThrow({ where: { id } })).email;
  /** Runs `call`, and asks for the address in the same transaction. */
  const addressWith = (me: string, call: Prisma.Sql, requestId?: string) =>
    userDb.run(me, async (tx) => {
      const [result] = await tx.$queryRaw<{ value: string }[]>`SELECT ${call} AS value`;
      const [row] = await tx.$queryRaw<{ address: string | null }[]>`
        SELECT app.address_for_request(${requestId ?? result?.value}) AS address`;
      return row?.address;
    });

  it("is the creator's when someone has just asked, and only then", async () => {
    const asks = sql`app.ask_to_join(${first.hash})`;
    expect(await addressWith(dia, asks)).toBe(await emailOf(ada));
    // The request is there already, so there is no second email.
    expect(await addressWith(dia, asks)).toBeNull();
    const id = await askOk(dia, first.hash);
    for (const me of [ada, ben, cem, dia]) expect(await addressFor(me, id)).toBeNull();
    const cancels = sql`app.cancel_join_request(${id})`;
    expect(await addressWith(dia, cancels, id)).toBeNull();
  });

  it("is that of the person who asked when the creator has just approved, and only then", async () => {
    const id = await askOk(dia, first.hash);
    expect(await addressWith(ada, decideCall(id, true), id)).toBe(await emailOf(dia));
    expect(await addressWith(ada, decideCall(id, true), id)).toBeNull();
    for (const me of [ada, ben, cem, dia]) expect(await addressFor(me, id)).toBeNull();
    const declined = await askOk(cem, first.hash);
    expect(await addressWith(ada, decideCall(declined, false), declined)).toBeNull();
    const ended = await askOk(cem, (await newFamily(ada)).hash);
    await owner.user.update({ where: { id: cem }, data: { dateOfBirth: null } });
    expect(await addressWith(ada, decideCall(ended, true), ended)).toBeNull();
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

  it("writes in the log of both that a grant ended, and not who ended it", async () => {
    await leave(ben, second.id);
    const grants = await owner.consentGrant.findMany({
      where: { grantorUserId: { in: [ben, cem] }, recipientUserId: { in: [ben, cem] } },
    });
    await removeMember(ada, first.id, cem);
    for (const grant of grants) {
      const entries = await owner.auditEntry.findMany({ where: { subjectId: grant.id } });
      expect(entries.map((entry) => entry.targetUserId).sort()).toEqual([ben, cem].sort());
      for (const entry of entries) {
        expect(entry).toMatchObject({
          eventType: "consent.revoked",
          actorUserId: null,
          fromState: "active",
          toState: "revoked",
          metadata: { reason: "no_shared_family" },
          policyVersion: POLICY_VERSION,
          clientIp: null,
        });
        expect(Math.abs(entry.createdAt.getTime() - Date.now())).toBeLessThan(60_000);
      }
    }
    // Each finds it in their own log, among what was not done by them.
    const trail = (me: string, onlyByMe: boolean) =>
      rows<{ eventType: string; toState: string; metadata: Record<string, unknown> }>(
        me,
        sql`app.audit_trail(${onlyByMe}, 'consent.revoked', NULL, 50)`,
      );
    const seen = await trail(ben, false);
    expect(seen).toHaveLength(2);
    for (const entry of seen)
      expect(activityOf(entry, { familyEnabled: true })).toBe("accessEnded");
    expect(await trail(ben, true)).toEqual([]);
    // Ada and Cem had two as well, and Ada learns nothing of the others.
    expect(await trail(ada, false)).toHaveLength(2);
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
    expect(await myOffers(ben)).toEqual([{ id, familyId: first.id }]);
    for (const me of [ada, cem, dia]) expect(await myOffers(me)).toEqual([]);
    expect(await answer(ben, id, true)).toBe(true);
    expect(await answer(ben, id, true)).toBe(false);
    expect(await myOffers(ben)).toEqual([]);
    expect((await myFamilies(ada))[0]).toMatchObject({ isCreator: false, openRequests: null });
    expect(await close(ada, first.id)).toBeNull();
    expect(await leave(ada, first.id)).toEqual([]);
    expect(await creatorOf(first.id)).toBe(ben);
  });

  it("takes an offer back: it can't be accepted, and leaves nothing new to read", async () => {
    await offer(ada, first.id, ben);
    const id = await openOffer(first.id);
    expect(await takeBack(ada, first.id)).toBe(true);
    expect(await myOffers(ben)).toEqual([]);
    expect(await answer(ben, id, true)).toBe(false);
    expect(await answer(ben, id, false)).toBe(false);
    expect(await creatorOf(first.id)).toBe(ada);
    const left = await owner.notice.findMany({ where: { userId: ben, familyId: first.id } });
    expect(left.filter(({ seenAt }) => !seenAt).map(({ kind }) => kind)).not.toContain(
      "handover_offered",
    );
    // Again, it changes nothing.
    const count = await owner.notice.count();
    expect(await takeBack(ada, first.id)).toBe(false);
    expect(await owner.notice.count()).toBe(count);
    // They can be asked again, and hear of that.
    expect(await offer(ada, first.id, ben)).toBe(true);
    expect(await myOffers(ben)).toHaveLength(1);
    const unseen = { userId: ben, kind: "handover_offered", seenAt: null };
    expect(await owner.notice.count({ where: unseen })).toBe(1);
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
    const again = newHash();
    await setLink(ada, first.id, again);
    await join(ada, again, dia);
    expect(await answer(dia, toDia, true)).toBe(false);
    expect(await creatorOf(first.id)).toBe(ada);
  });
});

describe("an offer to take over", () => {
  it("ends when the person leaves, is removed, or the family closes", async () => {
    const offered = async () => {
      const family = await newFamily(ada, dia);
      await offer(ada, family.id, dia);
      return { ...family, offerId: await openOffer(family.id) };
    };
    const [left, removed, closed] = [await offered(), await offered(), await offered()];
    await leave(dia, left.id);
    await removeMember(ada, removed.id, dia);
    await close(ada, closed.id);
    expect(await myOffers(dia)).toEqual([]);
    await join(ada, left.hash, dia);
    for (const { id, offerId } of [left, removed, closed]) {
      expect(await answer(dia, offerId, true)).toBe(false);
      expect(await creatorOf(id)).toBe(ada);
    }
  });

  it("keeps one row for each member, however often it is made", async () => {
    await join(ada, first.hash, dia);
    for (let i = 0; i < 10; i++) {
      expect(await offer(ada, first.id, ben)).toBe(true);
      expect(await offer(ada, first.id, dia)).toBe(true);
    }
    const all = await owner.familyHandover.findMany({ where: { familyId: first.id } });
    expect(all.map((h) => h.state).sort()).toEqual(["ended", "offered"]);
    expect(await answer(dia, await openOffer(first.id), true)).toBe(true);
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
    expect(await decide(ada, id, true)).toBeNull();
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

  it("is not for someone who was only there while I was away", async () => {
    // Cem leaves, Kim joins and leaves, Cem comes back.
    const kim = await newPerson();
    await join(ada, first.hash, cem);
    await leave(cem, first.id);
    await join(ada, first.hash, kim);
    await leave(kim, first.id);
    await join(ada, first.hash, cem);
    expect(await block(cem, kim)).toBe(false);
    expect(await block(kim, cem)).toBe(false);
    // Dia was there each time.
    expect(await block(dia, kim)).toBe(true);
    expect(await block(kim, dia)).toBe(true);
    await leave(cem, first.id);
    expect(await block(cem, dia)).toBe(true);
    // And the third time, both are.
    await join(ada, first.hash, cem);
    await join(ada, first.hash, kim);
    expect(await block(cem, kim)).toBe(true);
  });

  it("does not fail if the clock was set back while someone was there", async () => {
    await leave(ben, first.id);
    await owner.familyMember.updateMany({
      where: { familyId: first.id, userId: ben },
      data: { joinedAt: new Date(Date.now() + DAY) },
    });
    // When Ben was there is not known, so not with whom either. But it is no error.
    expect(await block(ben, dia)).toBe(false);
  });

  it("shows the people I blocked to me, and to nobody else", async () => {
    await block(ben, dia);
    await block(dia, ada);
    const { userId, firstName, lastName } = person(dia, null);
    expect(await blockedPeople(ben)).toEqual([
      { userId, firstName, lastName, blockedAt: expect.any(Date) },
    ]);
    expect(await blockedPeople(ada)).toEqual([]);
    expect(await blockedPeople(dia)).toMatchObject([{ userId: ada }]);
    await unblock(ben, dia);
    expect(await blockedPeople(ben)).toEqual([]);
  });

  describe("keeps the name that could be seen when it was made", () => {
    const rename = (id: string) =>
      owner.user.update({ where: { id }, data: { firstName: "New", lastName: "Name" } });
    const NAMELESS = { firstName: null, lastName: null };
    const nameOf = (id: string) => ({ firstName: `First ${id}`, lastName: `Last ${id}` });
    /** Someone leaves the first family, as if it was this many days ago. */
    const leftDaysAgo = async (days: number, who = ben) => {
      await leave(who, first.id);
      const at = (day: number) => new Date(Date.now() - day * DAY);
      await owner.familyMember.updateMany({
        where: { familyId: first.id },
        data: { joinedAt: at(days + 10) },
      });
      await owner.familyMember.updateMany({
        where: { familyId: first.id, userId: who },
        data: { endedAt: at(days) },
      });
    };

    it("so the one who blocked and left cannot be followed", async () => {
      await block(ben, ada);
      await leftDaysAgo(300);
      await rename(ben);
      const before = await everythingFor(ada, [first.id], []);
      expect(before).not.toContain(ben);
      // This needs Ben's ID, and says only what Ada knew: they were in a family together.
      expect(await block(ada, ben)).toBe(true);
      expect(await blockedPeople(ada)).toMatchObject([{ userId: ben, ...NAMELESS }]);
      expect(await everythingFor(ada, [first.id], [])).toBe(before);
      // Nor by doing it again, also once Ben has lifted his own.
      await unblock(ben, ada);
      expect(await block(ada, ben)).toBe(true);
      await unblock(ada, ben);
      await block(ada, ben);
      expect(await blockedPeople(ada)).toMatchObject([{ userId: ben, ...NAMELESS }]);
    });

    it("and not a later one, also when I block them again", async () => {
      await block(ben, dia);
      const saved = await blockedPeople(ben);
      expect(saved).toMatchObject([{ userId: dia, ...nameOf(dia) }]);
      await rename(dia);
      expect(await blockedPeople(ben)).toEqual(saved);
      expect(await block(ben, dia)).toBe(true);
      expect(await blockedPeople(ben)).toEqual(saved);
      // Without the block Ben sees the new name in the family, so this keeps that one.
      await unblock(ben, dia);
      await block(ben, dia);
      expect(await blockedPeople(ben)).toMatchObject([
        { userId: dia, firstName: "New", lastName: "Name" },
      ]);
      // Once Dia has left for long, blocking again saves none.
      await leftDaysAgo(31, dia);
      await unblock(ben, dia);
      await block(ben, dia);
      expect(await blockedPeople(ben)).toMatchObject([{ userId: dia, ...NAMELESS }]);
    });

    it.each([
      [29, true],
      [31, false],
    ])("of someone who left %i days ago: %s", async (days, visible) => {
      await leftDaysAgo(days);
      expect(await block(ada, ben)).toBe(true);
      const name = visible ? nameOf(ben) : NAMELESS;
      expect(await blockedPeople(ada)).toMatchObject([{ userId: ben, ...name }]);
    });

    it("by the rule for a family: none if they hide from me, but always the creator's", async () => {
      await block(dia, ben);
      await block(ben, dia);
      expect(await blockedPeople(ben)).toMatchObject([{ userId: dia, ...NAMELESS }]);
      await block(ada, ben);
      await block(ben, ada);
      expect(await blockedPeople(ben)).toMatchObject([
        { userId: dia },
        { userId: ada, ...nameOf(ada) },
      ]);
    });

    it("until either account is deleted", async () => {
      await block(cem, ben);
      await block(ben, dia);
      await owner.user.delete({ where: { id: ben } });
      expect(await blockedPeople(cem)).toEqual([]);
      expect(await owner.personBlock.count({ where: { blockedId: dia } })).toBe(0);
    });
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

    const other = await newFamily(ada);
    await join(ada, other.hash, dia);
    expect(await blockedIn(ben, other.hash)).toBe(true);
    expect(await blockedIn(dia, second.hash)).toBe(false); // says nothing about being blocked
    // Dia is in the first one too, but Ben was: leaving must not be a way to look for someone.
    expect(await blockedIn(ben, first.hash)).toBe(false);
    await leave(dia, other.id);
    expect(await blockedIn(ben, other.hash)).toBe(false);
  });

  it("tells nobody outside the family that someone they blocked has joined", async () => {
    await block(ben, dia);
    await join(cem, (await newFamily(cem)).hash, dia);
    expect(await notices(ben)).not.toContain("blocked_person_joined");
  });

  it.each(["handing over", "leaving"])(
    "tells the one who made it that the other manages the family now, after %s",
    async (how) => {
      // Dia takes over. Ben has blocked Dia, and Dia has blocked Cem. Kim has left.
      const kim = await newPerson();
      await join(ada, first.hash, cem);
      await join(ada, first.hash, kim);
      await block(ben, dia);
      await block(kim, dia);
      await block(dia, cem);
      await leave(kim, first.id);
      if (how === "handing over") {
        await offer(ada, first.id, dia);
        await answer(dia, await openOffer(first.id), true);
      } else {
        const where = { familyId: first.id, userId: dia };
        await owner.familyMember.updateMany({ where, data: { joinedAt: new Date(0) } });
        await leaveAll(ada);
      }
      expect(await creatorOf(first.id)).toBe(dia);
      expect((await notices(ben)).filter((kind) => kind === "blocked_person_creator")).toEqual([
        "blocked_person_creator",
      ]);
      for (const me of [ada, cem, dia, kim]) {
        expect(await notices(me)).not.toContain("blocked_person_creator");
      }
      // From now on they see each other's name.
      expect((await familyPeople(ben, first.id)).map((p) => p.userId)).toContain(dia);
    },
  );

  it.each(["who blocked", "who is blocked"])(
    "also hides and keeps apart two relatives: the one %s",
    async (which) => {
      const [me, them] = which === "who blocked" ? [ben, dia] : [dia, ben];
      await relate(ben, dia);
      await owner.familyRelationship.updateMany({
        where: { userId: { in: [ben, dia] } },
        data: { biologicalLink: true },
      });
      const byBlood = () => rows<object>(me, sql`app.agreed_blood_relatives()`);
      const alert = () =>
        userDb.run(me, async (tx) => {
          const alert = await tx.alert.create({
            data: {
              senderUserId: me,
              type: "general",
              topic: "Test",
              disclosureMode: "identified",
              state: "sent",
              contentHash: "x",
            },
          });
          await tx.alertRecipient.create({
            data: {
              alertId: alert.id,
              recipientUserId: them,
              relationshipClass: "general_family",
              messageVariantKey: "x",
              renderedMessage: "x",
              renderedMessageHash: "x",
              state: "delivered",
            },
          });
        });
      const received = () => rows<object>(them, sql`app.received_alerts(10)`);

      const sees = async () => (await connectedPeople(me)).map((p) => p.userId).includes(them);
      expect(await sees()).toBe(true);
      expect(await byBlood()).toHaveLength(1);
      await alert();
      expect(await received()).toHaveLength(1);

      await block(ben, dia);
      expect(await sees()).toBe(false);
      expect(await byBlood()).toEqual([]);
      await expect(alert()).rejects.toThrow("row-level security");
      expect(await received()).toHaveLength(1);

      await unblock(ben, dia);
      expect(await sees()).toBe(true);
      await alert();
    },
  );
});

// ─── Old connections that have not agreed yet ────────────────────────────

/** As the API saves it when someone agrees to be in a family. */
const newest = (kind: keyof typeof VERSIONS) => VERSIONS[kind].at(-1) ?? "";
async function agreeToShow(userId: string, version = newest("family_name_age")) {
  await owner.consentRecord.create({ data: { userId, kind: "family_name_age", version } });
}

describe("a proposed family", () => {
  let proposed: string;

  beforeEach(async () => {
    proposed = await proposeFamily(owner, ada, dia);
    await owner.familyLink.create({
      data: {
        familyId: proposed,
        tokenHash: `of ${ada}`,
        tokenEncrypted: "x",
        expiresAt: new Date(9e12),
      },
    });
    for (const me of [ada, dia]) await agreeToShow(me);
  });

  it.each(["nobody", "one of us"])("opens nothing while %s has agreed", async (who) => {
    if (who === "one of us") expect(await agree(ada, proposed)).toBe("waiting");
    expect((await myFamilies(ada)).map((f) => f.id)).toEqual([first.id]);
    for (const me of [ada, dia]) {
      const them = me === ada ? dia : ada;
      expect(await familyPeople(me, proposed)).toEqual([]);
      expect((await connectedPeople(me)).map((p) => p.userId)).not.toContain(them);
      expect(await leave(me, proposed)).toBeNull();
    }
    expect(await preview(cem, `of ${ada}`)).toEqual([]);
    expect(await ask(cem, `of ${ada}`)).toBeNull();
    expect(await setLink(ada, proposed)).toBeNull();
    expect(await close(ada, proposed)).toBeNull();
    expect(await offer(ada, proposed, dia)).toBe(false);
    expect(await familyState(proposed)).toBe("proposed");
  });

  it("shows the two each other's name, and neither an age nor who has agreed", async () => {
    const of = (userId: string, iAgreed = false) => ({
      id: proposed,
      name: "Family",
      userId,
      firstName: `First ${userId}`,
      lastName: `Last ${userId}`,
      iAgreed,
    });
    expect(await proposedFamilies(ada)).toEqual([of(dia)]);
    expect(await agree(dia, proposed)).toBe("waiting");
    expect(await proposedFamilies(ada)).toEqual([of(dia)]);
    expect(await proposedFamilies(dia)).toEqual([of(ada, true)]);
    expect(await proposedFamilies(ben)).toEqual([]);
    expect(await notices(ada)).not.toContain("joined");
  });

  it("opens when both have agreed, with what they said about each other", async () => {
    await relate(ada, dia);
    expect(await agree(dia, proposed)).toBe("waiting");
    expect(await agree(dia, proposed)).toBe("waiting");
    expect(await agree(ada, proposed)).toBe("open");
    expect(await familyPeople(ada, proposed)).toEqual([
      { ...person(dia, 44), state: "member", joinedAt: expect.any(Date) },
    ]);
    expect(await familyPeople(dia, proposed)).toMatchObject([person(ada, 41)]);
    expect((await myFamilies(ada)).find((f) => f.id === proposed)?.isCreator).toBe(true);
    expect(await proposedFamilies(ada)).toEqual([]);
    expect(await between(ada, dia)).toEqual(ALL);
    // It is over as a proposal.
    expect(await agree(ada, proposed)).toBeNull();
    expect(await decline(ada, proposed)).toBeNull();
    expect(await familyState(proposed)).toBe("open");
  });

  it("is refused to anyone else, and once it is over, as if it did not exist", async () => {
    for (const id of [proposed, NOBODY, first.id]) {
      expect(await agree(ben, id)).toBeNull();
      expect(await decline(ben, id)).toBeNull();
    }
    expect(await familyState(first.id)).toBe("open");
    expect(await decline(dia, proposed)).toEqual([]);
    for (const me of [ada, dia]) {
      expect(await agree(me, proposed)).toBeNull();
      expect(await decline(me, proposed)).toBeNull();
      expect(await proposedFamilies(me)).toEqual([]);
    }
  });

  it("counts towards the 10 families only once it is open", async () => {
    const most = FAMILY_LIMITS.familiesPerPerson;
    for (let i = (await myFamilies(ada)).length; i < most; i++) await createFamily(ada);
    expect(await myFamilies(ada)).toHaveLength(most);
    expect(await agree(ada, proposed)).toBe("full");
    expect(await stateIn(proposed, ada)).toBe("proposed");
    // The other one is not told why nothing opens.
    expect(await agree(dia, proposed)).toBe("waiting");
    expect(await familyState(proposed)).toBe("proposed");
    // It opens once there is room.
    await leave(ada, first.id);
    const mine = (await myFamilies(ada)).find((f) => f.id !== first.id);
    await close(ada, mine?.id ?? "");
    expect(await agree(ada, proposed)).toBe("open");
  });

  it.each<[string, () => Promise<unknown>]>([
    [
      "withdrew their agreement about health data",
      () =>
        owner.consentRecord.updateMany({
          where: { userId: ada, kind: "health_data" },
          data: { withdrawnAt: new Date() },
        }),
    ],
    [
      "has not finished their account",
      () => owner.user.update({ where: { id: ada }, data: { country: null } }),
    ],
    [
      "agreed to an older text about name and age",
      () =>
        owner.consentRecord.updateMany({
          where: { userId: ada, kind: "family_name_age" },
          data: { version: "2020-01-01" },
        }),
    ],
  ])("stays proposed while the other one %s", async (_, change) => {
    expect(await agree(ada, proposed)).toBe("waiting");
    await change();
    expect(await agree(dia, proposed)).toBe("waiting");
    expect(await familyState(proposed)).toBe("proposed");
    expect(await connectedPeople(dia)).toEqual([]);
  });

  /** What Ada sees after `change`, whether or not Dia agrees after that. */
  const adaSees = async (change: () => Promise<unknown>, back: () => Promise<unknown>) => {
    const seen: unknown[] = [];
    for (const diaAgrees of [false, true]) {
      const id = await proposeFamily(owner, ada, dia);
      const mine = async () => {
        const list = await proposedFamilies(ada).catch(() => null);
        return list ? list.find((f) => f.id === id)?.iAgreed : "not ready";
      };
      const steps = [await agree(ada, id), await mine()];
      await change();
      if (diaAgrees) expect(await agree(dia, id)).toBe("waiting");
      steps.push(await mine());
      await back();
      steps.push(await mine());
      seen.push(steps);
      // She can agree again, and it is not stuck.
      expect(await agree(ada, id)).toBe(diaAgrees ? "open" : "waiting");
      if (diaAgrees) await close(ada, id);
      else await decline(ada, id);
    }
    return seen;
  };

  it.each(["terms", "health_data", "family_name_age"] as const)(
    "asks again after a newer text about %s, and that never tells if the other one agreed",
    async (kind) => {
      const where = { userId: ada, kind };
      const seen = await adaSees(
        () => owner.consentRecord.updateMany({ where, data: { version: "2020-01-01" } }),
        () => owner.consentRecord.create({ data: { ...where, version: newest(kind) } }),
      );
      // Without the other two texts, the app shows nothing until she has agreed again.
      const during = kind === "family_name_age" ? false : "not ready";
      const steps = ["waiting", true, during, false];
      expect(seen).toEqual([steps, steps]);
    },
  );

  it("keeps an agreement while the account is not ready, whether or not the other one agreed", async () => {
    const setCountry = (country: string | null) =>
      owner.user.update({ where: { id: ada }, data: { country } });
    const seen = await adaSees(
      () => setCountry(null),
      () => setCountry("US"),
    );
    const steps = ["waiting", true, "not ready", true];
    expect(seen).toEqual([steps, steps]);
  });

  it("asks again after a tenth family, and that never tells if the other one agreed", async () => {
    let tenth = "";
    while ((await myFamilies(ada)).length < FAMILY_LIMITS.familiesPerPerson - 1) {
      await createFamily(ada);
    }
    const seen = await adaSees(
      async () => (tenth = (await createFamily(ada)) ?? ""),
      () => close(ada, tenth),
    );
    const steps = ["waiting", true, false, false];
    expect(seen).toEqual([steps, steps]);
  });

  it("asks again when a proposed family that opens is the tenth", async () => {
    while ((await myFamilies(ada)).length < FAMILY_LIMITS.familiesPerPerson - 1) {
      await createFamily(ada);
    }
    const other = await proposeFamily(owner, ada, cem);
    await agreeToShow(cem);
    for (const id of [proposed, other]) expect(await agree(ada, id)).toBe("waiting");
    expect(await agree(cem, other)).toBe("open");
    expect(await proposedFamilies(ada)).toMatchObject([{ id: proposed, iAgreed: false }]);
    expect(await agree(dia, proposed)).toBe("waiting");
  });

  it.each(["before", "after"])(
    "can be declined %s agreeing, and what we said goes",
    async (when) => {
      await relate(ada, dia);
      if (when === "after") await agree(dia, proposed);
      const revoked = await decline(dia, proposed);
      expect(revoked?.map((g) => g.state)).toEqual(["active", "active"]);
      expect(await between(ada, dia)).toEqual(NONE);
      expect(await proposedFamilies(ada)).toEqual([]);
      expect(await familyState(proposed)).toBe("closed");
      // The other one is not told.
      expect(await notices(ada)).toEqual(
        (await notices(ada)).filter((k) => k === "request_waiting"),
      );
    },
  );

  it("leaves what two people said while they share an open family, and only then", async () => {
    await join(ada, first.hash, dia);
    await relate(ada, dia);
    await decline(dia, proposed);
    expect(await between(ada, dia)).toEqual(ALL);

    // A proposal does not keep it, and stays.
    const again = await proposeFamily(owner, ada, dia);
    await leave(dia, first.id);
    expect(await between(ada, dia)).toEqual(NONE);
    expect(await proposedFamilies(dia)).toMatchObject([{ id: again }]);
    expect(await agree(dia, again)).toBe("waiting");
    expect(await agree(ada, again)).toBe("open");
  });

  it("ends when one blocks the other, who sees the same as after a decline", async () => {
    await relate(ada, dia);
    expect(await block(ada, dia)).toBe(true);
    expect(await blockedPeople(ada)).toMatchObject([{ firstName: `First ${dia}` }]);
    expect(await between(ada, dia)).toEqual(NONE);
    const blocked = await everythingFor(dia, [proposed], []);
    expect([await proposedFamilies(dia), await notices(dia)]).toEqual([[], []]);

    const other = await proposeFamily(owner, ben, dia);
    await decline(ben, other);
    expect(await everythingFor(dia, [other], [])).toBe(blocked);
  });

  it("lets me block someone whom I was connected with before, but by no name", async () => {
    await decline(dia, proposed);
    expect(await block(dia, ada)).toBe(true);
    expect(await blockedPeople(dia)).toMatchObject([{ firstName: null, lastName: null }]);
    expect(await block(dia, ben)).toBe(false);
  });

  it("ends when one of the two leaves all families, and leaves no trace", async () => {
    await relate(ada, dia);
    expect(await leaveAll(dia)).toHaveLength(2);
    expect(await between(ada, dia)).toEqual(NONE);
    expect(await familyState(proposed)).toBe("closed");
    expect(await stateIn(proposed, ada)).toBe("ended");
    expect(await stateIn(first.id, ada)).toBe("member");
    expect(await notices(ada)).not.toContain("now_creator");
  });

  it("shows nobody who was only proposed for a family that is open", async () => {
    const place = await owner.familyMember.create({
      data: { familyId: first.id, userId: cem, state: "proposed" },
    });
    for (const state of ["proposed", "ended"]) {
      const endedAt = state === "ended" ? new Date() : null;
      await owner.familyMember.update({ where: { id: place.id }, data: { state, endedAt } });
      expect(await familyPeople(cem, first.id)).toEqual([]);
      expect((await familyPeople(ada, first.id)).map((p) => p.userId)).toEqual([ben]);
      expect(await block(ada, cem)).toBe(false);
    }
  });
});

describe("a private note", () => {
  it("is read by no function in the database", async () => {
    const functions = await owner.$queryRaw<object[]>`
      SELECT proname FROM pg_proc
      WHERE pronamespace IN ('app'::regnamespace, 'public'::regnamespace)
        AND prosrc ILIKE '%PrivateNote%'`;
    expect(functions).toEqual([]);
    const triggers = await owner.$queryRaw<object[]>`
      SELECT tgname FROM pg_trigger WHERE tgrelid = '"PrivateNote"'::regclass AND NOT tgisinternal`;
    expect(triggers).toEqual([]);
  });
});

// ─── The same moment ─────────────────────────────────────────────────────

describe("two things at the same moment", () => {
  const ROUNDS = 30;
  const TIMEOUT = 120_000;

  /**
   * Makes a change as `me`, and saves it only when `second`, which starts after it, waits
   * for it. So `second` has seen the state before the change.
   */
  async function behind<T>(me: string, change: Prisma.Sql, second: () => Promise<T>): Promise<T> {
    const started = await userDb.run(me, async (tx) => {
      await tx.$queryRaw`SELECT * FROM ${change} AS value`;
      const running = second();
      running.catch(() => undefined); // it is awaited below
      for (let tries = 0; ; tries++) {
        const [row] = await owner.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
          ) AS waiting`;
        if (row?.waiting) return { running };
        if (tries === 200) throw new Error("the second one does not wait");
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    });
    return started.running;
  }

  it("offers nothing to someone who is just leaving", async () => {
    const leaves = sql`app.leave_family(${first.id})`;
    expect(await behind(ben, leaves, () => offer(ada, first.id, ben))).toBe(false);
    // Or Ben could take over with it when he is back.
    await join(ada, first.hash, ben);
    expect(await myOffers(ben)).toEqual([]);
  });

  it("does not remove someone who is just leaving", async () => {
    const leaves = sql`app.leave_family(${first.id})`;
    expect(await behind(ben, leaves, () => removeMember(ada, first.id, ben))).toBeNull();
    // The link goes only when someone is removed.
    expect(await preview(ada, first.hash)).toHaveLength(1);
  });

  it.each(["close_family", "end_family_link", "set_family_link"])(
    "asks for nothing with a link that %s is just ending",
    async (name) => {
      const change = {
        close_family: sql`app.close_family(${first.id})`,
        end_family_link: sql`app.end_family_link(${first.id})`,
        set_family_link: sql`app.set_family_link(${first.id}, ${newHash()}, 'x')`,
      }[name];
      if (!change) throw new Error(name);
      expect(await behind(ada, change, () => ask(dia, first.hash))).toBeNull();
      expect(await owner.familyJoinRequest.count({ where: { userId: dia } })).toBe(0);
    },
  );

  it("does not approve someone who is just withdrawing", async () => {
    const id = await askOk(dia, first.hash);
    const leaves = sql`app.leave_all_families()`;
    expect(await behind(dia, leaves, () => decide(ada, id, true))).toBeNull();
    expect(await stateIn(first.id, dia)).toBeUndefined();
  });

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
        expect((await together(approve, approve)).sort()).toEqual(["approved", null]);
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
        const [answered, cancelled] = await together(
          () => decide(ada, id, true),
          () => cancel(guest, id),
        );
        const approved = answered === "approved";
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
        expect(approved).toBe("approved");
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
        expect([xIn, yIn].sort()).toEqual(["approved", "full"]);
        expect(await members()).toBe(membersPerFamily);
        await leaveAll(x);
        await leaveAll(y);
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
        expect([byAda, byCem].sort()).toEqual(["approved", "ended"]);
        expect(await myFamilies(guest)).toHaveLength(FAMILY_LIMITS.familiesPerPerson);
        await leave(guest, byAda === "approved" ? first.id : second.id);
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

  it.each([true, false])(
    "take an offer back while it is answered with %s: exactly one of the two counts",
    async (accept) => {
      await rounds(async (together) => {
        const { id } = await newFamily(ada, ben);
        await offer(ada, id, ben);
        const offerId = await openOffer(id);
        const [taken, answered] = await together(
          () => takeBack(ada, id),
          () => answer(ben, offerId, accept),
        );
        expect(answered).toBe(taken !== true);
        // After a yes the family is not Ada's any more. After a no there was nothing left.
        if (answered) expect(taken).toBe(accept ? null : false);
        const isBens = answered === true && accept;
        expect(await creatorOf(id)).toBe(isBens ? ben : ada);
        const { state } = await owner.familyHandover.findUniqueOrThrow({ where: { id: offerId } });
        expect(state).toBe(!answered ? "ended" : accept ? "accepted" : "declined");
        await close(isBens ? ben : ada, id);
      });
    },
    TIMEOUT,
  );

  it(
    "agree at once: the second of the two opens the family",
    async () => {
      for (const me of [ada, dia]) await agreeToShow(me);
      await rounds(async (together) => {
        const id = await proposeFamily(owner, ada, dia);
        const said = await together(
          () => agree(ada, id),
          () => agree(dia, id),
        );
        expect([...said].sort()).toEqual(["open", "waiting"]);
        expect(await familyState(id)).toBe("open");
        await close(ada, id);
      });
    },
    TIMEOUT,
  );

  it(
    "agree while the other declines: no family",
    async () => {
      for (const me of [ada, dia]) await agreeToShow(me);
      await rounds(async (together) => {
        const id = await proposeFamily(owner, ada, dia);
        await agree(ada, id);
        const [agreed, declined] = await together(
          () => agree(dia, id),
          () => decline(ada, id),
        );
        // It opened just before, or it is gone.
        expect([agreed, declined === null]).toEqual(
          agreed === "open" ? ["open", true] : [null, false],
        );
        expect(await familyState(id)).toBe(agreed === "open" ? "open" : "closed");
        if (agreed === "open") await close(ada, id);
      });
    },
    TIMEOUT,
  );

  it(
    "agree to two families with room for one: one opens",
    async () => {
      const guest = await newPerson();
      for (const me of [ada, dia, guest]) await agreeToShow(me);
      for (let i = 1; i < FAMILY_LIMITS.familiesPerPerson; i++) await createFamily(guest);
      await rounds(async (together) => {
        const [one, two] = [
          await proposeFamily(owner, ada, guest),
          await proposeFamily(owner, dia, guest),
        ];
        await agree(ada, one);
        await agree(dia, two);
        const said = await together(
          () => agree(guest, one),
          () => agree(guest, two),
        );
        expect([...said].sort()).toEqual(["full", "open"]);
        expect(await myFamilies(guest)).toHaveLength(FAMILY_LIMITS.familiesPerPerson);
        if (said[0] === "open") await close(ada, one);
        else await close(dia, two);
      });
    },
    TIMEOUT,
  );

  it(
    "every two changes for the same people and families: no deadlock, and nothing half done",
    async () => {
      // Two families of the same three people. In one, `a` is the creator and offers it to
      // `b`. In the other, `b` is the creator and offers it to `c`. `g` waits for both. `b` and
      // `n` have a proposed family, which `b` has agreed to.
      const newWorld = (name: string) => ({
        name,
        ...{ a: randomUUID(), b: randomUUID(), c: randomUUID(), g: randomUUID(), n: randomUUID() },
        one: { id: randomUUID(), hash: newHash(), request: randomUUID(), offer: randomUUID() },
        two: { id: randomUUID(), hash: newHash(), request: randomUUID(), offer: randomUUID() },
        proposed: randomUUID(),
      });
      type World = ReturnType<typeof newWorld>;
      type Who = "a" | "b" | "c" | "g" | "n";
      const withdraw = () => sql`(SELECT app.withdraw_consent('health_data')) w,
        LATERAL (SELECT app.leave_all_families() WHERE w IS NOT NULL)`;
      const block = (who: Who) => (w: World) => sql`app.block_person(${w[who]})`;
      const alert = (w: World) => sql`(
        SELECT app.lock_two_people(me, other) FROM (
          SELECT ${w.b} AS me, other FROM unnest(ARRAY[${w.a}, ${w.c}]) other
          ORDER BY least(other, ${w.b}), greatest(other, ${w.b}) OFFSET 0
        ) pairs
      )`;
      const CHANGES: Record<string, [Who, (w: World) => Prisma.Sql]> = {
        create: ["b", () => sql`app.create_family('New')`],
        link: ["a", (w) => sql`app.set_family_link(${w.one.id}, ${newHash()}, 'x')`],
        unlink: ["a", (w) => sql`app.end_family_link(${w.one.id})`],
        ask1: ["n", (w) => sql`app.ask_to_join(${w.one.hash})`],
        ask2: ["n", (w) => sql`app.ask_to_join(${w.two.hash})`],
        askAgain: ["g", (w) => sql`app.ask_to_join(${w.one.hash})`],
        approve1: ["a", (w) => decideCall(w.one.request, true)],
        approve2: ["b", (w) => decideCall(w.two.request, true)],
        decline1: ["a", (w) => decideCall(w.one.request, false)],
        cancel1: ["g", (w) => sql`app.cancel_join_request(${w.one.request})`],
        leaveB1: ["b", (w) => sql`app.leave_family(${w.one.id})`],
        leaveC1: ["c", (w) => sql`app.leave_family(${w.one.id})`],
        leaveC2: ["c", (w) => sql`app.leave_family(${w.two.id})`],
        leaveA2: ["a", (w) => sql`app.leave_family(${w.two.id})`],
        removeB1: ["a", (w) => sql`app.remove_member(${w.one.id}, ${w.b})`],
        removeC1: ["a", (w) => sql`app.remove_member(${w.one.id}, ${w.c})`],
        removeC2: ["b", (w) => sql`app.remove_member(${w.two.id}, ${w.c})`],
        close1: ["a", (w) => sql`app.close_family(${w.one.id})`],
        close2: ["b", (w) => sql`app.close_family(${w.two.id})`],
        withdrawA: ["a", withdraw],
        withdrawB: ["b", withdraw],
        withdrawC: ["c", withdraw],
        withdrawG: ["g", withdraw],
        offerC1: ["a", (w) => sql`app.offer_family(${w.one.id}, ${w.c})`],
        takeBack1: ["a", (w) => sql`app.take_back_offer(${w.one.id})`],
        acceptB1: ["b", (w) => sql`app.answer_offer(${w.one.offer}, true)`],
        acceptC2: ["c", (w) => sql`app.answer_offer(${w.two.offer}, true)`],
        blockBC: ["b", block("c")],
        blockCB: ["c", block("b")],
        blockAB: ["a", block("b")],
        unblock: ["b", (w) => sql`app.unblock_person(${w.a})`],
        alert: ["b", alert],
        agreeN: ["n", (w) => agreeCall(w.proposed)],
        agreeB: ["b", (w) => agreeCall(w.proposed)],
        declineN: ["n", (w) => sql`app.decline_proposed_family(${w.proposed})`],
        declineB: ["b", (w) => sql`app.decline_proposed_family(${w.proposed})`],
        withdrawN: ["n", withdraw],
        blockBN: ["b", block("n")],
        blockNB: ["n", block("b")],
      };
      const names = Object.keys(CHANGES);
      const worlds = names.flatMap((x, i) => names.slice(i).map((y) => newWorld(`${x} + ${y}`)));

      const joinedAt = new Date(Date.now() - DAY);
      const later = new Date(Date.now() + DAY);
      const each = <T>(make: (w: World) => T[]): T[] => worlds.flatMap(make);
      const pairs = (w: World) => [
        { name: "ab", from: w.a, to: w.b },
        { name: "ba", from: w.b, to: w.a },
        { name: "bc", from: w.b, to: w.c },
        { name: "cb", from: w.c, to: w.b },
        { name: "ac", from: w.a, to: w.c },
        { name: "ca", from: w.c, to: w.a },
        { name: "bn", from: w.b, to: w.n },
        { name: "nb", from: w.n, to: w.b },
      ];
      await owner.user.createMany({
        data: each((w) =>
          [w.a, w.b, w.c, w.g, w.n].map((id) => ({
            id,
            firstName: "Pair",
            country: "US",
            dateOfBirth: new Date("1980-02-03"),
          })),
        ),
      });
      await owner.consentRecord.createMany({
        data: each((w) =>
          [w.a, w.b, w.c, w.g, w.n].flatMap((userId) =>
            (["terms", "health_data", "family_name_age"] as const).map((kind) => ({
              userId,
              kind,
              version: VERSIONS[kind].at(-1) ?? "",
            })),
          ),
        ),
      });
      const families = (w: World) => [
        { ...w.one, creator: w.a, heir: w.b },
        { ...w.two, creator: w.b, heir: w.c },
      ];
      await owner.family.createMany({
        data: each((w) =>
          families(w).map(({ id, creator }) => ({
            id,
            name: w.name,
            creatorUserId: creator,
            state: "open",
          })),
        ),
      });
      await owner.familyMember.createMany({
        data: each((w) =>
          families(w).flatMap(({ id }) =>
            [w.a, w.b, w.c].map((userId) => ({ familyId: id, userId, state: "member", joinedAt })),
          ),
        ),
      });
      await owner.family.createMany({
        data: each((w) => [
          { id: w.proposed, name: w.name, creatorUserId: w.b, state: "proposed" },
        ]),
      });
      await owner.familyMember.createMany({
        data: each((w) => [
          { familyId: w.proposed, userId: w.b, state: "member", agreedAt: later },
          { familyId: w.proposed, userId: w.n, state: "proposed" },
        ]),
      });
      await owner.familyLink.createMany({
        data: each((w) =>
          families(w).map(({ id, hash }) => ({
            id: hash,
            familyId: id,
            tokenHash: hash,
            tokenEncrypted: "x",
            expiresAt: later,
          })),
        ),
      });
      await owner.familyJoinRequest.createMany({
        data: each((w) =>
          families(w).map(({ id, hash, request }) => ({
            id: request,
            familyId: id,
            linkId: hash,
            userId: w.g,
            state: "waiting",
            expiresAt: later,
          })),
        ),
      });
      await owner.familyHandover.createMany({
        data: each((w) =>
          families(w).map(({ id, offer, heir }) => ({
            id: offer,
            familyId: id,
            toUserId: heir,
            state: "offered",
          })),
        ),
      });
      await owner.familyRelationship.createMany({
        data: each((w) =>
          pairs(w).map(({ name, from, to }) => ({
            id: `${name} ${from}`,
            userId: from,
            relatedUserId: to,
            type: "cousin",
          })),
        ),
      });
      await owner.consentGrant.createMany({
        data: each((w) =>
          pairs(w).map(({ from, to }) => ({
            grantorUserId: from,
            recipientUserId: to,
            preset: "emergency",
            consentTermsVersion: "test",
            state: "active",
          })),
        ),
      });

      const url = new URL(db.appUrl);
      url.searchParams.set("connection_limit", "16");
      const app = new PrismaClient({ datasourceUrl: url.href });
      const failed: string[] = [];
      const run = (w: World, change: string) => {
        const [who, call] = CHANGES[change] ?? [];
        if (!who || !call) throw new Error(change);
        return app.$transaction(
          async (tx) => {
            await tx.$executeRaw`SELECT set_config('app.current_user_id', ${w[who]}, true)`;
            // As UserDbService.run() does, which has no pool of this size. Withdrawing takes a
            // stronger lock on the person's own row itself.
            if (!change.startsWith("withdraw")) {
              const [account] = await tx.$queryRaw<{ ready: boolean }[]>`
                SELECT app.lock_my_account_if_ready(${VERSIONS.terms}::text[],
                  ${VERSIONS.health_data}::text[]) AS ready`;
              if (!account?.ready) return;
            }
            await tx.$queryRaw`SELECT 1 AS done FROM ${call(w)}`;
            await tx.$executeRaw`SELECT pg_sleep(random() * 0.01)`;
          },
          { maxWait: 60_000, timeout: 60_000 },
        );
      };
      try {
        const queue = [...worlds];
        const work = async () => {
          for (let w = queue.pop(); w; w = queue.pop()) {
            const [x = "", y = ""] = w.name.split(" + ");
            const world = w;
            const both = Math.random() < 0.5 ? [x, y] : [y, x];
            for (const result of await Promise.allSettled(both.map((name) => run(world, name)))) {
              if (result.status === "rejected") failed.push(`${w.name}: ${String(result.reason)}`);
            }
          }
        };
        await Promise.all(Array.from({ length: 8 }, work));
      } finally {
        await app.$disconnect();
      }
      expect(failed).toEqual([]);

      const people = Prisma.join(each((w) => [w.a, w.b, w.c, w.g, w.n]).map((id) => sql`(${id})`));
      const ids = each((w) => [w.one.id, w.two.id, w.proposed]);
      const wrong = await owner.$queryRaw<{ what: string; name: string }[]>`
        WITH person(id) AS (VALUES ${people}),
        f AS (SELECT * FROM "Family" WHERE id = ANY (${ids})),
        m AS (SELECT * FROM "FamilyMember" WHERE state = 'member'),
        together AS (
          SELECT x."userId" AS one, y."userId" AS other
          FROM m x JOIN m y ON y."familyId" = x."familyId"
          JOIN "Family" o ON o.id = x."familyId" AND o.state = 'open'
          UNION ALL
          -- What two people said waits for their answer.
          SELECT x."userId", y."userId"
          FROM "FamilyMember" x JOIN "FamilyMember" y ON y."familyId" = x."familyId"
          JOIN "Family" o ON o.id = x."familyId" AND o.state = 'proposed'
          WHERE x.state <> 'ended' AND y.state <> 'ended'
        ),
        open_offer AS (SELECT * FROM "FamilyHandover" WHERE state = 'offered'),
        open_link AS (SELECT * FROM "FamilyLink" WHERE "endedAt" IS NULL),
        waiting AS (SELECT * FROM "FamilyJoinRequest" WHERE state = 'waiting')
        SELECT 'open without its creator' AS what, name FROM f
        WHERE state = 'open'
          AND NOT EXISTS (SELECT 1 FROM m WHERE "familyId" = f.id AND "userId" = f."creatorUserId")
        UNION ALL
        SELECT 'closed, but not for everything', name FROM f
        WHERE state = 'closed' AND (
          EXISTS (SELECT 1 FROM m WHERE "familyId" = f.id)
          OR EXISTS (SELECT 1 FROM open_offer WHERE "familyId" = f.id)
          OR EXISTS (SELECT 1 FROM open_link WHERE "familyId" = f.id)
          OR EXISTS (SELECT 1 FROM waiting WHERE "familyId" = f.id)
        )
        UNION ALL
        SELECT 'an offer to someone else than a member', name FROM f JOIN open_offer h
          ON h."familyId" = f.id
        WHERE h."toUserId" = f."creatorUserId"
          OR NOT EXISTS (SELECT 1 FROM m WHERE "familyId" = f.id AND "userId" = h."toUserId")
        UNION ALL
        SELECT 'two offers or links', name FROM f
        WHERE (SELECT count(*) FROM open_offer WHERE "familyId" = f.id) > 1
          OR (SELECT count(*) FROM open_link WHERE "familyId" = f.id) > 1
        UNION ALL
        SELECT 'a member who asks to join', name FROM f JOIN waiting r ON r."familyId" = f.id
        JOIN m ON m."familyId" = f.id AND m."userId" = r."userId"
        UNION ALL
        SELECT 'open or proposed for one of its two people', name FROM f
        WHERE EXISTS (SELECT 1 FROM "FamilyMember" x
            WHERE x."familyId" = f.id AND x."joinedAt" IS NULL)
          AND CASE state
            WHEN 'open' THEN true
            WHEN 'proposed' THEN 2 <> (
              SELECT count(*) FROM "FamilyMember" x
              WHERE x."familyId" = f.id AND x.state <> 'ended'
            )
            ELSE false
          END
        UNION ALL
        SELECT 'withdrew, but is still there', name FROM f
        JOIN "ConsentRecord" c ON c."withdrawnAt" IS NOT NULL
        WHERE EXISTS (SELECT 1 FROM m WHERE "familyId" = f.id AND "userId" = c."userId")
          OR EXISTS (SELECT 1 FROM waiting WHERE "familyId" = f.id AND "userId" = c."userId")
        UNION ALL
        SELECT 'an answer about someone without a family in common', r.id
        FROM "FamilyRelationship" r JOIN person ON person.id = r."userId"
        WHERE NOT EXISTS (
          SELECT 1 FROM together WHERE one = r."userId" AND other = r."relatedUserId"
        )
        UNION ALL
        SELECT 'a grant for someone without a family in common', g.id
        FROM "ConsentGrant" g JOIN person ON person.id = g."grantorUserId"
        WHERE g.state = 'active' AND NOT EXISTS (
          SELECT 1 FROM together WHERE one = g."grantorUserId" AND other = g."recipientUserId"
        )
        UNION ALL
        SELECT 'a grant without an entry for each of the two', g.id
        FROM "ConsentGrant" g JOIN person ON person.id = g."grantorUserId"
        WHERE (SELECT count(*) FROM "AuditEntry" e WHERE e."subjectId" = g.id) <>
            CASE WHEN g.state = 'revoked' THEN 2 ELSE 0 END`;
      expect(wrong).toEqual([]);
    },
    TIMEOUT,
  );
});
