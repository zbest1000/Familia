// The period calendar over HTTP: only the person's own, only while it is on, and nothing lost
// when it is open in two places.

import { randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { UserDbService } from "../src/common/user-db.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

const CYCLE = "/cycle";
const SETTINGS = "/cycle/settings";
const DAYS = "/cycle/days";
const DAY = {
  date: "2026-12-03",
  ifUpdatedAt: null as string | null,
  bleeding: "medium",
  body: ["cramps", "tired"],
  mood: ["sad"],
  pain: 4,
};
const NOTHING = { bleeding: null, body: [], mood: [], pain: null };

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
let people = 0;
const send = sender(() => app);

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

async function newPerson(): Promise<TestUser> {
  people += 1;
  return createUser(db, `person-${people}@example.com`);
}

const turnOn = (user: TestUser) => send(user, "patch", SETTINGS, { on: true }).expect(200);
const save = (day: object = {}, user = me) => send(user, "post", DAYS, { ...DAY, ...day });
const calendar = async (user = me) => (await send(user, "get", CYCLE).expect(200)).body;

beforeEach(async () => {
  me = await newPerson();
});

describe("turning it on", () => {
  it("is off and empty until the person turns it on, whatever they said about themselves", async () => {
    for (const sexAtBirth of ["female", "male"]) {
      await owner.user.update({ where: { id: me.userId }, data: { sexAtBirth } });
      const off = { on: false, showOnHome: false };
      expect((await send(me, "get", SETTINGS).expect(200)).body).toEqual(off);
      expect(await calendar()).toEqual({ ...off, days: [], hasDays: false });
    }
    // Any person can.
    await turnOn(me);
    expect((await calendar()).on).toBe(true);
  });

  it("saves nothing while it is off", async () => {
    const refused = await save().expect(409);
    expect(refused.body).toEqual({ error: "cycle_off" });
    expect(await owner.cycleDay.count({ where: { userId: me.userId } })).toBe(0);
  });

  it("keeps the days when it is turned off, shows none, and shows them again", async () => {
    await turnOn(me);
    await save().expect(200);
    await send(me, "patch", SETTINGS, { on: false }).expect(200);
    expect(await calendar()).toEqual({ on: false, showOnHome: false, days: [], hasDays: true });
    await turnOn(me);
    expect((await calendar()).days).toHaveLength(1);
  });

  it("is on Home only when asked, and never while it is off", async () => {
    const refused = await send(me, "patch", SETTINGS, { showOnHome: true }).expect(409);
    expect(refused.body).toEqual({ error: "cycle_off" });
    expect((await turnOn(me)).body).toEqual({ on: true, showOnHome: false });
    const shown = await send(me, "patch", SETTINGS, { showOnHome: true }).expect(200);
    expect(shown.body).toEqual({ on: true, showOnHome: true });
    // Turned off, it leaves Home, and does not come back there by itself.
    await send(me, "patch", SETTINGS, { on: false }).expect(200);
    expect((await turnOn(me)).body).toEqual({ on: true, showOnHome: false });
  });

  it("refuses settings that it does not know", async () => {
    await send(me, "patch", SETTINGS, { on: "yes" }).expect(400);
    await send(me, "patch", SETTINGS, { on: true, userId: randomUUID() }).expect(400);
  });
});

describe("a day", () => {
  beforeEach(() => turnOn(me));

  it("is saved, changed and deleted", async () => {
    const { body: saved } = await save().expect(200);
    const { ifUpdatedAt: _, ...said } = DAY;
    expect(saved).toEqual({ ...said, id: expect.any(String), updatedAt: expect.any(String) });
    expect((await calendar()).days).toEqual([saved]);

    const change = { ...NOTHING, bleeding: "light", ifUpdatedAt: saved.updatedAt };
    const { body: changed } = await save(change).expect(200);
    // All of it is replaced: what was taken away is gone.
    expect(changed).toMatchObject({ ...NOTHING, id: saved.id, bleeding: "light" });
    expect(changed.updatedAt > saved.updatedAt).toBe(true);

    await send(me, "delete", `${DAYS}/${saved.id}`).expect(400); // not said that it is for good
    await send(me, "delete", `${DAYS}/${saved.id}${FOR_GOOD}`).expect(200);
    await send(me, "delete", `${DAYS}/${saved.id}${FOR_GOOD}`).expect(404);
    expect(await calendar()).toMatchObject({ days: [], hasDays: false });
  });

  it("comes in the order of the dates, with its answers in one order", async () => {
    await save({ date: "2026-12-05", body: ["tired", "cramps", "tired"] }).expect(200);
    await save({ date: "2026-11-30" }).expect(200);
    const { days } = await calendar();
    expect(days.map((day: { date: string }) => day.date)).toEqual(["2026-11-30", "2026-12-05"]);
    expect(days[1].body).toEqual(["cramps", "tired"]);
  });

  it("is saved once when it is sent again, also at the same moment", async () => {
    const answers = await Promise.all([save(), save(), save()]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
    const audit = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
    // Turned on, and saved once.
    expect(audit.map(({ eventType }) => eventType)).toEqual(["record.updated", "record.updated"]);
  });

  it("is not overwritten by someone who has not seen what is there", async () => {
    const { body: first } = await save().expect(200);
    const blind = await save({ pain: 9 }).expect(409);
    expect(blind.body).toEqual({ error: "changed_since", current: first });

    const { body: second } = await save({ pain: 5, ifUpdatedAt: first.updatedAt }).expect(200);
    const late = await save({ pain: 9, ifUpdatedAt: first.updatedAt }).expect(409);
    expect(late.body).toEqual({ error: "changed_since", current: second });
    expect((await calendar()).days).toEqual([second]);
  });

  it("does not come back when it was deleted in another tab", async () => {
    const { body: saved } = await save().expect(200);
    await send(me, "delete", `${DAYS}/${saved.id}${FOR_GOOD}`).expect(200);
    await save({ pain: 5, ifUpdatedAt: saved.updatedAt }).expect(404);
    expect((await calendar()).days).toEqual([]);
  });

  it.each([
    ["nothing in it", NOTHING],
    ["a day that never was", { date: "2026-02-30" }],
    ["a day to come", { date: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) }],
    ["a day too long ago", { date: "1899-12-31" }],
    ["a time", { date: "2026-12-03T10:00:00.000Z" }],
    ["too much pain", { pain: 11 }],
    ["an answer that is not one of them", { bleeding: "a lot" }],
    ["text", { notes: "text" }],
    ["no word on what was seen", { ifUpdatedAt: undefined }],
  ])("is refused with %s", async (_, wrong) => {
    await save(wrong).expect(400);
    expect((await calendar()).days).toEqual([]);
  });

  it("can be today where the day has begun already", async () => {
    const ahead = new Date(Date.now() + 13.9 * 3_600_000).toISOString().slice(0, 10);
    await save({ date: ahead }).expect(200);
  });
});

it("deletes every day at once, also while it is off", async () => {
  await turnOn(me);
  await save().expect(200);
  await save({ date: "2026-12-04" }).expect(200);
  await send(me, "patch", SETTINGS, { on: false }).expect(200);
  await send(me, "delete", DAYS).expect(400);
  expect((await calendar()).hasDays).toBe(true);
  await send(me, "delete", DAYS + FOR_GOOD).expect(200);
  expect((await calendar()).hasDays).toBe(false);
});

it("gives nothing to another signed-in person, or to one who is not signed in", async () => {
  await turnOn(me);
  await send(me, "patch", SETTINGS, { showOnHome: true }).expect(200);
  const { body: mine } = await save().expect(200);

  const other = await newPerson();
  await turnOn(other);
  // They are family, and share all that can be shared.
  const terms = { preset: "caregiver", consentTermsVersion: "test", state: "active" };
  await owner.familyRelationship.create({
    data: { userId: me.userId, relatedUserId: other.userId, type: "spouse" },
  });
  await owner.consentGrant.create({
    data: { ...terms, grantorUserId: me.userId, recipientUserId: other.userId },
  });

  expect(await calendar(other)).toEqual({ on: true, showOnHome: false, days: [], hasDays: false });
  await send(other, "delete", `${DAYS}/${mine.id}${FOR_GOOD}`).expect(404);
  await send(other, "delete", DAYS + FOR_GOOD).expect(200);
  // The same day of theirs is another one.
  await save({ pain: 1 }, other).expect(200);
  expect((await calendar()).days).toEqual([mine]);

  for (const path of [CYCLE, SETTINGS]) await send({ ...me, bearer: "" }, "get", path).expect(401);
});

it("stays with its person and its date in the database", async () => {
  await turnOn(me);
  await save().expect(200);
  const other = await newPerson();
  const as = (sql: string, ...values: unknown[]) =>
    app.get(UserDbService).run(me.userId, (tx) => tx.$executeRawUnsafe(sql, ...values));
  await expect(as(`UPDATE "CycleDay" SET "userId" = $1`, other.userId)).rejects.toThrow(/denied/);
  await expect(as(`UPDATE "CycleDay" SET "date" = now()`)).rejects.toThrow(/denied/);
  await expect(as(`UPDATE "CycleDay" SET "pain" = 11`)).rejects.toThrow(/CycleDay_pain_check/);
  await expect(as(`UPDATE "CycleDay" SET "mood" = '{normal}'`)).rejects.toThrow(/mood_check/);
  await expect(as(`UPDATE "CycleSettings" SET "on" = false, "showOnHome" = true`)).rejects.toThrow(
    /showOnHome_check/,
  );
});

it("is not in the doctor packet", async () => {
  await turnOn(me);
  await save().expect(200);
  const choices = await send(me, "get", "/exports/doctor-packet/sensitive").expect(200);
  expect(choices.text).not.toMatch(/cycle|bleeding|period/i);
});
