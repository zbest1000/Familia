// The people and places that care for a person, over HTTP.

import { randomUUID } from "node:crypto";

import { activityOf, MOST_CARE_TEAM } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { ActivitySource, CareTeamMember } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const PATH = "/health/care-team";
const CHEN = {
  name: "Dr. Mia Chen",
  role: "Family doctor",
  practice: "Main Street Clinic",
  phone: "(555) 010-0199 ext. 12",
  address: "1 Main Street",
  portalUrl: "https://portal.example.org/",
  notes: "Ask for Zebra",
};

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let a: TestUser;
let b: TestUser;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
});

beforeEach(async () => {
  await owner.careTeamMember.deleteMany();
  await owner.auditEntry.deleteMany();
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const add = async (user: TestUser, body: object = {}) =>
  (await send(user, "post", PATH, { ...CHEN, ...body }).expect(201)).body as CareTeamMember;
const list = async (user: TestUser) =>
  (await send(user, "get", PATH).expect(200)).body as CareTeamMember[];
const primaries = async (user: TestUser) =>
  (await list(user)).filter(({ isPrimary }) => isPrimary).map(({ name }) => name);

describe("adding", () => {
  it("keeps what was typed", async () => {
    const saved = await add(a, { isPrimary: true });
    expect(saved).toEqual({
      ...CHEN,
      id: expect.any(String),
      profileId: a.profileId,
      isPrimary: true,
      source: "manual",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect((await send(a, "get", `${PATH}/${saved.id}`).expect(200)).body).toEqual(saved);
    expect(await list(a)).toEqual([saved]);
  });

  it("needs only a name, and takes empty texts for nothing said", async () => {
    const { body } = await send(a, "post", PATH, { name: " Corner Pharmacy ", role: " " });
    const nothing = { role: null, practice: null, phone: null, address: null, notes: null };
    const expected = { ...nothing, name: "Corner Pharmacy", portalUrl: null, isPrimary: false };
    expect(body).toMatchObject(expected);
  });

  it("completes the address of a website", async () => {
    expect((await add(a, { portalUrl: "portal.example.org" })).portalUrl).toBe(CHEN.portalUrl);
  });

  it.each([
    { name: "" },
    { name: " \u200b " },
    { name: undefined },
    { name: "x".repeat(121) },
    { role: "x".repeat(101) },
    { practice: "x".repeat(201) },
    { phone: "5".repeat(61) },
    { address: "x".repeat(201) },
    { notes: "x".repeat(2001) },
    { portalUrl: "javascript:alert(1)" },
    { portalUrl: "https://bank.example@evil.example" },
    { portalUrl: `https://example.org/${"x".repeat(500)}` },
    // Short as it was typed, and three times as long in an address.
    { portalUrl: `https://example.org/${"\u00e9".repeat(200)}` },
    { isPrimary: "yes" },
    { draftId: "1" },
  ])("refuses %j", async (wrong) => {
    await send(a, "post", PATH, { ...CHEN, ...wrong }).expect(400);
    expect(await owner.careTeamMember.count()).toBe(0);
  });

  it("the database refuses a link that is no website, too", async () => {
    const { userId, profileId } = a;
    const row = { userId, profileId, name: "x", source: "manual", portalUrl: "javascript:1" };
    await expect(owner.careTeamMember.create({ data: row })).rejects.toThrow(/portalUrl_check/);
  });

  it("saves the same draft once", async () => {
    const draftId = randomUUID();
    const first = await add(a, { draftId, isPrimary: true });
    expect(await add(a, { draftId, isPrimary: true })).toEqual(first);
    const { body } = await send(a, "post", PATH, { ...CHEN, name: "Other", draftId }).expect(409);
    expect(body).toMatchObject({ error: "already_saved", id: first.id });
    // Someone else's draft of the same ID is another one.
    await add(b, { draftId });
    expect(await list(a)).toEqual([first]);
  });

  it("stops at a number that nobody types, but still knows a repeat", async () => {
    const draftId = randomUUID();
    const first = await add(a, { draftId });
    const { userId, profileId } = a;
    const row = { userId, profileId, name: "x", source: "manual" };
    await owner.careTeamMember.createMany({ data: Array(MOST_CARE_TEAM - 1).fill(row) });
    const { body } = await send(a, "post", PATH, CHEN).expect(409);
    expect(body).toMatchObject({ error: "too_many_entries" });
    expect(await add(a, { draftId })).toEqual(first);
    await add(b);
  });
});

describe("the primary one", () => {
  it("is only one, and comes first", async () => {
    await add(a, { name: "Ana", isPrimary: true });
    const ben = await add(a, { name: "Ben" });
    await add(b, { name: "Of another person", isPrimary: true });
    await add(a, { name: "Zed", isPrimary: true });
    expect((await list(a)).map(({ name }) => name)).toEqual(["Zed", "Ana", "Ben"]);
    expect(await primaries(a)).toEqual(["Zed"]);
    await send(a, "patch", `${PATH}/${ben.id}`, { isPrimary: true }).expect(200);
    expect(await primaries(a)).toEqual(["Ben"]);
    await send(a, "patch", `${PATH}/${ben.id}`, { isPrimary: false }).expect(200);
    expect(await primaries(a)).toEqual([]);
    expect(await primaries(b)).toEqual(["Of another person"]);
  });

  it("stays what it is when an old draft of another one arrives again", async () => {
    const draftId = randomUUID();
    await add(a, { name: "Ana", isPrimary: true, draftId });
    await add(a, { name: "Ben", isPrimary: true });
    const again = { ...CHEN, name: "Ana", isPrimary: true, draftId };
    await send(a, "post", PATH, again).expect(409);
    expect(await primaries(a)).toEqual(["Ben"]);
  });

  it("is one also if several are chosen at once", async () => {
    const names = ["Ana", "Ben", "Cem", "Dora", "Eli"];
    await Promise.all(names.map((name) => add(a, { name, isPrimary: true })));
    const all = await list(a);
    expect(all).toHaveLength(5);
    await Promise.all(
      all.map(({ id }) => send(a, "patch", `${PATH}/${id}`, { isPrimary: true }).expect(200)),
    );
    expect(await primaries(a)).toHaveLength(1);
  });
});

describe("changing and removing", () => {
  it("changes what was sent, and empties what is null", async () => {
    const saved = await add(a, { isPrimary: true });
    const change = { phone: "112", notes: null, ifUpdatedAt: saved.updatedAt };
    const { body } = await send(a, "patch", `${PATH}/${saved.id}`, change).expect(200);
    const expected = { ...saved, phone: "112", notes: null, updatedAt: expect.any(String) };
    expect(body).toEqual(expected);
    expect(Date.parse(body.updatedAt)).toBeGreaterThan(Date.parse(saved.updatedAt));
    await send(a, "patch", `${PATH}/${saved.id}`, { name: " " }).expect(400);
    await send(a, "patch", `${PATH}/${saved.id}`, { portalUrl: "javascript:1" }).expect(400);
  });

  it("refuses a change of an older version, and says what is there", async () => {
    const saved = await add(a);
    const path = `${PATH}/${saved.id}`;
    await send(a, "patch", path, { phone: "112" }).expect(200);
    const late = { phone: "113", ifUpdatedAt: saved.updatedAt };
    const { body } = await send(a, "patch", path, late).expect(409);
    expect(body).toMatchObject({ error: "changed_since", current: { phone: "112" } });
  });

  it("removes for good, and only if it was asked for", async () => {
    const { id } = await add(a);
    await send(a, "delete", `${PATH}/${id}`).expect(400);
    expect(await list(a)).toHaveLength(1);
    await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(200);
    expect(await list(a)).toEqual([]);
    await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(404);
    await send(a, "patch", `${PATH}/${id}`, { phone: "1" }).expect(404);
  });

  it("leaves the names in visits and medications", async () => {
    const { id } = await add(a);
    const visit = { type: "specialist", status: "finished", providerName: CHEN.name };
    const { body } = await send(a, "post", "/health/visits", visit).expect(201);
    await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(200);
    const after = await send(a, "get", `/health/visits/${body.id}`).expect(200);
    expect(after.body.providerName).toBe(CHEN.name);
  });
});

it("another signed-in person gets nothing, and can change nothing", async () => {
  const saved = await add(a, { isPrimary: true });
  const path = `${PATH}/${saved.id}`;
  expect(await list(b)).toEqual([]);
  for (const [method, to, body] of [
    ["get", path, undefined],
    ["patch", path, { name: "Mine now", isPrimary: true }],
    ["delete", `${path}${FOR_GOOD}`, undefined],
  ] as const) {
    const res = await send(b, method, to, body).expect(404);
    expect(JSON.stringify(res.body)).not.toMatch(/Chen|Zebra|555/);
  }
  // Nor by asking for the list of someone else.
  expect((await send(b, "get", `${PATH}?userId=${a.userId}`).expect(200)).body).toEqual([]);
  expect(await list(a)).toEqual([saved]);
});

it("the activity log says what happened, without a name", async () => {
  const { id } = await add(a, { isPrimary: true });
  await add(a, { name: "Dr. Ben", isPrimary: true });
  await send(a, "get", `${PATH}/${id}`).expect(200);
  await send(a, "patch", `${PATH}/${id}`, { phone: "112" }).expect(200);
  await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(200);
  const entries = await owner.auditEntry.findMany({ orderBy: { createdAt: "asc" } });
  const said = entries.map((e) => activityOf(e as ActivitySource, { familyEnabled: false }));
  expect(said).toEqual([
    "careTeamAdded",
    "careTeamChanged", // the first one is not the primary one any more
    "careTeamAdded",
    "careTeamViewed",
    "careTeamChanged",
    "careTeamDeleted",
  ]);
  expect(JSON.stringify(entries)).not.toMatch(/Chen|Ben|Zebra|010-0199|portal|Main Street/);
});
