// What was pressed on a watch or said to Siri: it can arrive late, twice, or after its undo.

import { randomUUID } from "node:crypto";

import { dayOfDose, doseTimeAt, EVERY_WEEKDAY, shiftDoseDay } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SystemDbService } from "../src/common/system-db.service";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { ComingDoses, MedicationDay } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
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
const dayIn = (timeZone: string) => dayOfDose(doseTimeAt(new Date(), timeZone));
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** One that is taken each day at these times, since some days. */
async function medication(times = ["08:00"], user = me, timeZone = ZONE): Promise<string> {
  const body = { name: "Levothyroxine", status: "active" };
  const { id } = (await send(user, "post", "/health/medications", body).expect(201)).body;
  const schedule = { kind: "times", times, weekdays: EVERY_WEEKDAY };
  const sent = { medicationId: id, schedule, timeZone };
  await send(user, "post", "/medication-day/dose-times", sent).expect(200);
  const data = { startedAt: daysAgo(5) };
  await owner.medicationSchedule.updateMany({ where: { medicationId: id }, data });
  return id;
}
const action = (medicationIds: string[], more: object = {}) => ({
  ...{ id: randomUUID(), at: `${dayIn(ZONE)}T08:00`, medicationIds, state: "taken" },
  ...{ timeZone: ZONE, ...more },
});
const mark = async (sent: object, user = me) =>
  (await send(user, "post", "/medication-day/actions", sent).expect(200)).body.doses;
const undo = async (id: string, user = me) =>
  (await send(user, "post", "/medication-day/actions/undo", { id }).expect(200)).body;
/** On a page, where the last one wins. */
const markOnPage = (medicationId: string, state: string) =>
  send(me, "post", "/medication-day/marks", {
    ...{ medicationId, state, dueAt: `${dayIn(ZONE)}T08:00`, timeZone: ZONE },
  }).expect(200);
const marks = (user = me) =>
  owner.doseMark.findMany({ where: { userId: user.userId }, orderBy: { at: "asc" } });
const NEVER_KNOWN = { removed: false, changed: false };
const UNDONE = { removed: true, changed: false };
const CHANGED = { removed: false, changed: true };

describe("a mark", () => {
  it("saves all doses of one time, once, and answers a second copy the same", async () => {
    const ids = [await medication(), await medication()];
    const sent = action(ids);
    const doses = ids.map((medicationId) => ({ medicationId, went: "created", state: "taken" }));
    expect(await mark(sent)).toEqual(doses);
    const saved = await marks();
    expect(saved).toHaveLength(2);
    expect(await mark(sent)).toEqual(doses);
    expect(await marks()).toEqual(saved);

    const entries = await owner.auditEntry.findMany({
      where: { actorUserId: me.userId, metadata: { equals: { kind: "dose_mark" } } },
    });
    expect(entries.map(({ eventType }) => eventType)).toEqual(["record.created", "record.created"]);
    expect(await owner.lateAction.findMany({ where: { userId: me.userId } })).toEqual([
      { userId: me.userId, id: sent.id, receivedAt: expect.any(Date), undoneAt: null },
    ]);
  });

  it("saves once when many copies come at the same moment", async () => {
    const id = await medication();
    const sent = action([id, id]);
    const answers = await Promise.all(Array.from({ length: 6 }, () => mark(sent)));
    for (const doses of answers) {
      expect(doses).toEqual([{ medicationId: id, went: "created", state: "taken" }]);
    }
    expect(await marks()).toHaveLength(1);
  });

  // Swift writes them like this, and Postgres in lower case.
  it("knows its IDs also in upper case", async () => {
    const ids = [await medication(), await medication()];
    const upper = ids.map((id) => id.toUpperCase());
    const sent = action([...upper, ...ids], { id: randomUUID().toUpperCase() });
    const doses = ids.map((medicationId) => ({ medicationId, went: "created", state: "taken" }));
    for (let copy = 0; copy < 2; copy += 1) expect(await mark(sent)).toEqual(doses);
    expect(await marks()).toHaveLength(2);
    for (let copy = 0; copy < 2; copy += 1) expect(await undo(sent.id)).toEqual(UNDONE);
    expect(await mark(sent)).toMatchObject([{ went: "removed" }, { went: "removed" }]);
    expect(await marks()).toEqual([]);
  });

  it("never changes a mark that is there, and says for each dose what became of it", async () => {
    const [same, other, open, elsewhere] = [
      await medication(),
      await medication(),
      await medication(),
      await medication(["09:00"]),
    ];
    await markOnPage(same, "taken");
    await markOnPage(other, "skipped");
    const nobody = randomUUID();
    const sent = action([same, other, open, elsewhere, nobody]);
    const doses = [
      { medicationId: same, went: "same", state: "taken" },
      { medicationId: other, went: "other", state: "skipped" },
      { medicationId: open, went: "created", state: "taken" },
      { medicationId: elsewhere, went: "gone", state: null },
      { medicationId: nobody, went: "gone", state: null },
    ];
    expect(await mark(sent)).toEqual(doses);
    expect(await marks()).toHaveLength(3);
    // The undo takes only its own.
    expect(await undo(sent.id)).toEqual(UNDONE);
    const left = await marks();
    expect(left.map(({ medicationId }) => medicationId).sort()).toEqual([same, other].sort());
  });

  it("does not come back after it was removed on the website", async () => {
    const id = await medication();
    const sent = action([id]);
    await mark(sent);
    const [saved] = await marks();
    await send(me, "delete", `/medication-day/marks/${saved?.id}`).expect(200);
    expect(await mark(sent)).toEqual([{ medicationId: id, went: "removed", state: null }]);
    expect(await marks()).toEqual([]);
    // Pressed anew, it is another action.
    expect(await mark(action([id]))).toMatchObject([{ went: "created" }]);
  });

  it("refuses what is not one", async () => {
    const id = await medication();
    for (const wrong of [
      action([]),
      action([id], { id: "1" }),
      action([id], { state: "missed" }),
      action([id], { at: "tomorrow" }),
      action([id], { name: "Zebra" }),
      action(Array.from({ length: 101 }, () => randomUUID())),
      // Judged by another day than the one of the device, it could be refused for good.
      action([id], { timeZone: "Nowhere/None" }),
      action([id], { timeZone: undefined }),
    ]) {
      await send(me, "post", "/medication-day/actions", wrong).expect(400);
    }
    expect(await owner.lateAction.count({ where: { userId: me.userId } })).toBe(0);
  });
});

describe("an undo", () => {
  it("that comes before its mark keeps that from being saved", async () => {
    const id = await medication();
    const sent = action([id]);
    expect(await undo(sent.id)).toEqual(NEVER_KNOWN);
    expect(await undo(sent.id)).toEqual(NEVER_KNOWN);
    for (let copy = 0; copy < 2; copy += 1) {
      expect(await mark(sent)).toEqual([{ medicationId: id, went: "removed", state: null }]);
    }
    expect(await marks()).toEqual([]);
    expect(await undo(sent.id)).toEqual(NEVER_KNOWN);
  });

  it("takes the mark back once, and answers a second copy the same", async () => {
    const id = await medication();
    const sent = action([id]);
    await mark(sent);
    expect(await undo(sent.id)).toEqual(UNDONE);
    expect(await undo(sent.id)).toEqual(UNDONE);
    expect(await mark(sent)).toEqual([{ medicationId: id, went: "removed", state: null }]);
    expect(await marks()).toEqual([]);
    const deleted = { actorUserId: me.userId, eventType: "record.deleted" };
    expect(await owner.auditEntry.count({ where: deleted })).toBe(1);
  });

  it("at the same moment as its mark leaves nothing marked", async () => {
    const id = await medication();
    for (let round = 0; round < 5; round += 1) {
      const sent = action([id]);
      await Promise.all([mark(sent), undo(sent.id), mark(sent), undo(sent.id)]);
      expect(await marks()).toEqual([]);
    }
  });

  it("at the same moment as a removal on the website is logged once", async () => {
    const sent = action([await medication()]);
    await mark(sent);
    const [saved] = await marks();
    // Holds the mark until both wait for it.
    const both = await owner.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "DoseMark" WHERE id = ${saved?.id} FOR UPDATE`;
        const onPage = send(me, "delete", `/medication-day/marks/${saved?.id}`).then(
          ({ status }) => status,
        );
        await waitUntilBlocked(owner, 1);
        const late = undo(sent.id);
        await waitUntilBlocked(owner, 2);
        return { onPage, late };
      },
      { timeout: 20_000 },
    );
    const [status, answer] = [await both.onPage, await both.late];
    expect(answer).toEqual(status === 200 ? CHANGED : UNDONE);
    expect(await marks()).toEqual([]);
    const deleted = { actorUserId: me.userId, eventType: "record.deleted" };
    expect(await owner.auditEntry.count({ where: deleted })).toBe(1);
  });

  it("takes back only the doses that nobody has changed", async () => {
    const [left, changed] = [await medication(), await medication()];
    const sent = action([left, changed]);
    await mark(sent);
    await markOnPage(changed, "skipped");
    for (let copy = 0; copy < 2; copy += 1) expect(await undo(sent.id)).toEqual(UNDONE);
    // So only the doses themselves say whether the whole time is open again.
    expect(await marks()).toMatchObject([{ medicationId: changed, state: "skipped" }]);
    const { doses } = await coming(ZONE);
    const ofTime = doses.filter(({ at }) => at === sent.at);
    expect(new Map(ofTime.map(({ medicationId, state }) => [medicationId, state]))).toEqual(
      new Map([
        [left, "open"],
        [changed, "skipped"],
      ]),
    );
  });

  it("leaves a mark alone that was changed since, also if it was changed back", async () => {
    const id = await medication();
    const sent = action([id]);
    await mark(sent);
    await markOnPage(id, "skipped");
    expect(await mark(sent)).toEqual([{ medicationId: id, went: "other", state: "skipped" }]);
    await markOnPage(id, "taken");
    for (let copy = 0; copy < 2; copy += 1) expect(await undo(sent.id)).toEqual(CHANGED);
    expect(await marks()).toMatchObject([{ state: "taken", actionId: null }]);
    expect(await mark(sent)).toEqual([{ medicationId: id, went: "same", state: "taken" }]);
  });
});

describe("another person", () => {
  it("with the same ID of an action neither learns nor changes anything", async () => {
    const other = await createUser(db, `${randomUUID()}@example.com`);
    const [mine, theirs] = [await medication(), await medication(["08:00"], other)];
    const sent = action([mine]);
    await mark(sent);
    const saved = await marks();

    // As if nobody had ever used it.
    expect(await undo(sent.id, other)).toEqual(NEVER_KNOWN);
    expect(await mark({ ...sent, medicationIds: [mine] }, other)).toEqual([
      { medicationId: mine, went: "removed", state: null },
    ]);
    expect(await marks()).toEqual(saved);

    const next = action([mine]);
    await mark({ ...next, medicationIds: [theirs, mine] }, other);
    expect(await marks(other)).toMatchObject([{ medicationId: theirs, actionId: next.id }]);
    expect(await marks()).toEqual(saved);
    // The ID is still new for me, and my undo takes nothing of theirs.
    expect(await undo(next.id)).toEqual(NEVER_KNOWN);
    expect(await marks(other)).toHaveLength(1);
  });

  it("can't have a check-in kept from being saved by the same ID", async () => {
    const other = await createUser(db, `${randomUUID()}@example.com`);
    const sent = { pain: 3, draftId: randomUUID(), answeredAt: new Date().toISOString() };
    await undo(sent.draftId, other);
    await send(me, "post", "/health/check-ins", sent).expect(201);
  });
});

it("forgets an action after 30 days, when a new one comes", async () => {
  const { userId } = me;
  const [old, recent] = [randomUUID(), randomUUID()];
  await owner.lateAction.createMany({
    data: [
      { userId, id: old, receivedAt: daysAgo(31) },
      { userId, id: recent, receivedAt: daysAgo(29) },
    ],
  });
  const other = await createUser(db, `${randomUUID()}@example.com`);
  await owner.lateAction.create({
    data: { userId: other.userId, id: old, receivedAt: daysAgo(31) },
  });
  const added = randomUUID();
  await undo(added);
  const left = await owner.lateAction.findMany({ where: { userId } });
  expect(left.map(({ id }) => id).sort()).toEqual([recent, added].sort());
  expect(await owner.lateAction.count({ where: { userId: other.userId } })).toBe(1);
});

describe("the sweep", () => {
  const seed = async (user: TestUser, days: number, count = 1) => {
    const row = () => ({ userId: user.userId, id: randomUUID(), receivedAt: daysAgo(days) });
    await owner.lateAction.createMany({ data: Array.from({ length: count }, row) });
  };

  it("deletes an action after 30 days also if no other comes, with several servers", async () => {
    const other = await createUser(db, `${randomUUID()}@example.com`);
    await seed(me, 31, 1200);
    await seed(me, 29);
    await seed(other, 31);
    const sweep = app.get(DocumentSweepService, { strict: false });
    await Promise.all([sweep.run(), sweep.run()]);
    expect(await owner.lateAction.count({ where: { userId: me.userId } })).toBe(1);
    expect(await owner.lateAction.count({ where: { userId: other.userId } })).toBe(0);
  });

  it("can delete no newer one, and read none", async () => {
    await seed(me, 29);
    const system = app.get(SystemDbService, { strict: false });
    await system.$queryRaw`SELECT app.delete_old_late_actions(1000)`;
    expect(await owner.lateAction.count({ where: { userId: me.userId } })).toBe(1);
    await expect(system.lateAction.findMany()).rejects.toThrow(/permission denied/);
  });
});

it("the database refuses an action on a dose taken as needed", async () => {
  const data = { userId: me.userId, medicationId: await medication(), state: "taken" };
  const asNeeded = { at: "2026-03-01T08:00", draftId: randomUUID(), markedAt: new Date() };
  await expect(
    owner.doseMark.create({ data: { ...data, ...asNeeded, actionId: randomUUID() } }),
  ).rejects.toThrow(/DoseMark_actionId_check/);
});

// 25 hours apart, so it is never the same day in both.
const EAST = "Pacific/Kiritimati";
const WEST = "Pacific/Pago_Pago";

const coming = async (timeZone: string, days = ""): Promise<ComingDoses> =>
  (
    await send(
      me,
      "get",
      `/medication-day/coming?timeZone=${encodeURIComponent(timeZone)}${days}`,
    ).expect(200)
  ).body;

describe("the day", () => {
  afterEach(() => void vi.useRealTimers());

  it.each([
    ["23:50", "gone"],
    ["23:58", "created"],
  ])("may have begun on a device a little before ours: at %s it is %s", async (time, went) => {
    const today = dayIn("UTC");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T${time}:00Z`) });
    const user = await createUser(db, `${randomUUID()}@example.com`);
    const id = await medication(["00:00"], user, "UTC");
    const tomorrow = { at: `${shiftDoseDay(today, 1)}T00:00`, timeZone: "UTC" };
    expect(await mark(action([id], tomorrow), user)).toMatchObject([{ went }]);
    const after = { at: `${shiftDoseDay(today, 2)}T00:00`, timeZone: "UTC" };
    expect(await mark(action([id], after), user)).toMatchObject([{ went: "gone" }]);
  });

  it("is the one where the device was", async () => {
    const id = await medication(["23:59"], me, WEST);
    const sent = action([id], { at: `${dayIn(EAST)}T23:59` });
    // Today there, and not before tomorrow or the day after here.
    expect(await mark({ ...sent, id: randomUUID(), timeZone: WEST })).toMatchObject([
      { went: "gone" },
    ]);
    expect(await mark({ ...sent, timeZone: EAST })).toMatchObject([{ went: "created" }]);
    // One of the evening before can come the next day.
    const before = { at: `${shiftDoseDay(dayIn(WEST), -1)}T23:59`, timeZone: WEST };
    expect(await mark(action([id], before))).toMatchObject([{ went: "created" }]);
  });

  it.each([EAST, WEST])("begins with yesterday in what comes, in %s", async (zone) => {
    const id = await medication(["08:00", "20:00"], me, zone);
    const daysOf = ({ doses }: ComingDoses) => [...new Set(doses.map(({ at }) => dayOfDose(at)))];
    const from = (days: number[]) => days.map((n) => shiftDoseDay(dayIn(zone), n));
    const all = await coming(zone);
    expect(all.hasTimes).toBe(true);
    expect(all.now.slice(0, 10)).toBe(dayIn(zone));
    expect(all.doses).toHaveLength(8);
    expect(daysOf(all)).toEqual(from([-1, 0, 1, 2]));
    expect(daysOf(await coming(zone, "&days=1"))).toEqual(from([-1, 0]));
    expect(all.doses[2]).toEqual({
      medicationId: id,
      at: `${dayIn(zone)}T08:00`,
      state: "open",
    });
  });

  // Somewhere it is always between 1 and 2, and somewhere else between 5 and 6.
  const zoneAt = (hour: number): string => {
    const offsets = Array.from({ length: 24 }, (_, n) => n - 11);
    const zones = offsets.map((n) => `Etc/GMT${n < 0 ? n : `+${n}`}`);
    const found = zones.find((zone) => Number(doseTimeAt(new Date(), zone).slice(11, 13)) === hour);
    if (!found) throw new Error("no such time zone");
    return found;
  };
  it.each([
    [1, "open"],
    [5, "not_recorded"],
  ])("leaves those of yesterday open until 4:00 AM: at %i they are %s", async (hour, state) => {
    const zone = zoneAt(hour);
    const [open, marked] = [
      await medication(["23:00"], me, zone),
      await medication(["22:00"], me, zone),
    ];
    const yesterday = shiftDoseDay(dayIn(zone), -1);
    const sent = action([marked], { at: `${yesterday}T22:00`, timeZone: zone });
    expect(await mark(sent)).toMatchObject([{ went: "created" }]);
    const { doses } = await coming(zone);
    expect(doses.slice(0, 2)).toEqual([
      { medicationId: marked, at: `${yesterday}T22:00`, state: "taken" },
      { medicationId: open, at: `${yesterday}T23:00`, state },
    ]);
    // One that was pressed in time still counts when it arrives later.
    const late = action([open], { at: `${yesterday}T23:00`, timeZone: zone });
    expect(await mark(late)).toMatchObject([{ went: "created" }]);
    // The page of today does not change.
    const day: MedicationDay = (
      await send(me, "get", `/medication-day?timeZone=${zone}`).expect(200)
    ).body;
    expect(day.doses.map(({ at }) => dayOfDose(at))).toEqual([dayIn(zone), dayIn(zone)]);
  });
});

it("what comes has no names, none taken as needed, and nothing after a stop", async () => {
  expect(await coming(ZONE)).toMatchObject({ hasTimes: false, doses: [] });
  const id = await medication();
  const taken = { medicationId: id, draftId: randomUUID(), timeZone: ZONE };
  await send(me, "post", "/medication-day/marks", taken).expect(200);
  const all = await coming(ZONE);
  expect(all.doses).toHaveLength(4);
  expect(JSON.stringify(all)).not.toContain("Levothyroxine");
  const reads = { actorUserId: me.userId, eventType: "record.read" };
  expect(await owner.auditEntry.count({ where: reads })).toBe(0);

  const stop = { status: "stopped", timeZone: ZONE };
  await send(me, "patch", `/health/medications/${id}`, stop).expect(200);
  const { hasTimes, doses } = await coming(ZONE);
  expect(hasTimes).toBe(false);
  expect(doses.filter(({ at }) => dayOfDose(at) > dayIn(ZONE))).toEqual([]);
  for (const days of ["0", "8", "x"]) {
    await send(me, "get", `/medication-day/coming?days=${days}`).expect(400);
  }
});

describe("a check-in from a watch", () => {
  const post = (body: object) => send(me, "post", "/health/check-ins", body);
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const [MINUTE, DAY] = [60_000, 86_400_000];

  it("keeps when it was answered, and a second copy changes nothing", async () => {
    const answeredAt = ago(DAY);
    const sent = { pain: 0, mental: 6, draftId: randomUUID(), answeredAt };
    const { body } = await post(sent).expect(201);
    expect(body).toMatchObject({ scoredAt: answeredAt, pain: 0 });
    expect((await post(sent).expect(201)).body).toEqual(body);
    const copies = await Promise.all(Array.from({ length: 4 }, () => post(sent)));
    for (const copy of copies) expect(copy.body).toEqual(body);
    expect(await owner.checkIn.count({ where: { userId: me.userId } })).toBe(1);
  });

  it("does not come back after it was deleted", async () => {
    const sent = { pain: 2, draftId: randomUUID(), answeredAt: ago(MINUTE) };
    const { id } = (await post(sent).expect(201)).body;
    await send(me, "delete", `/health/check-ins/${id}${FOR_GOOD}`).expect(200);
    for (let copy = 0; copy < 2; copy += 1) {
      expect((await post(sent).expect(409)).body.error).toBe("was_removed");
    }
    expect(await owner.checkIn.count({ where: { userId: me.userId } })).toBe(0);
  });

  it("does not undo a correction", async () => {
    const sent = { pain: 2, draftId: randomUUID(), answeredAt: ago(MINUTE) };
    const { id } = (await post(sent).expect(201)).body;
    await send(me, "patch", `/health/check-ins/${id}`, { pain: 4 }).expect(200);
    expect((await post(sent).expect(409)).body.error).toBe("already_saved");
  });

  it("can be 8 days old and a little ahead, and needs an ID", async () => {
    const at = (answeredAt: string) => post({ pain: 1, draftId: randomUUID(), answeredAt });
    await at(ago(8 * DAY - MINUTE)).expect(201);
    await at(ago(8 * DAY + MINUTE)).expect(400);
    const { scoredAt } = (await at(ago(-4 * MINUTE)).expect(201)).body;
    expect(Date.parse(scoredAt)).toBeLessThanOrEqual(Date.now());
    await at(ago(-6 * MINUTE)).expect(400);
    await post({ pain: 1, answeredAt: ago(MINUTE) }).expect(400);
  });

  it("without the time is as before: nothing is remembered", async () => {
    const sent = { pain: 2, draftId: randomUUID() };
    const { id } = (await post(sent).expect(201)).body;
    await send(me, "delete", `/health/check-ins/${id}${FOR_GOOD}`).expect(200);
    await post(sent).expect(201);
    expect(await owner.lateAction.count({ where: { userId: me.userId } })).toBe(0);
  });
});
