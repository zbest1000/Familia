// Dose times, marks and refills. The rules alone are tested in @familia/domain.

import { randomUUID } from "node:crypto";

import { dayOfDose, doseTimeAt, EVERY_WEEKDAY, shiftDoseDay } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { DayDose, DoseHistory, MedicationDay } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
let other: TestUser;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  other = await createUser(db, "other@example.com");
});
beforeEach(async () => {
  me = await createUser(db, `me-${randomUUID()}@example.com`);
});
afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const ZONE = "Pacific/Auckland";
const today = () => dayOfDose(doseTimeAt(new Date(), ZONE));
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

async function addMedication(fields: object = {}, user = me): Promise<string> {
  const body = { name: "Levothyroxine", status: "active", ...fields };
  return (await send(user, "post", "/health/medications", body).expect(201)).body.id;
}
const at = (...times: string[]) => ({ kind: "times", times, weekdays: EVERY_WEEKDAY });
const post = (path: string, body: object, user = me) =>
  send(user, "post", `/medication-day/${path}`, { timeZone: ZONE, ...body });
const setTimes = (medicationId: string, schedule: object | null) =>
  post("dose-times", { medicationId, schedule });
const day = async (user = me): Promise<MedicationDay> =>
  (await send(user, "get", `/medication-day?timeZone=${ZONE}`).expect(200)).body;
const history = async (until = ""): Promise<DoseHistory> => {
  const more = until && `&until=${until}`;
  return (await send(me, "get", `/medication-day/history?timeZone=${ZONE}${more}`).expect(200))
    .body;
};
const short = (doses: DayDose[]) => doses.map((dose) => [dose.at.slice(11), dose.state]);
/** As if they had written their first schedule down some days ago. */
const beganDaysAgo = (medicationId: string, days: number) =>
  owner.medicationSchedule.updateMany({
    where: { medicationId },
    data: { startedAt: daysAgo(days) },
  });

it("shows what to take today, and takes marks, changes and undoing", async () => {
  const id = await addMedication({ doseText: "50 mcg" });
  expect(await day()).toMatchObject({
    doses: [],
    medications: [{ id, doseText: "50 mcg", isCurrent: true, schedule: null, refill: null }],
  });

  await setTimes(id, at("20:00", "08:00")).expect(200, { ok: true });
  const begun = await day();
  expect(begun.now.slice(0, 10)).toBe(today());
  // The whole first day, whatever time it is now.
  expect(short(begun.doses)).toEqual([
    ["08:00", "open"],
    ["20:00", "open"],
  ]);
  expect(begun.medications[0]?.schedule).toEqual(at("08:00", "20:00"));

  const dose = { medicationId: id, dueAt: `${today()}T08:00` };
  const { body: mark } = await post("marks", { ...dose, state: "taken" }).expect(200);
  // Sent again, it is the same one. The other answer replaces it.
  expect((await post("marks", { ...dose, state: "taken" })).body).toEqual(mark);
  expect(short((await day()).doses)[0]).toEqual(["08:00", "taken"]);
  expect((await post("marks", { ...dose, state: "skipped" })).body).toEqual(mark);
  expect(short((await day()).doses)[0]).toEqual(["08:00", "skipped"]);
  expect(await owner.doseMark.count({ where: { userId: me.userId } })).toBe(1);

  await send(me, "delete", `/medication-day/marks/${mark.id}`).expect(200);
  await send(me, "delete", `/medication-day/marks/${mark.id}`).expect(404);
  expect(short((await day()).doses)[0]).toEqual(["08:00", "open"]);

  const entries = await owner.auditEntry.findMany({
    where: { actorUserId: me.userId, eventType: { startsWith: "record." } },
    orderBy: { createdAt: "asc" },
  });
  const kinds = entries.map(({ eventType, metadata }) => [eventType, metadata]);
  expect(kinds).toContainEqual(["record.updated", { kind: "dose_times" }]);
  expect(kinds.filter(([, what]) => JSON.stringify(what) === '{"kind":"dose_mark"}')).toEqual([
    ["record.created", { kind: "dose_mark" }],
    ["record.updated", { kind: "dose_mark" }],
    ["record.deleted", { kind: "dose_mark" }],
  ]);
});

it("refuses a dose that there is not, or not yet", async () => {
  const id = await addMedication();
  await setTimes(id, at("08:00")).expect(200);
  const refused = async (dueAt: string) => {
    const res = await post("marks", { medicationId: id, dueAt, state: "taken" }).expect(422);
    expect(res.body.error).toBe("no_such_dose");
  };
  await refused(`${today()}T09:00`);
  await refused(`${shiftDoseDay(today(), 1)}T08:00`);
  await refused(`${shiftDoseDay(today(), -1)}T08:00`);
  for (const wrong of [
    { medicationId: id, dueAt: "tomorrow", state: "taken" },
    { medicationId: id, dueAt: `${today()}T08:00`, state: "missed" },
    { medicationId: id },
  ]) {
    await post("marks", wrong).expect(400);
  }
});

it("an answer that got lost does not add a dose taken as needed twice", async () => {
  const id = await addMedication();
  await setTimes(id, { kind: "as_needed" }).expect(200);
  expect((await day()).doses).toEqual([]);
  const taken = { medicationId: id, draftId: randomUUID() };
  const first = await post("marks", taken).expect(200);
  expect((await post("marks", taken).expect(200)).body).toEqual(first.body);
  await post("marks", { medicationId: id, draftId: randomUUID() }).expect(200);
  const { doses } = await day();
  expect(doses).toHaveLength(2);
  expect(doses[0]).toMatchObject({ asNeeded: true, state: "taken" });
});

it("new times change the doses to come, and the history keeps the others", async () => {
  const id = await addMedication();
  await setTimes(id, at("00:00", "23:59")).expect(200);
  await beganDaysAgo(id, 2);
  const yesterday = shiftDoseDay(today(), -1);
  // They remember it a day later.
  const late = { medicationId: id, dueAt: `${yesterday}T00:00`, state: "taken" };
  await post("marks", late).expect(200);
  await setTimes(id, at("00:01", "23:58")).expect(200);

  const { days, medications, olderUntil } = await history();
  expect(medications).toEqual([expect.objectContaining({ id, name: "Levothyroxine" })]);
  expect(days.map((one) => one.day)).toEqual([0, -1, -2].map((n) => shiftDoseDay(today(), n)));
  expect(short(days[0]?.doses ?? [])).toEqual([
    ["00:00", "open"],
    ["23:58", "open"],
  ]);
  expect(short(days[1]?.doses ?? [])).toEqual([
    ["00:00", "taken"],
    ["23:59", "not_recorded"],
  ]);
  expect(olderUntil).toBeNull();
});

it("a slip that is corrected on the first day leaves no doses behind", async () => {
  const id = await addMedication();
  await setTimes(id, at("00:00")).expect(200);
  await setTimes(id, at("00:01")).expect(200);
  expect(short((await day()).doses)).toEqual([["00:01", "open"]]);
  // Once one is marked, it was no slip.
  const dose = { medicationId: id, dueAt: `${today()}T00:01`, state: "taken" };
  await post("marks", dose).expect(200);
  await setTimes(id, null).expect(200);
  const { doses, medications } = await day();
  expect(short(doses)).toEqual([["00:01", "taken"]]);
  expect(medications[0]).toMatchObject({ schedule: null, lastSchedule: at("00:01") });
});

it("the history comes in pages, without days on which there was nothing", async () => {
  const id = await addMedication();
  const day = shiftDoseDay(today(), -43);
  const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay() || 7;
  await setTimes(id, { kind: "times", times: ["08:00"], weekdays: [weekday] }).expect(200);
  await beganDaysAgo(id, 66);
  const first = await history();
  expect(first.days).toHaveLength(7);
  expect(first.days.at(-1)?.day).toBe(day);
  const second = await history(first.olderUntil ?? "");
  expect(second.days.map((one) => one.day)).toEqual(
    [-50, -57, -64].map((n) => shiftDoseDay(today(), n)),
  );
  expect(second.olderUntil).toBeNull();
});

it("has no more doses once the medication is paused, and asks for the times again after", async () => {
  const id = await addMedication();
  await setTimes(id, at("00:00", "23:59")).expect(200);
  await beganDaysAgo(id, 1);
  const status = (to: string) => send(me, "patch", `/health/medications/${id}`, { status: to });
  await status("paused").expect(200);
  const paused = await day();
  expect(short(paused.doses)).toEqual([["00:00", "open"]]);
  expect(paused.medications[0]).toMatchObject({ isCurrent: false, schedule: null });
  expect((await setTimes(id, at("09:00")).expect(409)).body.error).toBe("not_taken_now");
  expect((await history()).days).toHaveLength(2);

  await status("active").expect(200);
  expect((await day()).medications[0]).toMatchObject({
    isCurrent: true,
    schedule: null,
    lastSchedule: at("00:00", "23:59"),
  });
});

// 25 hours apart, so it is never the same day in both.
const EAST = "Pacific/Kiritimati";
const WEST = "Pacific/Pago_Pago";

describe.each([
  ["west", EAST, WEST],
  ["east", WEST, EAST],
])("after a trip to the %s", (_, home, there) => {
  const thereToday = () => dayOfDose(doseTimeAt(new Date(), there));
  const pastDays = async () => {
    const path = `/medication-day/history?timeZone=${there}`;
    const { days }: DoseHistory = (await send(me, "get", path).expect(200)).body;
    return days.slice(0, 2).map(({ day, doses }) => [day, doses.map(({ at }) => at.slice(11))]);
  };
  /** With dose times since some days, set at home. */
  const begun = async () => {
    const medicationId = await addMedication();
    const schedule = at("00:00", "23:59");
    await post("dose-times", { medicationId, schedule, timeZone: home }).expect(200);
    await beganDaysAgo(medicationId, 5);
    return medicationId;
  };
  const stopped = () => [
    [thereToday(), ["00:00"]],
    [shiftDoseDay(thereToday(), -1), ["00:00", "23:59"]],
  ];

  it("a stop ends the doses by the clock there", async () => {
    const medicationId = await begun();
    const body = { status: "stopped", timeZone: there };
    const { body: saved } = await send(
      me,
      "patch",
      `/health/medications/${medicationId}`,
      body,
    ).expect(200);
    expect(saved).not.toHaveProperty("timeZone");
    expect(await pastDays()).toEqual(stopped());
    // One from before the stop can still be marked, and none from after it.
    const mark = (dueAt: string) =>
      post("marks", { medicationId, dueAt, state: "taken", timeZone: there });
    await mark(`${shiftDoseDay(thereToday(), -1)}T23:59`).expect(200);
    await mark(`${thereToday()}T23:59`).expect(422);
  });

  it("new times take over from the old ones at once", async () => {
    const medicationId = await begun();
    const schedule = at("00:01", "23:58");
    await post("dose-times", { medicationId, schedule, timeZone: there }).expect(200);
    expect(await pastDays()).toEqual([
      [thereToday(), ["00:00", "23:58"]],
      [shiftDoseDay(thereToday(), -1), ["00:00", "23:59"]],
    ]);
  });

  it("a stop without the browser's time zone counts that of the account", async () => {
    await owner.user.update({ where: { id: me.userId }, data: { timezone: there } });
    const id = await begun();
    await send(me, "patch", `/health/medications/${id}`, { status: "paused" }).expect(200);
    expect(await pastDays()).toEqual(stopped());
  });

  it("so does one that the API did not make, such as an import", async () => {
    await owner.user.update({ where: { id: me.userId }, data: { timezone: there } });
    const id = await begun();
    await owner.medication.update({ where: { id }, data: { status: "stopped" } });
    expect(await pastDays()).toEqual(stopped());
  });
});

it("ends a schedule where it began if nobody knows where the person is", async () => {
  // An account from before time zones were checked, and one without any.
  for (const timezone of ["Moon/Base", null]) {
    await owner.user.update({ where: { id: me.userId }, data: { timezone } });
    const id = await addMedication();
    await setTimes(id, at("00:00", "23:59")).expect(200);
    await owner.medication.update({ where: { id }, data: { status: "stopped" } });
    const { doses } = await day();
    expect(short(doses.filter(({ medicationId }) => medicationId === id))).toEqual([
      ["00:00", "open"],
    ]);
  }
});

it("knows when to refill, from a date or from how many there are", async () => {
  const id = await addMedication();
  const refillNow = async () => (await day()).medications[0]?.refill;
  const on = shiftDoseDay(today(), 6);
  await post("refill", { medicationId: id, refill: { kind: "date", on } }).expect(200);
  expect(await refillNow()).toEqual({ kind: "date", on, refillOn: on, daysLeft: 6, left: null });

  const amount = { kind: "amount", onHand: 4.5, perDose: 1.5 };
  await post("refill", { medicationId: id, refill: amount }).expect(200);
  // Without dose times nobody can say how long they last.
  expect(await refillNow()).toEqual({ ...amount, refillOn: null, daysLeft: null, left: 4.5 });
  await setTimes(id, at("23:59")).expect(200);
  expect(await refillNow()).toMatchObject({ refillOn: shiftDoseDay(today(), 3), daysLeft: 3 });

  await post("refill", { medicationId: id, refill: null }).expect(200);
  expect(await refillNow()).toBeNull();
  await post("refill", { medicationId: id, refill: { ...amount, perDose: 0 } }).expect(400);
});

it("uses the time zone of the account if the browser's is not known", async () => {
  await owner.user.update({ where: { id: me.userId }, data: { timezone: ZONE } });
  for (const query of ["", "?timeZone=Moon/Base"]) {
    const { body } = await send(me, "get", `/medication-day${query}`).expect(200);
    expect(body.now.slice(0, 13)).toBe(doseTimeAt(new Date(), ZONE).slice(0, 13));
  }
});

it("lists sensitive ones last, so that their place says nothing", async () => {
  const hidden = await addMedication({ name: "Aaa", sensitivity: "sensitive" });
  const shown = await addMedication({ name: "Zzz" });
  for (const id of [hidden, shown]) await setTimes(id, at("08:00")).expect(200);
  const { doses, medications } = await day();
  expect(medications.map(({ id }) => id)).toEqual([shown, hidden]);
  expect(doses.map(({ medicationId }) => medicationId)).toEqual([shown, hidden]);
});

it("gives another signed-in person nothing, and takes nothing from them", async () => {
  const id = await addMedication();
  await setTimes(id, at("08:00")).expect(200);
  const dose = { medicationId: id, dueAt: `${today()}T08:00`, state: "taken" };
  const { body: mark } = await post("marks", dose).expect(200);

  expect(await day(other)).toMatchObject({ doses: [], medications: [] });
  const theirs = await send(other, "get", "/medication-day/history").expect(200);
  expect(theirs.body).toMatchObject({ days: [], medications: [], olderUntil: null });
  await post("marks", { ...dose, state: "skipped" }, other).expect(404);
  await post("dose-times", { medicationId: id, schedule: null }, other).expect(404);
  const refill = { kind: "date", on: "2030-01-01" };
  await post("refill", { medicationId: id, refill }, other).expect(404);
  await send(other, "delete", `/medication-day/marks/${mark.id}`).expect(404);
  expect(short((await day()).doses)).toEqual([["08:00", "taken"]]);
});

it("the database refuses a mark on another person's medication", async () => {
  const medicationId = await addMedication();
  const [dueAt, markedAt] = ["2026-03-01T08:00", new Date()];
  const mark = { medicationId, at: dueAt, dueAt, state: "taken", markedAt };
  await expect(owner.doseMark.create({ data: { ...mark, userId: other.userId } })).rejects.toThrow(
    /Foreign key constraint/,
  );
});

it("deleting the medication deletes all of it", async () => {
  const id = await addMedication();
  await setTimes(id, at("08:00")).expect(200);
  await post("marks", { medicationId: id, draftId: randomUUID() }).expect(200);
  await post("refill", { medicationId: id, refill: { kind: "date", on: today() } }).expect(200);
  await send(me, "delete", `/health/medications/${id}${FOR_GOOD}`).expect(200);
  const where = { userId: me.userId };
  expect(await owner.medicationSchedule.count({ where })).toBe(0);
  expect(await owner.doseMark.count({ where })).toBe(0);
  expect(await owner.medicationRefill.count({ where })).toBe(0);
  expect(await day()).toMatchObject({ doses: [], medications: [] });
});
