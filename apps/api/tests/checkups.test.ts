// Checkups over HTTP: what is suggested to whom, what a person can say about each, and what
// never leaves the list. The rules themselves are tested in @familia/checkups.

import { randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { sender, type TestUser } from "./support/records";

import type { Checkup, Checkups } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const PATH = "/checkups";
const before = process.env.TESTERS_ONLY;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
let people = 0;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  process.env.TESTERS_ONLY = "1";
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

beforeEach(async () => {
  people += 1;
  me = await createUser(db, `person-${people}@example.com`);
  await setUser({ country: "US", dateOfBirth: new Date("1970-01-01"), sexAtBirth: "female" });
});

afterAll(async () => {
  if (before === undefined) delete process.env.TESTERS_ONLY;
  else process.env.TESTERS_ONLY = before;
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const setUser = (data: object, who = me) => owner.user.update({ where: { id: who.userId }, data });
const list = async (who = me): Promise<Checkups> => (await send(who, "get", PATH).expect(200)).body;
const find = ({ checkups }: Checkups, id: string): Checkup => {
  const found = checkups.find((checkup) => checkup.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const year = (value: string) => ({ value, precision: "year" });
const done = (body: object, who = me) =>
  send(who, "post", `${PATH}/done`, { on: year("2010"), draftId: randomUUID(), ...body });
const add = (body: object, who = me) =>
  send(who, "post", PATH, { name: "Zebra scan", draftId: randomUUID(), ...body });
const entries = () =>
  owner.auditEntry.findMany({
    where: { targetUserId: me.userId },
    orderBy: { createdAt: "asc" },
  });
const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe("suggestions", () => {
  it("come from the health answers, with their source and why", async () => {
    const answers = { organs: { state: "answered", value: ["breasts"] } };
    await send(me, "patch", "/health-profile", { answers }).expect(200);
    const all = await list();
    expect(all).toMatchObject({ suggestions: "shown", hasUnreviewed: true });
    expect(find(all, "mammogram")).toMatchObject({
      status: "due",
      done: [],
      sources: [{ url: "https://doi.org/10.1001/jama.2024.5534" }],
    });
    expect(find(all, "mammogram").reasons.map(({ fact, outcome }) => [fact, outcome])).toEqual([
      ["age", "yes"],
      ["female_at_birth", "yes"],
      ["breasts", "yes"],
    ]);
    expect(find(all, "cervical").status).toBe("not_applicable");
    expect(find(all, "lung").status).toBe("needs_info");
  });

  it("change with a relative's cancer, without saying whose or which", async () => {
    const entry = { relative: "mother", condition: "colorectal" };
    await send(me, "post", "/family-history", entry).expect(201);
    const { status, reasons } = find(await list(), "colorectal");
    expect([status, reasons]).toEqual(["discuss", [{ fact: "cancer_history", outcome: "ask" }]]);
  });

  it("are not there outside the US, but what the person saved is", async () => {
    await done({ checkup: "colorectal" }).expect(201);
    await setUser({ country: "FR" });
    const all = await list();
    expect(all).toMatchObject({ suggestions: "other_country", hasUnreviewed: false });
    expect(all.checkups).toMatchObject([{ id: "colorectal", status: "no_schedule", sources: [] }]);
    // Nothing new can be said about a suggestion that they don't see.
    await done({ checkup: "dental" }).expect(404);
    await add({}).expect(201);
  });

  it("are not there in the public version while no doctor has reviewed them", async () => {
    await app.close();
    process.env.TESTERS_ONLY = "0";
    app = await createTestApp(db);
    try {
      expect(await list()).toEqual({
        suggestions: "not_reviewed",
        hasUnreviewed: false,
        sexualHealth: { isOn: false, isSexuallyActive: null, hasHigherChance: null },
        checkups: [],
      });
      await done({ checkup: "colorectal" }).expect(404);
      expect((await add({}).expect(201)).body.checkups).toHaveLength(1);
    } finally {
      await app.close();
      process.env.TESTERS_ONLY = "1";
      app = await createTestApp(db);
    }
  });
});

describe("a date on which one was done", () => {
  it("is saved as far as it is known, and removed again", async () => {
    const body = { checkup: "colorectal", on: year("2024"), test: "colonoscopy" };
    const saved = find((await done(body).expect(201)).body, "colorectal");
    expect(saved).toMatchObject({
      status: "up_to_date",
      next: "2034-01-01",
      done: [{ on: { value: "2024", precision: "year" }, test: "colonoscopy" }],
    });
    const path = `${PATH}/done/${saved.done[0]?.id}`;
    const after = (await send(me, "delete", path).expect(200)).body;
    expect(find(after, "colorectal")).toMatchObject({ status: "due", done: [] });
    await send(me, "delete", path).expect(404);
  });

  it("is saved once, also if the form is sent again", async () => {
    const body = { checkup: "dental", draftId: randomUUID() };
    await done(body).expect(201);
    expect(find((await done(body).expect(201)).body, "dental").done).toHaveLength(1);
    await done({ ...body, on: year("2011") }).expect(409, { error: "already_saved" });
    await done({ ...body, checkup: "eye_exam" }).expect(409, { error: "already_saved" });
  });

  it("doesn't drop a next date that is new when the form is sent again", async () => {
    const body = { checkup: "dental", draftId: randomUUID() };
    await done(body).expect(201);
    const nextOn = inDays(400);
    await done({ ...body, nextOn }).expect(409, { error: "already_saved" });
    expect(find(await list(), "dental")).toMatchObject({ ownNextOn: null, done: [{}] });

    const all = { checkup: "eye_exam", nextOn, draftId: randomUUID() };
    await done(all).expect(201);
    expect(find((await done(all).expect(201)).body, "eye_exam")).toMatchObject({
      ownNextOn: nextOn,
      done: [{}],
    });
    await done({ ...all, nextOn: inDays(500) }).expect(409, { error: "already_saved" });
  });

  it("can have the next one from their doctor", async () => {
    const nextOn = inDays(400);
    const { body } = await done({ checkup: "dental", nextOn }).expect(201);
    expect(find(body, "dental")).toMatchObject({ next: nextOn, nextFrom: "own_date" });
  });

  it("keeps the doctor's date where it is a day later than in the saved time zone", async () => {
    // 12 hours behind and 14 ahead, so it is always another day there.
    await setUser({ timezone: "Etc/GMT+12" });
    const day = new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
    const nextOn = inDays(400);
    const on = { value: day, precision: "day" };
    const { body } = await done({ checkup: "dental", on, nextOn }).expect(201);
    expect(find(body, "dental")).toMatchObject({ next: nextOn, nextFrom: "own_date" });
  });

  it("can't be in the future or before their birth, nor have another checkup's test", async () => {
    await done({ checkup: "dental", on: year("2999") }).expect(422, { error: "future" });
    const day = { value: inDays(3), precision: "day" };
    await done({ checkup: "dental", on: day }).expect(422, { error: "future" });
    await done({ checkup: "dental", on: year("1969") }).expect(422, { error: "before_birth" });
    await done({ checkup: "dental", on: year("1970") }).expect(201);
    await done({ checkup: "cervical", test: "fit" }).expect(422, { error: "wrong_test" });
    await done({ checkup: "dental", nextOn: "2020-01-01" }).expect(422, { error: "past" });
    for (const body of [
      { checkup: "zebra" },
      { checkup: "dental", on: { value: "2020-02-30", precision: "day" } },
      { checkup: "dental", draftId: undefined },
      { checkup: "dental", userId: me.userId },
    ]) {
      await done(body).expect(400);
    }
    expect(await owner.checkupDone.count({ where: { userId: me.userId } })).toBe(1);
  });
});

describe("what their doctor told them", () => {
  const change = (body: object) => send(me, "patch", PATH, { checkup: "dental", ...body });

  it("goes before the rule, and can be taken back", async () => {
    await done({ checkup: "dental", on: year("2024") }).expect(201);
    const { body } = await change({ intervalMonths: 6 }).expect(200);
    expect(find(body, "dental")).toMatchObject({
      next: "2024-07-01",
      nextFrom: "own_interval",
      ownIntervalMonths: 6,
    });
    const taken = (await change({ intervalMonths: null }).expect(200)).body;
    expect(find(taken, "dental")).toMatchObject({ next: "2025-01-01", nextFrom: "rule" });
    for (const intervalMonths of [0, 241, 1.5]) await change({ intervalMonths }).expect(400);
  });

  it("changes only what is sent", async () => {
    const nextOn = inDays(30);
    await change({ nextOn }).expect(200);
    const { body } = await change({ isHidden: true }).expect(200);
    expect(find(body, "dental")).toMatchObject({ isHidden: true, ownNextOn: nextOn });
  });
});

describe("one that they added", () => {
  it("is in the list until they delete it, with its dates", async () => {
    const draftId = randomUUID();
    const body = { name: "  Zebra scan ", intervalMonths: 12, draftId };
    const [checkup] = ((await add(body).expect(201)).body as Checkups).checkups.slice(-1);
    expect(checkup).toMatchObject({ name: "Zebra scan", section: "own", status: "due" });
    await add(body).expect(201);
    await add({ ...body, name: "Another" }).expect(409, { error: "already_saved" });
    expect(await owner.checkup.count({ where: { userId: me.userId } })).toBe(1);

    await done({ checkup: checkup?.id }).expect(201);
    await send(me, "delete", `${PATH}/${checkup?.id}`).expect(200);
    expect(await owner.checkupDone.count({ where: { userId: me.userId } })).toBe(0);
    for (const name of ["", " ", "\u200b", "a".repeat(101)]) await add({ name }).expect(400);
  });
});

describe("sexual health", () => {
  const choose = (body: object) => send(me, "patch", `${PATH}/choices`, body);
  const sexual = ({ checkups }: Checkups) => checkups.filter(({ section }) => section === "sexual");

  it("is shown only after they choose it, and hidden again without losing anything", async () => {
    expect(sexual(await list())).toEqual([]);
    const on = (await choose({ isOn: true }).expect(200)).body;
    expect(find(on, "hiv")).toMatchObject({ status: "due", isSensitive: true });
    expect(find(on, "syphilis").status).toBe("needs_info");
    const answered = (await choose({ hasHigherChance: true }).expect(200)).body;
    expect(find(answered, "syphilis").status).toBe("discuss");
    await done({ checkup: "hiv" }).expect(201);
    expect(sexual((await choose({ isOn: false }).expect(200)).body)).toEqual([]);
    expect(find((await choose({ isOn: true }).expect(200)).body, "hiv").done).toHaveLength(1);
  });
});

describe("privacy", () => {
  it("shows another signed-in person nothing, and lets them change nothing", async () => {
    const { checkups } = (await add({}).expect(201)).body as Checkups;
    const own = checkups.at(-1)?.id;
    const saved = find((await done({ checkup: "dental" }).expect(201)).body, "dental").done[0]?.id;
    await send(me, "patch", `${PATH}/choices`, { isOn: true }).expect(200);

    const other = await createUser(db, `other-${people}@example.com`);
    await setUser({ country: "US", dateOfBirth: new Date("1970-01-01") }, other);
    const theirs = await list(other);
    expect(JSON.stringify(theirs)).not.toContain("Zebra");
    expect(theirs.sexualHealth.isOn).toBe(false);
    expect(find(theirs, "dental").done).toEqual([]);

    await send(other, "delete", `${PATH}/done/${saved}`).expect(404);
    await send(other, "delete", `${PATH}/${own}`).expect(404);
    await send(other, "patch", PATH, { checkup: own, isHidden: true }).expect(404);
    await done({ checkup: own }, other).expect(404);
    const mine = await list();
    expect(mine.checkups.at(-1)).toMatchObject({ id: own, isHidden: false, done: [] });
    expect(find(mine, "dental").done).toHaveLength(1);
  });

  it("lets nobody put a date on another person's checkup, not even in the database", async () => {
    const other = await createUser(db, `owner-${people}@example.com`);
    const { id } = await owner.checkup.create({ data: { userId: other.userId, name: "Theirs" } });
    const row = { userId: me.userId, checkupId: id, doneOn: "2020", draftId: randomUUID() };
    await expect(owner.checkupDone.create({ data: row })).rejects.toThrow(/foreign key/i);
  });

  it("needs a sign-in", async () => {
    await send({ ...me, bearer: "wrong" }, "get", PATH).expect(401);
  });

  it("writes the same audit entry whatever was changed", async () => {
    await send(me, "patch", `${PATH}/choices`, { isOn: true }).expect(200);
    await done({ checkup: "hiv" }).expect(201);
    await add({}).expect(201);
    await list();
    const all = await entries();
    const changes = all.filter(({ eventType }) => eventType === "record.updated");
    expect(changes).toHaveLength(3);
    for (const { subjectId, metadata } of changes) {
      expect([subjectId, metadata]).toEqual([me.userId, { kind: "checkups" }]);
    }
    expect(all.at(-1)).toMatchObject({ eventType: "record.read", metadata: { kind: "checkups" } });
    expect(JSON.stringify(all)).not.toMatch(/hiv|zebra|sexual/i);
  });
});
