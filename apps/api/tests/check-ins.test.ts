// Seeing, correcting and deleting check-ins, over HTTP.

import { randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
let other: TestUser;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});
beforeEach(async () => {
  count += 1;
  me = await createUser(db, `me-${count}@example.com`);
  other = await createUser(db, `other-${count}@example.com`);
});
afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

function as(user: TestUser, method: "get" | "post" | "patch" | "delete", path = "") {
  const http = request(app.getHttpServer());
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  const sent = http[method](`/health/check-ins${path}`);
  return sent.set("Authorization", `Bearer ${user.bearer}`);
}
const add = async (body: object, user = me) => (await as(user, "post").send(body).expect(201)).body;
const entriesOf = (user: TestUser) =>
  owner.auditEntry.findMany({
    where: { targetUserId: user.userId },
    select: { eventType: true, subjectId: true, fromState: true, toState: true, metadata: true },
    orderBy: { createdAt: "asc" },
  });

describe("correcting a check-in", () => {
  it("changes what was sent, keeps the rest and when it was, and names only the fields", async () => {
    const before = await add({ pain: 7, mental: 4, symptoms: ["headache"], freeText: "Zebra" });
    const { body } = await as(me, "patch", `/${before.id}`)
      .send({ pain: 0, mental: null, symptoms: [], ifUpdatedAt: before.updatedAt })
      .expect(200);
    const { updatedAt } = body;
    expect(body).toEqual({ ...before, pain: 0, mental: null, symptoms: [], updatedAt });
    expect(Date.parse(updatedAt)).toBeGreaterThan(Date.parse(before.updatedAt));
    expect((await as(me, "get", `/${before.id}`).expect(200)).body).toEqual(body);

    const entries = await entriesOf(me);
    expect(entries.filter((e) => e.eventType === "record.updated")).toEqual([
      {
        ...{ eventType: "record.updated", subjectId: before.id },
        ...{ fromState: "saved", toState: "saved" },
        metadata: { kind: "check_in", changedKeys: ["mental", "pain", "symptoms"] },
      },
    ]);
    expect(JSON.stringify(entries)).not.toMatch(/Zebra|headache/);
  });

  it("changes nothing when nothing is new", async () => {
    const before = await add({ pain: 7 });
    for (const same of [{}, { pain: 7 }]) {
      expect((await as(me, "patch", `/${before.id}`).send(same).expect(200)).body).toEqual(before);
    }
    const events = (await entriesOf(me)).map((e) => e.eventType);
    expect(events).toEqual(["record.created"]);
  });

  it("is refused when it was changed since, and shows what is saved", async () => {
    const before = await add({ pain: 7 });
    const change = (pain: number) =>
      as(me, "patch", `/${before.id}`).send({ pain, ifUpdatedAt: before.updatedAt });
    const first = await change(5).expect(200);
    const second = await change(3).expect(409);
    expect(second.body).toMatchObject({ error: "changed_since", current: first.body });
    expect((await as(me, "get", `/${before.id}`).expect(200)).body.pain).toBe(5);
  });

  it("is refused if it leaves nothing, and for an answer that can't be", async () => {
    const { id } = await add({ pain: 7 });
    for (const wrong of [
      { pain: null },
      { pain: null, freeText: " " },
      { pain: 11 },
      { pain: -1 },
      { mental: 0 },
      { pain: 1.5 },
      { symptoms: [" "] },
      { symptoms: null },
      { freeText: "x".repeat(2001) },
      { pain: 1, ifUpdatedAt: "yesterday" },
    ]) {
      await as(me, "patch", `/${id}`).send(wrong).expect(400);
    }
    expect((await as(me, "get", `/${id}`).expect(200)).body.pain).toBe(7);
    // A note is enough.
    await as(me, "patch", `/${id}`).send({ pain: null, freeText: "Better" }).expect(200);
  });

  it("is not undone by a try to save it that arrives late, but by a later one", async () => {
    const draft = { draftId: randomUUID(), freeText: "First" };
    const { id } = await add({ ...draft, draftTry: 1 });
    await as(me, "patch", `/${id}`).send({ freeText: "Corrected" }).expect(200);
    const saved = async () => (await as(me, "get", `/${id}`).expect(200)).body.freeText;
    await add({ ...draft, draftTry: 1 });
    expect(await saved()).toBe("Corrected");
    await add({ ...draft, freeText: "Written again", draftTry: 2 });
    expect(await saved()).toBe("Written again");
  });
});

it("a look at one is in the log", async () => {
  const { id } = await add({ pain: 7 });
  await as(me, "get", `/${id}`).expect(200);
  const last = (await entriesOf(me)).at(-1);
  expect(last).toMatchObject({ eventType: "record.read", metadata: { kind: "check_in" } });
});

describe("deleting a check-in", () => {
  it("is for good, needs to be said, and leaves only that it was deleted", async () => {
    const { id } = await add({ pain: 7, freeText: "Zebra" });
    await as(me, "delete", `/${id}`).expect(400);
    await as(me, "delete", `/${id}?permanent=true`).expect(200);
    expect(await owner.checkIn.count({ where: { id } })).toBe(0);
    for (const method of ["get", "patch"] as const) {
      await as(me, method, `/${id}`).send({}).expect(404);
    }
    await as(me, "delete", `/${id}?permanent=true`).expect(404);
    const last = (await entriesOf(me)).at(-1);
    expect(last).toEqual({
      ...{ eventType: "record.deleted", subjectId: id },
      ...{ fromState: "saved", toState: "removed", metadata: { kind: "check_in" } },
    });
  });
});

it("someone else gets nothing, as for one that never was, and nothing is noted", async () => {
  const mine = await add({ pain: 7, freeText: "Zebra" });
  const noted = async () => [(await entriesOf(me)).length, (await entriesOf(other)).length];
  const before = await noted();
  const never = randomUUID();
  for (const [method, query, body] of [
    ["get", "", undefined],
    ["patch", "", { pain: 1 }],
    ["delete", "?permanent=true", undefined],
  ] as const) {
    const answer = (id: string) => as(other, method, `/${id}${query}`).send(body).expect(404);
    const theirs = await answer(mine.id);
    expect(theirs.body).toEqual((await answer(never)).body);
    expect(theirs.text).not.toContain("Zebra");
  }
  expect(await noted()).toEqual(before);
  for (const query of ["", "?from=2020-01-01T00:00:00.000Z", "?limit=200"]) {
    expect((await as(other, "get", query).expect(200)).body).toEqual([]);
  }
  expect((await as(other, "get", "/latest").expect(200)).body).toEqual({});
  expect((await as(me, "get", `/${mine.id}`).expect(200)).body).toEqual(mine);
});

describe("listing a period", () => {
  it("has the check-ins from the first moment to the last, the newest first", async () => {
    const at = (day: number) => new Date(Date.UTC(2026, 11, day, 8));
    const profile = await owner.profile.findFirstOrThrow({ where: { ownerUserId: me.userId } });
    await owner.checkIn.createMany({
      data: [1, 2, 3, 4].map((day) => ({
        ...{ userId: me.userId, profileId: profile.id, scoredAt: at(day), pain: day },
      })),
    });
    const pains = async (query: Record<string, string | number>) =>
      (await as(me, "get").query(query).expect(200)).body.map((c: { pain: number }) => c.pain);
    const [from, until] = [at(2).toISOString(), at(3).toISOString()];
    expect(await pains({})).toEqual([4, 3, 2, 1]);
    expect(await pains({ from })).toEqual([4, 3, 2]);
    expect(await pains({ until })).toEqual([3, 2, 1]);
    expect(await pains({ from, until })).toEqual([3, 2]);
    expect(await pains({ from, until, limit: 1 })).toEqual([3]);
    // The same moment, on a clock elsewhere.
    expect(await pains({ from: "2026-12-04T10:00:00.000+02:00" })).toEqual([4]);
  });

  it("refuses what is not a moment", async () => {
    for (const from of ["", "yesterday", "2026-12-01", "2026-13-01T00:00:00.000Z"]) {
      await as(me, "get").query({ from }).expect(400);
    }
  });
});
