// A pregnancy that a person tracks and its daily check-ins: only they get it, one is tracked at
// a time, a lost answer never makes a second copy, and deleting leaves nothing of it.

import { randomUUID } from "node:crypto";

import { addDays } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
const send = sender(() => app);

const today = new Date().toISOString().slice(0, 10);
const NOTE = "Synthetic note nobody else may see";
const DATES = { basis: "last_period", date: addDays(today, -150) };
const CHECK_IN = {
  ...{ day: today, feeling: "okay", pains: ["back", "head"], pain: 3, movement: "usual" },
  ...{ note: NOTE, tellDoctor: false, ifUpdatedAt: null },
};

const newUser = () => createUser(db, `${randomUUID()}@example.com`);
const start = async (user: TestUser, dates: object = DATES) =>
  (await send(user, "post", "/weeks", dates).expect(201)).body as { id: string; updatedAt: string };
const checkIn = (id: string, body: object) =>
  send(me, "post", `/weeks/${id}/check-ins`, { ...CHECK_IN, ...body });

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

beforeEach(async () => {
  me = await newUser();
});

describe("starting", () => {
  it("works out the due date, and is not on Home unless it is turned on", async () => {
    const { id } = await start(me);
    const { body } = await send(me, "get", "/weeks").expect(200);
    expect(body).toEqual([
      {
        ...{ id, basis: "last_period", basisDate: DATES.date, dueDate: addDays(today, 130) },
        ...{ showOnHome: false, endedAt: null, endReason: null, updatedAt: expect.any(String) },
      },
    ]);
    expect((await send(me, "get", "/weeks/home").expect(200)).body).toEqual({ shown: null });
    await send(me, "patch", `/weeks/${id}`, { showOnHome: true }).expect(200);
    expect((await send(me, "get", "/weeks/home").expect(200)).body).toEqual({
      shown: { dueDate: addDays(today, 130) },
    });
  });

  it("takes the same start twice as one, also at the same moment, and refuses another", async () => {
    const [one, two] = await Promise.all([start(me), start(me)]);
    expect(two.id).toBe(one.id);
    expect((await start(me)).id).toBe(one.id);
    const other = { basis: "due_date", date: addDays(today, 100) };
    expect((await send(me, "post", "/weeks", other).expect(409)).body).toEqual({
      error: "already_tracking",
    });
    expect(await owner.pregnancy.count({ where: { userId: me.userId } })).toBe(1);
  });

  it.each([
    [{ basis: "last_period", date: addDays(today, 3) }, "period_in_future"],
    [{ basis: "last_period", date: addDays(today, -400) }, "too_long_ago"],
    [{ basis: "due_date", date: addDays(today, 300) }, "too_far"],
    [{ basis: "due_date", date: addDays(today, -60) }, "too_long_ago"],
    [{ basis: "last_period", date: "9999-12-31" }, "period_in_future"],
    [{ basis: "due_date", date: "0000-01-01" }, "too_long_ago"],
  ])("refuses a date that can't be: %o", async (dates, problem) => {
    const { body } = await send(me, "post", "/weeks", dates).expect(400);
    expect(body).toEqual({ error: "impossible_date", problem });
    const { id } = await start(me);
    await send(me, "patch", `/weeks/${id}`, { dates }).expect(400);
  });

  it("refuses what is no day, or of no known kind", async () => {
    await send(me, "post", "/weeks", { basis: "due_date", date: "2027-02-30" }).expect(400);
    await send(me, "post", "/weeks", { basis: "guess", date: today }).expect(400);
  });

  it("can change the date later", async () => {
    const { id } = await start(me);
    const dates = { basis: "due_date", date: addDays(today, 120) };
    const { body } = await send(me, "patch", `/weeks/${id}`, { dates }).expect(200);
    expect(body).toMatchObject({ basis: "due_date", dueDate: dates.date });
  });
});

describe("a check-in", () => {
  it("is one for each day, and is replaced only by who has seen it", async () => {
    const { id } = await start(me);
    const { body: first } = await checkIn(id, {}).expect(201);
    expect(first).toMatchObject({ day: today, pains: ["head", "back"], pain: 3, note: NOTE });
    // The answer was lost, and the form sends the same again.
    expect((await checkIn(id, {}).expect(201)).body).toEqual(first);
    // Another tab knows of none, or of an older one.
    for (const ifUpdatedAt of [null, "2020-01-01T00:00:00.000Z"]) {
      const { body } = await checkIn(id, { pain: 5, ifUpdatedAt }).expect(409);
      expect(body).toEqual({ error: "changed_since", current: first });
    }
    const changed = { pain: 5, ifUpdatedAt: first.updatedAt };
    const { body: second } = await checkIn(id, changed).expect(201);
    expect(second).toMatchObject({ id: first.id, pain: 5 });
    await checkIn(id, { day: addDays(today, -1) }).expect(201);
    const { body: all } = await send(me, "get", `/weeks/${id}/check-ins`).expect(200);
    expect(all.map(({ day }: { day: string }) => day)).toEqual([today, addDays(today, -1)]);
  });

  it("two at the same moment are one", async () => {
    const { id } = await start(me);
    const both = await Promise.all([checkIn(id, {}), checkIn(id, {})]);
    expect(both.map(({ status }) => status)).toEqual([201, 201]);
    expect(await owner.pregnancyCheckIn.count({ where: { pregnancyId: id } })).toBe(1);
  });

  it("needs an answer, and none that can't be", async () => {
    const { id } = await start(me);
    const nothing = { feeling: null, pains: [], pain: null, movement: null, note: "  " };
    await checkIn(id, nothing).expect(400);
    // 0 is an answer.
    await checkIn(id, { ...nothing, pain: 0 }).expect(201);
    for (const wrong of [
      ...[{ pain: 11 }, { pain: -1 }, { pain: 2.5 }, { feeling: "healthy" }, { pains: ["x"] }],
      ...[{ movement: "x" }, { note: "x".repeat(2001) }, { day: addDays(today, 3) }],
    ]) {
      await checkIn(id, wrong).expect(400);
    }
  });

  it("is not for a day long before the pregnancy, with room for a corrected date", async () => {
    const { id } = await start(me);
    for (const day of ["1950-01-01", addDays(DATES.date, -281)]) {
      const { body } = await checkIn(id, { day }).expect(400);
      expect(body).toEqual({ error: "impossible_date" });
    }
    await checkIn(id, { day: addDays(DATES.date, -280) }).expect(201);
    expect(await owner.pregnancyCheckIn.count({ where: { pregnancyId: id } })).toBe(1);
  });

  it("can be marked for the doctor and deleted, one by one", async () => {
    const { id } = await start(me);
    const { body: one } = await checkIn(id, {});
    await checkIn(id, { day: addDays(today, -1) }).expect(201);
    const path = `/weeks/${id}/check-ins/${one.id}`;
    const { body } = await send(me, "patch", path, { tellDoctor: true }).expect(200);
    expect(body).toMatchObject({ id: one.id, tellDoctor: true, note: NOTE });
    await send(me, "delete", path).expect(400);
    await send(me, "delete", path + FOR_GOOD).expect(200);
    const { body: left } = await send(me, "get", `/weeks/${id}/check-ins`).expect(200);
    expect(left).toMatchObject([{ day: addDays(today, -1), tellDoctor: false }]);
  });
});

describe("ending", () => {
  it.each(["birth", "loss", "stopped", null])("with the reason %s", async (reason) => {
    const { id } = await start(me);
    await send(me, "patch", `/weeks/${id}`, { showOnHome: true }).expect(200);
    const { body } = await send(me, "patch", `/weeks/${id}`, { end: { reason } }).expect(200);
    expect(body).toMatchObject({ endReason: reason, showOnHome: false });
    expect(body.endedAt).toEqual(expect.any(String));
    // Neither on Home, nor can it be put back there, nor can anything be added.
    await send(me, "patch", `/weeks/${id}`, { showOnHome: true }).expect(200);
    expect((await send(me, "get", "/weeks/home").expect(200)).body).toEqual({ shown: null });
    expect((await checkIn(id, {}).expect(409)).body).toEqual({ error: "tracking_ended" });
  });

  it("can be taken back, unless another one began", async () => {
    const { id } = await start(me);
    await send(me, "patch", `/weeks/${id}`, { end: { reason: "stopped" } }).expect(200);
    const { body } = await send(me, "patch", `/weeks/${id}`, { end: null }).expect(200);
    expect(body).toMatchObject({ endedAt: null, endReason: null });
    await send(me, "patch", `/weeks/${id}`, { end: { reason: null } }).expect(200);
    const next = await start(me);
    await send(me, "patch", `/weeks/${id}`, { end: null }).expect(409);
    const { body: all } = await send(me, "get", "/weeks").expect(200);
    expect(all.map((one: { id: string }) => one.id)).toEqual([next.id, id]);
  });
});

it("deleting takes everything, and the log never said what it was", async () => {
  const { id } = await start(me);
  await checkIn(id, {}).expect(201);
  await send(me, "delete", `/weeks/${id}`).expect(400);
  await send(me, "delete", `/weeks/${id}${FOR_GOOD}`).expect(200);
  expect((await send(me, "get", "/weeks").expect(200)).body).toEqual([]);
  expect(await owner.pregnancy.count({ where: { userId: me.userId } })).toBe(0);
  expect(await owner.pregnancyCheckIn.count({ where: { userId: me.userId } })).toBe(0);
  const log = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
  expect(log.length).toBeGreaterThan(3);
  expect(JSON.stringify(log)).not.toMatch(/pregnan|weeks|birth|period|movement|synthetic/i);
});

it("another signed-in person gets nothing, and can change nothing", async () => {
  const { id } = await start(me);
  await send(me, "patch", `/weeks/${id}`, { showOnHome: true }).expect(200);
  const { body: mine } = await checkIn(id, {}).expect(201);
  const other = await newUser();
  const theirs = await start(other);

  expect((await send(other, "get", "/weeks").expect(200)).body).toHaveLength(1);
  expect((await send(other, "get", "/weeks/home").expect(200)).body).toEqual({ shown: null });
  const path = `/weeks/${id}/check-ins`;
  await send(other, "get", path).expect(404);
  await send(other, "post", path, { ...CHECK_IN, pain: 9 }).expect(404);
  await send(other, "patch", `/weeks/${id}`, { end: { reason: "loss" } }).expect(404);
  await send(other, "delete", `/weeks/${id}${FOR_GOOD}`).expect(404);
  // Also not by way of their own.
  for (const pregnancyId of [id, theirs.id]) {
    const one = `/weeks/${pregnancyId}/check-ins/${mine.id}`;
    await send(other, "patch", one, { tellDoctor: true }).expect(404);
    await send(other, "delete", one + FOR_GOOD).expect(404);
  }
  expect((await send(me, "get", path).expect(200)).body).toEqual([mine]);

  // The database itself refuses a check-in of one person in the pregnancy of another.
  await expect(
    owner.pregnancyCheckIn.create({
      data: { pregnancyId: id, userId: other.userId, day: new Date(addDays(today, -1)) },
    }),
  ).rejects.toMatchObject({ code: "P2003" });
});
