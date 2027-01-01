// Reminders and their emails, over HTTP. The rules alone are tested in @familia/domain.

import { randomUUID } from "node:crypto";

import { DUE_DAYS } from "@familia/checkups";
import { en, LEGAL } from "@familia/copy";
import { activityOf, addDays, doseTimeAt, MOST_REMINDERS } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { unmarkedDosesOn } from "../src/medication-day/doses-to-come";
import { REMINDER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { ReminderMailService } from "../src/reminders/reminder-mail.service";
import { RemindersService } from "../src/reminders/reminders.service";
import { ReminderClockService } from "../src/sweep/reminder-clock.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import { importRecord, KINDS, sender, type TestUser } from "./support/records";

import type { ActivitySource, Checkups, ReminderPlan, Reminders } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
// eslint-disable-next-line no-secrets/no-secrets -- a time zone
const NEW_YORK = "timeZone=America/New_York&days=2";
const ZEBRA = "Zebra ointment";
const HALF_HOURLY = {
  ...{ kind: "every", minutes: 30, from: "00:00", to: "23:59", weekdays: EVERY_DAY },
};
const WALK = {
  kind: "walk",
  text: null,
  schedule: { kind: "times", times: ["08:00"], weekdays: EVERY_DAY },
  isOn: true,
  byEmail: false,
};

const originalEnv = { ...process.env };
let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let mail: ReminderMailService;
let clock: ReminderClockService;
let queue: Queue;
let a: TestUser;
let b: TestUser;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env);
  // Of its own: other APIs on this Redis server must not take the jobs.
  process.env.REMINDER_QUEUE_NAME = `reminders-test-${randomUUID()}`;
  // With suggested checkups, which no doctor has reviewed yet.
  process.env.TESTERS_ONLY = "1";
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  mail = app.get(ReminderMailService, { strict: false });
  clock = app.get(ReminderClockService, { strict: false });
  queue = app.get<Queue>(REMINDER_QUEUE_TOKEN, { strict: false });
});

beforeEach(async () => {
  a = await createUser(db, `${randomUUID()}@example.com`);
  b = await createUser(db, `${randomUUID()}@example.com`);
  // Nobody from the test before.
  await owner.reminderSettings.updateMany({ data: { lookAt: null } });
  ses.requests.length = 0;
  ses.reply = "ok";
});

afterAll(async () => {
  await queue?.obliterate({ force: true });
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = { ...originalEnv };
});

const list = async (user = a) =>
  (await send(user, "get", "/reminders").expect(200)).body as Reminders;
const plan = async (query = "timeZone=UTC", user = a) =>
  (await send(user, "get", `/reminders/plan?${query}`).expect(200)).body as ReminderPlan;
const add = async (more: object = {}, user = a, timeZone = "UTC") => {
  const body = { draftId: randomUUID(), timeZone, reminder: { ...WALK, ...more } };
  const res = await send(user, "post", "/reminders", body).expect(201);
  return (res.body as Reminders).reminders.at(-1)!;
};
const automatic = (kind: string, more: object = {}) =>
  send(a, "patch", "/reminders/automatic", { kind, isOn: true, timeZone: "UTC", ...more });
const idOf = async (kind: string) =>
  (await owner.reminder.findFirstOrThrow({ where: { userId: a.userId, kind } })).id;

/** The clock in UTC some minutes ago. */
const clockAgo = (minutes: number) =>
  new Date(Date.now() - minutes * MINUTE).toISOString().slice(11, 16);
const at = (...times: string[]) => ({ kind: "times", times, weekdays: EVERY_DAY });

/** As if everything had been set up and looked at long ago, and it is time to look. */
async function letTimePass(user = a, lookedAgo = 2 * DAY): Promise<void> {
  const { userId } = user;
  const [longAgo, looked] = [new Date(Date.now() - 3 * DAY), new Date(Date.now() - lookedAgo)];
  await owner.reminder.updateMany({ where: { userId }, data: { updatedAt: longAgo } });
  await owner.reminderSettings.updateMany({
    where: { userId },
    data: { lookedUntil: looked, lookAt: looked },
  });
}
const settings = () => owner.reminderSettings.findUniqueOrThrow({ where: { userId: a.userId } });

describe("managing them", () => {
  it("starts with none, and with the time zone of the browser", async () => {
    const { body } = await send(a, "get", "/reminders?timeZone=Asia/Tokyo").expect(200);
    expect(body).toEqual({ timeZone: "Asia/Tokyo", reminders: [] });
    expect(await owner.reminderSettings.count({ where: { userId: a.userId } })).toBe(0);
  });

  it("keeps what was sent, with the next time, and with email off", async () => {
    const schedule = {
      ...{ kind: "every", minutes: 45, from: "09:00", to: "17:00", weekdays: EVERY_DAY },
    };
    const saved = await add({ kind: "own", text: ` ${ZEBRA} `, schedule }, a, "Asia/Tokyo");
    expect(saved).toEqual({
      ...{ id: expect.any(String), kind: "own", text: ZEBRA, schedule, isOn: true },
      byEmail: false,
      next: { at: expect.stringMatching(/Z$/), local: expect.stringMatching(/T\d\d:\d\d$/) },
    });
    expect(Date.parse(saved.next!.at)).toBeGreaterThan(Date.now());
    // Japan is nine hours ahead all year.
    expect(Date.parse(`${saved.next!.local}:00Z`) - Date.parse(saved.next!.at)).toBe(540 * MINUTE);
    expect(await list()).toEqual({ timeZone: "Asia/Tokyo", reminders: [saved] });
  });

  it("adds one once, however often it is sent", async () => {
    const body = { draftId: randomUUID(), reminder: WALK };
    const all = await Promise.all([1, 2, 3].map(() => send(a, "post", "/reminders", body)));
    expect(all.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect((await list()).reminders).toHaveLength(1);
    const other = { ...body, reminder: { ...WALK, kind: "water" } };
    const refused = await send(a, "post", "/reminders", other).expect(409);
    expect(refused.body.error).toBe("already_saved");
  });

  it("changes all of one, or its switches", async () => {
    const { id } = await add();
    const path = `/reminders/${id}`;
    const off = await send(a, "patch", path, { isOn: false }).expect(200);
    expect(off.body.reminders).toEqual([
      expect.objectContaining({ kind: "walk", isOn: false, next: null }),
    ]);
    const water = { ...WALK, kind: "water", byEmail: true };
    const changed = await send(a, "patch", path, water).expect(200);
    expect(changed.body.reminders).toEqual([expect.objectContaining(water)]);
    await send(a, "patch", path, {}).expect(400);
    await send(a, "patch", path, { kind: "walk" }).expect(400);
    await send(a, "delete", path).expect(200, { timeZone: "UTC", reminders: [] });
    await send(a, "patch", path, { isOn: false }).expect(404);
    await send(a, "delete", path).expect(404);
  });

  it.each([
    { text: "Not of a walk" },
    { kind: "own" },
    { kind: "dose" },
    { schedule: null },
    { schedule: at("25:00") },
    { byEmail: "yes" },
    { userId: "x" },
  ])("refuses %j", async (more) => {
    const body = { draftId: randomUUID(), reminder: { ...WALK, ...more } };
    await send(a, "post", "/reminders", body).expect(400);
    expect((await list()).reminders).toEqual([]);
  });

  it("holds no more than the most, not counting the automatic ones", async () => {
    await automatic("dose").expect(200);
    const data = Array.from({ length: MOST_REMINDERS - 1 }, () => ({
      ...{ userId: a.userId, kind: "walk", schedule: WALK.schedule, isOn: false },
    }));
    await owner.reminder.createMany({ data });
    await add();
    const body = { draftId: randomUUID(), reminder: WALK };
    expect((await send(a, "post", "/reminders", body).expect(409)).body.error).toBe("too_many");
  });

  it("has at most one of each automatic kind, of which only the switches change", async () => {
    const both = await Promise.all([automatic("visit"), automatic("visit", { byEmail: true })]);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    const { reminders } = await list();
    expect(reminders).toEqual([
      expect.objectContaining({ kind: "visit", schedule: null, isOn: true, byEmail: true }),
    ]);
    await send(a, "patch", `/reminders/${reminders[0]!.id}`, WALK).expect(404);
    await automatic("walk").expect(400);
  });

  it("changes the time zone, and turns all emails off at once", async () => {
    await add({ byEmail: true });
    await automatic("dose", { byEmail: true });
    // The one that came with the first reminder stays.
    expect((await plan("timeZone=Asia/Tokyo")).timeZone).toBe("Asia/Tokyo");
    expect((await list()).timeZone).toBe("UTC");
    const path = "/reminders/settings";
    const moved = await send(a, "patch", path, { timeZone: "Asia/Tokyo" }).expect(200);
    expect(moved.body.timeZone).toBe("Asia/Tokyo");
    expect(moved.body.reminders[0].next.at).toMatch(/T23:00:00.000Z$/);
    const { body } = await send(a, "patch", path, { emails: false }).expect(200);
    expect(body.reminders.map(({ byEmail }: { byEmail: boolean }) => byEmail)).toEqual([
      ...[false, false],
    ]);
    expect((await settings()).lookAt).toBeNull();
    for (const wrong of [{}, { emails: true }, { timeZone: "Mars/Base" }]) {
      await send(a, "patch", path, wrong).expect(400);
    }
  });

  it("is only the person's own", async () => {
    const { id } = await add({ kind: "own", text: ZEBRA });
    expect((await list(b)).reminders).toEqual([]);
    expect((await plan("timeZone=UTC", b)).planned).toEqual([]);
    await send(b, "patch", `/reminders/${id}`, { isOn: false }).expect(404);
    await send(b, "delete", `/reminders/${id}`).expect(404);
    await send(b, "patch", "/reminders/settings", { emails: false }).expect(200);
    expect((await list()).reminders).toEqual([expect.objectContaining({ id, isOn: true })]);
  });

  it("puts into the log that one changed, and not which", async () => {
    const { id } = await add({ kind: "own", text: ZEBRA });
    await send(a, "patch", `/reminders/${id}`, { isOn: false }).expect(200);
    // Nothing changed.
    await send(a, "patch", `/reminders/${id}`, { isOn: false }).expect(200);
    await send(a, "delete", `/reminders/${id}`).expect(200);
    // A phone asks for these each time it is opened.
    await plan();
    const entries = await owner.auditEntry.findMany({
      where: { actorUserId: a.userId },
      orderBy: { createdAt: "asc" },
    });
    const said = entries.map((e) => activityOf(e as ActivitySource, { familyEnabled: false }));
    expect(said).toEqual(["reminderAdded", "reminderChanged", "reminderDeleted"]);
    // Without the times of the entries: they can have an 08:00 in them.
    const kept = entries.map(({ createdAt: _, ...rest }) => rest);
    expect(JSON.stringify(kept)).not.toMatch(/zebra|own"|08:00/i);
  });
});

describe("what a phone plans", () => {
  it("has each time, in order, with an ID that stays the same", async () => {
    const own = await add({ kind: "own", text: ZEBRA, schedule: at("20:00", "08:00") });
    const walk = await add({ schedule: at("08:00") });
    await add({ isOn: false });
    const first = await plan(NEW_YORK);
    expect(first.timeZone).toBe("America/New_York");
    expect(first.planned).toHaveLength(6);
    expect(first.planned.map(({ at }) => at)).toEqual(first.planned.map(({ at }) => at).sort());
    const one = first.planned.find(({ reminderId }) => reminderId === own.id)!;
    expect(one).toEqual({
      ...{ id: `${own.id}@${one.local}`, reminderId: own.id, kind: "own", text: ZEBRA },
      ...{ at: expect.any(String), local: expect.stringMatching(/T(08|20):00$/) },
    });
    expect(first.planned.filter(({ reminderId }) => reminderId === walk.id)).toHaveLength(2);
    expect((await plan(NEW_YORK)).planned).toEqual(first.planned);
  });

  it("holds 64 at most, and says until when that is all", async () => {
    await add({ schedule: HALF_HOURLY });
    const { planned, until } = await plan();
    expect(planned).toHaveLength(64);
    expect(Date.parse(until!) - Date.parse(planned.at(-1)!.at)).toBe(30 * MINUTE);
    const few = await plan("timeZone=UTC&days=1");
    expect(few.planned).toHaveLength(48);
    expect(Math.abs(Date.parse(few.until!) - Date.now() - DAY)).toBeLessThan(MINUTE);
    await send(a, "get", "/reminders/plan?days=15").expect(400);
  });

  it("ends nowhere without a reminder that is on", async () => {
    expect((await plan()).until).toBeNull();
    await add({ isOn: false });
    expect((await plan()).until).toBeNull();
    // Nothing is planned of it yet, and the phone has to ask again.
    await automatic("dose").expect(200);
    expect(await plan()).toMatchObject({ planned: [], until: expect.any(String) });
  });

  it("has doses that aren't marked, without what they are of", async () => {
    await automatic("dose").expect(200);
    const medication = { name: ZEBRA, status: "active" };
    const { body } = await send(a, "post", "/health/medications", medication).expect(201);
    const doses = { medicationId: body.id, schedule: at("08:00"), timeZone: "UTC" };
    await send(a, "post", "/medication-day/dose-times", doses).expect(200);
    const before = await plan("timeZone=UTC&days=3");
    expect(before.planned).toHaveLength(3);
    expect(before.planned.every(({ kind, text }) => kind === "dose" && text === null)).toBe(true);
    expect(JSON.stringify(before)).not.toMatch(/zebra/i);

    const [next] = before.planned;
    await owner.doseMark.create({
      data: {
        ...{ medicationId: body.id, dueAt: next!.local },
        ...{ userId: a.userId, state: "taken", at: next!.local, markedAt: new Date() },
      },
    });
    expect((await plan("timeZone=UTC&days=3")).planned).toEqual(before.planned.slice(1));
    const paused = { status: "paused" };
    await send(a, "patch", `/health/medications/${body.id}`, paused).expect(200);
    expect((await plan("timeZone=UTC&days=3")).planned).toEqual([]);
  });

  it("reads only the marks of the days it is about", async () => {
    const medication = { name: ZEBRA, status: "active" };
    const { body } = await send(a, "post", "/health/medications", medication).expect(201);
    const doses = { medicationId: body.id, schedule: at("08:00"), timeZone: "UTC" };
    await send(a, "post", "/medication-day/dose-times", doses).expect(200);
    await owner.medicationSchedule.updateMany({
      where: { medicationId: body.id },
      data: { startedAt: new Date("2026-01-01T00:00:00Z") },
    });
    const days = ["2026-03-01", "2026-03-02", "2026-03-03"];
    await owner.doseMark.createMany({
      data: days.map((day) => ({
        ...{ medicationId: body.id, userId: a.userId, state: "taken", markedAt: new Date() },
        ...{ dueAt: `${day}T08:00`, at: `${day}T08:00` },
      })),
    });
    const unmarked = await unmarkedDosesOn(owner, a.userId, "2026-03-02");
    // The mark of the day before was not read.
    expect(days.map((day) => unmarked(day).length)).toEqual([1, 0, 0]);
  });

  it("has the day before a planned visit, if its day is known and it was checked", async () => {
    await automatic("visit").expect(200);
    const today = new Date().toISOString().slice(0, 10);
    const MIDNIGHT = "T00:00:00.000Z";
    // Known to the month only, so not the day before the first of it.
    const nextMonth = addDays(`${today.slice(0, 7)}-28`, 4).slice(0, 7);
    const visit = (startTime: string, status = "planned", startTimePrecision = "day") =>
      send(a, "post", "/health/visits", {
        ...{ type: "specialist", status, startTime, startTimePrecision, reason: ZEBRA },
      });
    await visit(`${addDays(today, 4)}T10:30:00-05:00`, "planned", "time").expect(201);
    await visit(`${addDays(today, 6)}${MIDNIGHT}`).expect(201);
    await visit(`${nextMonth}-01${MIDNIGHT}`, "planned", "month").expect(201);
    await visit(`${addDays(today, 5)}${MIDNIGHT}`, "cancelled").expect(201);
    const visits = KINDS.find(({ kind }) => kind === "encounter")!;
    await importRecord(owner, a, visits, {
      ...{ status: "planned", startTime: new Date(`${addDays(today, 3)}T00:00:00Z`) },
      ...{ startTimePrecision: "day", source: "fhir_import_pending" },
    });
    const { planned } = await plan();
    expect(planned.map(({ kind, local }) => [kind, local])).toEqual([
      ["visit", `${addDays(today, 3)}T09:00`],
      ["visit", `${addDays(today, 5)}T09:00`],
    ]);
    expect(JSON.stringify(planned)).not.toMatch(/zebra|specialist/i);
  });

  it("has visits that are months ahead, with places of their own", async () => {
    await automatic("visit").expect(200);
    const today = new Date().toISOString().slice(0, 10);
    const visitIn = (days: number) =>
      send(a, "post", "/health/visits", {
        ...{
          type: "specialist",
          status: "planned",
          startTime: `${addDays(today, days)}T00:00:00Z`,
        },
        startTimePrecision: "day",
      }).expect(201);
    await visitIn(20);
    await visitIn(300);
    const far = "timeZone=UTC&days=14&onceDays=365";
    const visits = async () =>
      (await plan(far)).planned.filter(({ kind }) => kind === "visit").map(({ local }) => local);
    const both = [`${addDays(today, 19)}T09:00`, `${addDays(today, 299)}T09:00`];
    expect(await visits()).toEqual(both);
    expect(Date.parse((await plan(far)).until!) - Date.now()).toBeGreaterThan(364 * DAY);

    // However many others there are.
    await add({ schedule: HALF_HOURLY });
    const { planned, until } = await plan(far);
    expect(planned).toHaveLength(64);
    expect(await visits()).toEqual(both);
    expect(Date.parse(until!) - Date.now()).toBeLessThan(2 * DAY);

    for (let day = 30; day < 50; day += 1) await visitIn(day);
    expect(await visits()).toHaveLength(20);
    expect((await plan(far)).planned).toHaveLength(64);
    await send(a, "get", "/reminders/plan?onceDays=366").expect(400);
  });

  it("has the day on which a checkup becomes due, once", async () => {
    await automatic("checkup").expect(200);
    const today = new Date().toISOString().slice(0, 10);
    const planned = async () => (await plan()).planned.map(({ local }) => local);
    const before = await planned();
    const day = addDays(today, 3);
    // It is due from 60 days before its next day.
    const checkup = { name: ZEBRA, nextOn: addDays(day, 60), draftId: randomUUID() };
    await send(a, "post", "/checkups", checkup).expect(201);
    expect((await planned()).filter((local) => !before.includes(local))).toEqual([`${day}T09:00`]);
  });
});

describe("checkups that are due already", () => {
  const today = () => new Date().toISOString().slice(0, 10);
  /** The next 9:00 in UTC. */
  const nextMorning = () => {
    const day = new Date().toISOString().slice(11, 16) < "09:00" ? today() : addDays(today(), 1);
    return `${day}T09:00`;
  };
  const planned = async () => (await plan()).planned.map(({ local }) => local);
  const next = async () => (await list()).reminders[0]!.next?.local ?? null;
  const checkup = (more: object) =>
    send(a, "post", "/checkups", { name: ZEBRA, draftId: randomUUID(), ...more }).expect(201);
  /** As if what was planned had been on the day before. */
  const wasYesterday = async () => {
    const { checkupDays } = await settings();
    const keys = Object.keys(checkupDays as object);
    expect(keys).not.toEqual([]);
    const days = Object.fromEntries(keys.map((key) => [key, addDays(today(), -1)]));
    await owner.reminderSettings.update({
      where: { userId: a.userId },
      data: { checkupDays: days },
    });
  };
  /** Only what they add themselves: elsewhere there are no suggestions. */
  const withoutSuggestions = () =>
    owner.user.update({ where: { id: a.userId }, data: { country: "DE" } });

  it("come once on the next morning, also with a date in less than 60 days", async () => {
    await withoutSuggestions();
    await checkup({ nextOn: addDays(today(), 21) });
    await automatic("checkup").expect(200);
    expect(await planned()).toEqual([nextMorning()]);
    // The same again, until it has come.
    expect(await planned()).toEqual([nextMorning()]);
    expect(await next()).toBe(nextMorning());
    await wasYesterday();
    expect(await planned()).toEqual([]);
    expect(await next()).toBeNull();
  });

  it("come for a suggested one that was never done", async () => {
    await owner.user.update({ where: { id: a.userId }, data: { country: "US" } });
    const { body } = await send(a, "get", "/checkups").expect(200);
    const never = (body as Checkups).checkups.filter(
      ({ rule, status, done }) => rule && status === "due" && done.length === 0,
    );
    expect(never).not.toEqual([]);
    await automatic("checkup").expect(200);
    expect(await planned()).toContain(nextMorning());
  });

  it("come again with a new date, and when the reminder is turned on again", async () => {
    await withoutSuggestions();
    await checkup({ nextOn: addDays(today(), 20) });
    await automatic("checkup").expect(200);
    expect(await planned()).toHaveLength(1);
    await wasYesterday();
    expect(await planned()).toEqual([]);
    const { body } = await send(a, "get", "/checkups").expect(200);
    const change = { checkup: (body as Checkups).checkups[0]!.id, nextOn: addDays(today(), 30) };
    await send(a, "patch", "/checkups", change).expect(200);
    expect(await planned()).toEqual([nextMorning()]);
    await wasYesterday();
    await automatic("checkup", { isOn: false }).expect(200);
    expect((await settings()).checkupDays).toEqual({});
    await automatic("checkup").expect(200);
    expect(await planned()).toEqual([nextMorning()]);
    await send(a, "delete", `/reminders/${await idOf("checkup")}`).expect(200);
    expect((await settings()).checkupDays).toEqual({});
  });

  it("aren't used up by looking at the page, or by a plan that ends before", async () => {
    await withoutSuggestions();
    const day = addDays(today(), 4);
    await checkup({ nextOn: addDays(day, DUE_DAYS) });
    await automatic("checkup").expect(200);
    expect(await next()).toBe(`${day}T09:00`);
    expect((await plan("timeZone=UTC&days=1")).planned).toEqual([]);
    expect((await settings()).checkupDays).toEqual({});
  });

  it("aren't used up while the phone has no place for them", async () => {
    await withoutSuggestions();
    const days = Array.from({ length: 21 }, (_, i) => addDays(today(), 4 + i));
    for (const day of days) await checkup({ nextOn: addDays(day, DUE_DAYS) });
    await automatic("checkup").expect(200);
    // The others leave them their places, and what is due after 64 of those is planned too.
    await add({ schedule: HALF_HOURLY });
    const query = "timeZone=UTC&days=14&onceDays=365";
    const checkups = async () =>
      (await plan(query)).planned.filter(({ kind }) => kind === "checkup");
    const first = await checkups();
    expect(first.map(({ local }) => local)).toEqual(days.slice(0, 20).map((day) => `${day}T09:00`));
    const { checkupDays } = await settings();
    expect(Object.values(checkupDays as object).sort()).toEqual(days.slice(0, 20));
    // The app is next opened after all of them were due. The 20 came, and the last one comes now.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${addDays(today(), 26)}T12:00:00Z`) });
    try {
      const ahead = { timeZone: "UTC", days: 14, onceDays: 365 };
      const { planned } = await app.get(RemindersService, { strict: false }).plan(ahead, a.userId);
      const later = planned.filter(({ kind }) => kind === "checkup").map(({ local }) => local);
      expect(later).toEqual([`${addDays(today(), 1)}T09:00`]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("are emailed once, without which one it is", async () => {
    await withoutSuggestions();
    await checkup({ nextOn: addDays(today(), 20) });
    await automatic("checkup", { byEmail: true }).expect(200);
    expect(await mail.look(a.userId)).toBe("nothing");
    const { checkupDays } = await settings();
    expect(Object.values(checkupDays as object)).toEqual([nextMorning().slice(0, 10)]);
    // In a place where it became 9:00 less than an hour ago.
    const zone = Array.from(
      { length: 24 },
      (_, i) => `Etc/GMT${i < 12 ? `+${i}` : `-${i - 11}`}`,
    ).find((name) => doseTimeAt(new Date(), name).slice(11, 13) === "09")!;
    const there = doseTimeAt(new Date(), zone).slice(0, 10);
    const days = Object.fromEntries(Object.keys(checkupDays as object).map((key) => [key, there]));
    const data = { timeZone: zone, checkupDays: days };
    await owner.reminderSettings.update({ where: { userId: a.userId }, data });
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("sent");
    expect(ses.requests[0]!.text).toMatch(/^You have a checkup to review\.\n\n/);
    expect(JSON.stringify(ses.requests)).not.toMatch(/zebra/i);
    await owner.reminderSettings.updateMany({ data: { lookAt: new Date() } });
    expect(await mail.look(a.userId)).toBe("nothing");
    expect(ses.requests).toHaveLength(1);
  });

  it("are what the page says", () => {
    const said = en["reminders.automatic.checkup.about"];
    expect(said).toContain(`${DUE_DAYS} days before its date`);
    expect(said).toMatch(/due already.*next morning after you turn this on/);
  });
});

describe("the emails", () => {
  it("say what it is time for, and nothing about the person", async () => {
    await add({ kind: "own", text: ZEBRA, schedule: at(clockAgo(1)), byEmail: true });
    await add({ kind: "water", schedule: at(clockAgo(2)), byEmail: true });
    // By email only if the person turned that on.
    await add({ kind: "stand", schedule: at(clockAgo(2)) });
    await add({ kind: "break", schedule: at(clockAgo(2)), byEmail: true, isOn: false });
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("sent");
    expect(ses.requests).toHaveLength(1);
    const [{ to, subject, text }] = ses.requests as [FakeSes["requests"][0]];
    const { email } = await owner.user.findUniqueOrThrow({ where: { id: a.userId } });
    expect([to, subject]).toEqual([email, "You have a reminder"]);
    expect(text).toMatch(
      /^It's time for a reminder that you wrote yourself\.\nDrink some water\.\n\n/,
    );
    expect(text).toContain("/me/reminders\n");
    expect(text).toContain("You can turn off one reminder, or all of these emails.");
    expect(text).not.toMatch(/zebra|walk|stand up|break/i);
    expect(text).not.toContain(a.userId);
  });

  it("go out once, however many servers look at the same time", async () => {
    await add({ schedule: at(clockAgo(1)), byEmail: true });
    await letTimePass();
    const all = await Promise.all([1, 2, 3, 4].map(() => mail.look(a.userId)));
    expect(all.sort()).toEqual(["nothing", "nothing", "nothing", "sent"]);
    expect(await mail.look(a.userId)).toBe("nothing");
    expect(ses.requests).toHaveLength(1);
  });

  it("are not sent late, and not in bulk", async () => {
    await add({ schedule: at(clockAgo(17)), byEmail: true });
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("nothing");
    // Two days without a look, and several times that were missed.
    await add({
      kind: "water",
      schedule: at(clockAgo(1), clockAgo(5), clockAgo(9)),
      byEmail: true,
    });
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("sent");
    expect(ses.requests).toHaveLength(1);
    expect(ses.requests[0]!.text).toMatch(/^Drink some water\.\n\n/);
  });

  it("don't tell of a time before the reminder was made, changed or moved", async () => {
    const { id } = await add({ schedule: at(clockAgo(1)), byEmail: true });
    expect(await mail.look(a.userId)).toBe("nothing");
    await letTimePass();
    await send(a, "patch", `/reminders/${id}`, { isOn: false }).expect(200);
    await send(a, "patch", `/reminders/${id}`, { isOn: true }).expect(200);
    expect(await mail.look(a.userId)).toBe("nothing");
    await letTimePass();
    await send(a, "patch", "/reminders/settings", { timeZone: "Asia/Tokyo" }).expect(200);
    const tokyo = new Date(Date.now() + 539 * MINUTE).toISOString().slice(11, 16);
    await owner.reminder.update({ where: { id }, data: { schedule: at(tokyo) } });
    expect(await mail.look(a.userId)).toBe("nothing");
    // The clock there, and not in UTC.
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("sent");
  });

  it("are not sent again after a failure", async () => {
    await add({ schedule: at(clockAgo(1)), byEmail: true });
    await letTimePass();
    ses.reply = "reject";
    expect(await mail.look(a.userId)).toBe("not_sent");
    ses.reply = "ok";
    await owner.reminderSettings.updateMany({ data: { lookAt: new Date() } });
    expect(await mail.look(a.userId)).toBe("nothing");
    expect(ses.requests).toHaveLength(1);
  });

  it("tell of a dose without the medicine, and not once it is marked", async () => {
    await automatic("dose", { byEmail: true }).expect(200);
    const medication = { name: ZEBRA, status: "active" };
    const { body } = await send(a, "post", "/health/medications", medication).expect(201);
    const time = clockAgo(1);
    const doses = { medicationId: body.id, schedule: at(time), timeZone: "UTC" };
    await send(a, "post", "/medication-day/dose-times", doses).expect(200);
    await owner.medicationSchedule.updateMany({
      data: { startedAt: new Date(Date.now() - 5 * DAY) },
    });
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("sent");
    expect(ses.requests[0]!.text).toMatch(/^Time for a dose\.\n\n/);
    expect(JSON.stringify(ses.requests)).not.toMatch(/zebra/i);

    const dueAt = `${new Date(Date.now() - MINUTE).toISOString().slice(0, 10)}T${time}`;
    const mark = { medicationId: body.id, dueAt, state: "taken", timeZone: "UTC" };
    await send(a, "post", "/medication-day/marks", mark).expect(200);
    await letTimePass();
    expect(await mail.look(a.userId)).toBe("nothing");
  });

  it("stop with the account", async () => {
    await add({ schedule: at(clockAgo(1)), byEmail: true });
    await letTimePass();
    await owner.consentRecord.updateMany({
      where: { userId: a.userId, kind: "health_data" },
      data: { version: "2026-01-01" },
    });
    expect(await clock.run()).toBe(0);
    await expect(mail.look(a.userId)).rejects.toThrow();
    await owner.consentRecord.updateMany({
      where: { userId: a.userId, kind: "health_data" },
      data: { version: LEGAL.health_data.version },
    });
    await owner.user.delete({ where: { id: a.userId } });
    await expect(mail.look(a.userId)).rejects.toThrow();
    expect(ses.requests).toEqual([]);
  });
});

describe("the clock", () => {
  it("finds who is due, and a job sends the email", async () => {
    await add({ schedule: at(clockAgo(1)), byEmail: true });
    await letTimePass();
    // Without email there is nothing to look at.
    await add({ schedule: at(clockAgo(1)) }, b);
    expect(
      (await owner.reminderSettings.findUniqueOrThrow({ where: { userId: b.userId } })).lookAt,
    ).toBeNull();
    expect(await clock.run()).toBe(1);
    await vi.waitFor(() => expect(ses.requests).toHaveLength(1), 5_000);
    expect(await clock.run()).toBe(0);
    await vi.waitFor(async () => expect(await queue.getJobCountByTypes("completed")).toBe(0));
    expect(await queue.getFailedCount()).toBe(0);
  });

  it("looks again when the next one is due", async () => {
    const { next } = await add({ schedule: at(clockAgo(-90)), byEmail: true });
    await mail.look(a.userId);
    expect((await settings()).lookAt?.toISOString()).toBe(next!.at);
    // Doses can change at any time.
    await automatic("dose", { byEmail: true }).expect(200);
    await mail.look(a.userId);
    const soon = (await settings()).lookAt!.getTime() - Date.now();
    expect(soon).toBeGreaterThan(4 * MINUTE);
    expect(soon).toBeLessThanOrEqual(5 * MINUTE);
    await send(a, "delete", `/reminders/${await idOf("dose")}`).expect(200);
    await mail.look(a.userId);
    expect((await settings()).lookAt?.toISOString()).toBe(next!.at);
  });
});
