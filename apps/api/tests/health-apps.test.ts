// What the phone app brings in from Apple Health or Health Connect, over HTTP.

import { randomUUID } from "node:crypto";

import { activityOf, daysBefore } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { todayIn } from "../src/account/rules";
import { MOST_MEASUREMENTS } from "../src/measurements/measurements.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { BroughtIn } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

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
  await owner.wearableSample.deleteMany();
  await owner.measurement.deleteMany();
  await owner.auditEntry.deleteMany();
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const STEPS = {
  source: "google_health_connect",
  metric: "steps",
  value: 5120,
  capturedAt: "2026-05-14T10:00:00Z",
  day: "2026-05-14",
};
const WEIGHT = {
  reading: { kind: "weight", typed: { value: 70.25, unit: "kg" } },
  measuredOn: "2026-05-14",
};
const PRESSURE = {
  reading: { kind: "blood_pressure", systolic: 121, diastolic: 79 },
  measuredOn: "2026-05-13",
};

const sendDays = async (user: TestUser, ...samples: object[]): Promise<number> =>
  (await send(user, "post", "/wearables/samples", { samples }).expect(201)).body.count;
const sendMeasurements = async (user: TestUser, ...measurements: object[]): Promise<number> =>
  (await send(user, "post", "/wearables/measurements", { measurements }).expect(201)).body.count;
const broughtIn = async (user: TestUser): Promise<BroughtIn> =>
  (await send(user, "get", "/wearables/imported").expect(200)).body;
const added = () => owner.auditEntry.count({ where: { eventType: "record.created" } });

it("keeps one number for a day, and the newest one", async () => {
  expect(await sendDays(a, STEPS)).toBe(1);
  expect(await sendDays(a, { ...STEPS, value: 8000 })).toBe(1);
  // The same number again is no news, also not for the activity log.
  expect(await sendDays(a, { ...STEPS, value: 8000, capturedAt: "2026-05-15T10:00:00Z" })).toBe(0);
  expect(await added()).toBe(1);
  // Another day, another kind and another app are other numbers. Twice in one go counts once.
  const others = [
    { ...STEPS, day: "2026-05-15" },
    { ...STEPS, metric: "sleep_minutes", value: 431 },
    { ...STEPS, source: "apple_health" },
  ];
  expect(await sendDays(a, ...others, { ...STEPS, day: "2026-05-15", value: 9 })).toBe(3);
  expect((await broughtIn(a)).days).toEqual([
    { source: "google_health_connect", metric: "steps", value: 9, day: "2026-05-15" },
    { source: "apple_health", metric: "steps", value: 5120, day: "2026-05-14" },
    { source: "google_health_connect", metric: "sleep_minutes", value: 431, day: "2026-05-14" },
    { source: "google_health_connect", metric: "steps", value: 8000, day: "2026-05-14" },
  ]);
  expect((await broughtIn(b)).days).toEqual([]);
});

it("writes in the activity log only that a day is new, not that its number changed", async () => {
  const other = { ...STEPS, metric: "sleep_minutes", value: 431 };
  await sendDays(a, STEPS, other);
  expect(await sendDays(a, { ...STEPS, value: 5200 })).toBe(1);
  expect(await sendDays(a, { ...STEPS, value: 5300 }, { ...other, value: 432 })).toBe(2);
  expect(await added()).toBe(1);
  // One that is new beside one that changed counts alone.
  expect(await sendDays(a, { ...STEPS, value: 9 }, { ...STEPS, day: "2026-05-15" })).toBe(2);
  const entries = await owner.auditEntry.findMany({
    where: { eventType: "record.created" },
    orderBy: { createdAt: "asc" },
  });
  expect(entries.map(({ metadata }) => metadata)).toMatchObject([{ count: 2 }, { count: 1 }]);
});

it("sums up the days that were asked for, whenever the phone sent them", async () => {
  // Sent at once and not in order, as after the first time.
  const capturedAt = new Date().toISOString();
  const today = todayIn(null);
  const days = Array.from({ length: 30 }, (_, ago) => ({
    ...{ ...STEPS, capturedAt, day: daysBefore(today, ago) },
    value: 1000 + ago,
  }));
  await sendDays(a, ...days);
  const summary = async (count: number) =>
    (await send(a, "get", `/wearables/summary?days=${count}`).expect(200)).body;
  expect(await summary(7)).toMatchObject({
    sampleCount: 7,
    metrics: {
      steps: { count: 7, min: 1000, max: 1006, lastValue: 1000, lastAt: `${today}T00:00:00.000Z` },
    },
  });
  expect((await summary(30)).sampleCount).toBe(30);
  // One that is not about a day still counts by its time.
  const { day: _, ...old } = { ...STEPS, metric: "pulse" };
  await sendDays(a, old, { ...old, capturedAt, value: 61 });
  expect((await summary(7)).metrics.pulse).toMatchObject({ count: 1, lastValue: 61 });
});

it("keeps one number for a day also if it is sent twice at once", async () => {
  await Promise.all([1, 2, 3, 4].map((value) => sendDays(a, { ...STEPS, value })));
  expect(await owner.wearableSample.count()).toBe(1);
});

it("keeps every number that is not for a whole day", async () => {
  const { day: _, ...sample } = STEPS;
  expect(await sendDays(a, sample, sample)).toBe(2);
  expect(await owner.wearableSample.count()).toBe(2);
});

it.each(["2999-01-01", "2026-05", "", "14 May"])("refuses the day %j", async (day) => {
  await send(a, "post", "/wearables/samples", { samples: [{ ...STEPS, day }] }).expect(400);
});

it("puts a weight and a blood pressure among the measurements, once each", async () => {
  const [weight, pressure] = [randomUUID(), randomUUID().toUpperCase()];
  const all = [
    { id: weight, ...WEIGHT },
    { id: pressure, ...PRESSURE },
  ];
  expect(await sendMeasurements(a, ...all)).toBe(2);
  expect(await sendMeasurements(a, ...all)).toBe(0);
  const { body: list } = await send(a, "get", "/health/measurements").expect(200);
  expect(list).toMatchObject([
    { ...WEIGHT, source: "wearable", notes: null },
    { ...PRESSURE, source: "wearable" },
  ]);
  expect((await broughtIn(a)).measurements).toEqual(list);

  // What they corrected here stays as they corrected it.
  const fixed = { reading: { kind: "weight", typed: { value: 71, unit: "kg" } } };
  await send(a, "patch", `/health/measurements/${list[0].id}`, fixed).expect(200);
  expect(await sendMeasurements(a, ...all)).toBe(0);
  expect((await broughtIn(a)).measurements[0]).toMatchObject(fixed);

  // The same ID with someone else is another one.
  expect(await sendMeasurements(b, all[0] as object)).toBe(1);
});

it.each([
  [],
  [{ id: "one", ...WEIGHT }],
  [WEIGHT],
  [{ id: randomUUID(), ...WEIGHT, measuredOn: "2999-01-01" }],
  [{ id: randomUUID(), ...PRESSURE, reading: { ...PRESSURE.reading, diastolic: 130 } }],
  Array.from({ length: 201 }, () => ({ id: randomUUID(), ...WEIGHT })),
])("refuses measurements that can't be right", async (...measurements) => {
  await send(a, "post", "/wearables/measurements", { measurements }).expect(400);
  expect(await owner.measurement.count()).toBe(0);
});

it("saves none of them if there is no room for all", async () => {
  const { userId, profileId } = a;
  const row = { userId, profileId, kind: "heart_rate", value: 60, unit: "/min", source: "manual" };
  const data = { ...row, measuredOn: new Date("2020-01-01") };
  await owner.measurement.createMany({
    data: Array.from({ length: MOST_MEASUREMENTS - 1 }, () => data),
  });
  const measurements = [WEIGHT, PRESSURE].map((one) => ({ id: randomUUID(), ...one }));
  const { body } = await send(a, "post", "/wearables/measurements", { measurements }).expect(409);
  expect(body).toMatchObject({ error: "too_many_entries" });
  expect(await owner.measurement.count()).toBe(MOST_MEASUREMENTS - 1);
  expect(await sendMeasurements(a, measurements[0] as object)).toBe(1);
});

it("deletes all that phones brought in, and nothing else", async () => {
  const fromPhones = async (user: TestUser) => {
    await sendDays(user, STEPS, { ...STEPS, source: "apple_health" });
    await sendMeasurements(user, { id: randomUUID(), ...WEIGHT });
  };
  await fromPhones(a);
  await fromPhones(b);
  await sendDays(a, { ...STEPS, source: "manual" });
  await send(a, "post", "/health/measurements", PRESSURE).expect(201);

  await send(a, "delete", "/wearables/imported").expect(400);
  expect((await broughtIn(a)).days).toHaveLength(2);

  const gone = await send(a, "delete", `/wearables/imported${FOR_GOOD}`).expect(200);
  expect(gone.body).toEqual({ count: 3 });
  expect(await broughtIn(a)).toEqual({ days: [], measurements: [] });
  expect(await owner.wearableSample.count({ where: { userId: a.userId } })).toBe(1);
  expect(await owner.measurement.count({ where: { userId: a.userId } })).toBe(1);
  expect((await broughtIn(b)).days).toHaveLength(2);
  expect((await broughtIn(b)).measurements).toHaveLength(1);

  // The log says that it was done, and not what the numbers were.
  const entries = await owner.auditEntry.findMany({ where: { eventType: "record.deleted" } });
  expect(entries).toHaveLength(1);
  const [entry] = entries;
  const said = { ...entry, metadata: entry?.metadata as Record<string, unknown> };
  expect(activityOf(said as never, { familyEnabled: false })).toBe("importedNumbersDeleted");
  const log = JSON.stringify(await owner.auditEntry.findMany());
  expect(log).not.toMatch(/steps|weight|blood|5120|70\.25/);

  // Nothing left is no news.
  await send(a, "delete", `/wearables/imported${FOR_GOOD}`).expect(200);
  expect(await owner.auditEntry.count({ where: { eventType: "record.deleted" } })).toBe(1);

  // Someone who turns it on again gets them again.
  await fromPhones(a);
  expect((await broughtIn(a)).measurements).toHaveLength(1);
});

it("shows the newest 31 days that have numbers", async () => {
  const days = Array.from({ length: 40 }, (_, at) =>
    new Date(Date.UTC(2026, 0, 1 + 2 * at)).toISOString().slice(0, 10),
  );
  await sendDays(a, ...days.map((day) => ({ ...STEPS, day })));
  const shown = (await broughtIn(a)).days.map(({ day }) => day);
  expect(shown).toEqual(days.slice(-31).reverse());
});
