// Weight, blood pressure and resting heart rate over time, over HTTP.

import { randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MOST_MEASUREMENTS } from "../src/measurements/measurements.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { Measurement } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const PATH = "/health/measurements";
const NOTE = "after breakfast, zebra";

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
  await owner.measurement.deleteMany();
  await owner.auditEntry.deleteMany();
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const WEIGHT = { kind: "weight", typed: { value: 154.5, unit: "lb" } };
const PRESSURE = { kind: "blood_pressure", systolic: 121, diastolic: 79 };
const RATE = { kind: "heart_rate", perMinute: 61 };

async function add(user: TestUser, body: object = {}): Promise<Measurement> {
  const sent = { reading: WEIGHT, measuredOn: "2026-05-14", ...body };
  return (await send(user, "post", PATH, sent).expect(201)).body as Measurement;
}
const list = async (user: TestUser) =>
  (await send(user, "get", PATH).expect(200)).body as Measurement[];

describe("adding", () => {
  it.each([WEIGHT, PRESSURE, RATE])("keeps %j as it was typed", async (reading) => {
    const saved = await add(a, { reading, notes: NOTE });
    expect(saved).toEqual({
      id: expect.any(String),
      profileId: a.profileId,
      reading,
      measuredOn: "2026-05-14",
      notes: NOTE,
      source: "manual",
      changedByUser: false,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect((await send(a, "get", `${PATH}/${saved.id}`).expect(200)).body).toEqual(saved);
    expect(await list(a)).toEqual([saved]);
  });

  it.each([
    { reading: { kind: "weight", typed: { value: 5, unit: "kg" } } },
    { reading: { kind: "weight", typed: { value: 70, unit: "st" } } },
    { reading: { ...PRESSURE, diastolic: 130 } },
    { reading: { ...RATE, perMinute: 5 } },
    { reading: undefined },
    { measuredOn: "2999-01-01" },
    { measuredOn: "2026-05" },
    { measuredOn: undefined },
    { notes: "x".repeat(2001) },
  ])("refuses %j", async (wrong) => {
    const sent = { reading: WEIGHT, measuredOn: "2026-05-14", ...wrong };
    await send(a, "post", PATH, sent).expect(400);
    expect(await owner.measurement.count()).toBe(0);
  });

  it("saves the same draft once", async () => {
    const draftId = randomUUID();
    const first = await add(a, { draftId });
    expect(await add(a, { draftId })).toEqual(first);
    const other = { reading: RATE, measuredOn: "2026-05-14", draftId };
    const { body } = await send(a, "post", PATH, other).expect(409);
    expect(body).toMatchObject({ error: "already_saved", id: first.id });
    // Someone else's draft of the same ID is another one.
    await add(b, { draftId });
    expect(await list(a)).toEqual([first]);
  });

  it("stops at a number that nobody types", async () => {
    const draftId = randomUUID();
    const first = await add(a, { draftId });
    const { userId, profileId } = a;
    const row = { userId, profileId, kind: "heart_rate", value: 60, unit: "/min" };
    const data = { ...row, source: "manual", measuredOn: new Date("2020-01-01") };
    const rows = Array.from({ length: MOST_MEASUREMENTS - 1 }, () => data);
    await owner.measurement.createMany({ data: rows });
    const next = { reading: WEIGHT, measuredOn: "2026-05-14" };
    const { body } = await send(a, "post", PATH, next).expect(409);
    expect(body).toMatchObject({ error: "too_many_entries" });
    expect(await add(a, { draftId })).toEqual(first);
    await add(b);
  });
});

it("lists the newest day first, and the last added first on one day", async () => {
  const ids = [];
  for (const measuredOn of ["2026-05-14", "2026-05-20", "2019-01-01", "2026-05-14"]) {
    ids.push((await add(a, { measuredOn })).id);
  }
  expect((await list(a)).map(({ id }) => id)).toEqual([ids[1], ids[3], ids[0], ids[2]]);
});

describe("changing", () => {
  it("changes what was sent, and leaves the rest", async () => {
    const saved = await add(a, { notes: NOTE });
    const reading = { kind: "weight", typed: { value: 70, unit: "kg" } };
    const { body } = await send(a, "patch", `${PATH}/${saved.id}`, { reading }).expect(200);
    expect(body).toEqual({ ...saved, reading, updatedAt: expect.any(String) });
    expect(Date.parse(body.updatedAt)).toBeGreaterThan(Date.parse(saved.updatedAt));
    const more = { notes: null, measuredOn: "2026-05-13" };
    await send(a, "patch", `${PATH}/${saved.id}`, more).expect(200);
    expect(await list(a)).toEqual([expect.objectContaining({ ...more, reading })]);
  });

  it("does not make it another kind", async () => {
    const saved = await add(a);
    const { body } = await send(a, "patch", `${PATH}/${saved.id}`, { reading: RATE }).expect(400);
    expect(body).toMatchObject({ error: "other_kind" });
    expect(await list(a)).toEqual([saved]);
  });

  it("refuses a change of an older version, and shows the one that is saved", async () => {
    const saved = await add(a);
    const path = `${PATH}/${saved.id}`;
    const ifUpdatedAt = saved.updatedAt;
    await send(a, "patch", path, { notes: "first", ifUpdatedAt }).expect(200);
    const { body } = await send(a, "patch", path, { notes: "second", ifUpdatedAt }).expect(409);
    expect(body).toMatchObject({ error: "changed_since", current: { notes: "first" } });
  });
});

it("deletes for good, and only if the request says so", async () => {
  const { id } = await add(a);
  await send(a, "delete", `${PATH}/${id}`).expect(400);
  await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(200);
  await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(404);
  expect(await owner.measurement.count()).toBe(0);
});

it("gives another signed-in person nothing", async () => {
  const saved = await add(a, { notes: NOTE });
  const path = `${PATH}/${saved.id}`;
  expect(await list(b)).toEqual([]);
  // Nor by asking for A's list, as with some other records.
  const asked = await send(b, "get", `${PATH}?userId=${a.userId}`).expect(200);
  expect(asked.body).toEqual([]);
  for (const res of [
    await send(b, "get", path).expect(404),
    await send(b, "patch", path, { notes: "mine" }).expect(404),
    await send(b, "delete", `${path}${FOR_GOOD}`).expect(404),
  ]) {
    expect(res.text).not.toContain("zebra");
  }
  expect(await list(a)).toEqual([saved]);
});

it("writes each look and change down, without what was measured", async () => {
  const { id } = await add(a, { notes: NOTE });
  await list(a);
  await send(a, "get", `${PATH}/${id}`).expect(200);
  await send(a, "patch", `${PATH}/${id}`, { notes: null, measuredOn: "2026-05-13" }).expect(200);
  await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(200);
  const entries = await owner.auditEntry.findMany({ orderBy: { createdAt: "asc" } });
  expect(entries.map(({ eventType, metadata }) => [eventType, metadata])).toEqual([
    ["record.created", { kind: "measurement" }],
    ["record.read", { kind: "measurement" }],
    ["record.read", { kind: "measurement" }],
    [
      "record.updated",
      { kind: "measurement", changedKeys: expect.arrayContaining(["notes", "measuredOn"]) },
    ],
    ["record.deleted", { kind: "measurement" }],
  ]);
  // Without the random IDs and the times, which can have any digits in them.
  const said = JSON.stringify(entries)
    .replace(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/g, "")
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "");
  expect(said).not.toMatch(/zebra|154|weight/);
});

it("the database refuses a reading that makes no sense", async () => {
  const { userId, profileId } = a;
  const row = { userId, profileId, source: "manual", measuredOn: new Date("2026-05-14") };
  for (const wrong of [
    { kind: "weight", value: 70, unit: "mmHg" },
    { kind: "weight", value: 70, secondValue: 60, unit: "kg" },
    { kind: "blood_pressure", value: 120, unit: "mmHg" },
    { kind: "blood_pressure", value: 80, secondValue: 120, unit: "mmHg" },
    { kind: "heart_rate", value: 0, unit: "/min" },
    { kind: "other", value: 1, unit: "kg" },
  ]) {
    await expect(owner.measurement.create({ data: { ...row, ...wrong } })).rejects.toThrow();
  }
});
