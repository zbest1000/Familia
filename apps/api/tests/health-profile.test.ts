// The health questions over HTTP: what is saved, what may stand beside what, and what never
// leaves the answers.

import { randomUUID } from "node:crypto";

import { isCurrent, MOST_FAMILY_HISTORY } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { UserDbService } from "../src/common/user-db.service";
import {
  HealthProfileService,
  type ImportedAnswer,
} from "../src/health-profile/health-profile.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { FOR_GOOD, importRecord, KINDS, type Kind, sender, type TestUser } from "./support/records";

import type { HealthAnswersInput } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const PROFILE = "/health-profile";
const FAMILY = "/family-history";
const DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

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

beforeEach(async () => {
  people += 1;
  me = await createUser(db, `person-${people}@example.com`);
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const read = async (who = me) => (await send(who, "get", PROFILE).expect(200)).body;
const save = (body: object, who = me) => send(who, "patch", PROFILE, body);
const answer = (answers: object) => save({ answers });
const answered = <T>(value: T) => ({ state: "answered", value });
const typed = (value: number, unit: string) => ({ state: "answered", typed: { value, unit } });
const entries = (who = me) =>
  owner.auditEntry.findMany({
    where: { targetUserId: who.userId },
    orderBy: { createdAt: "asc" },
  });

const VALUES: [string, unknown][] = [
  ["organs", ["cervix", "ovaries"]],
  ["organs", []],
  ["noAllergies", true],
  ["noMedications", true],
  ["noConditions", true],
  ["familyHistoryNone", true],
  ["smoking", { status: "never" }],
  ["smoking", { status: "current", perDay: 10, years: "unknown" }],
  [
    "smoking",
    { status: "former", perDay: "declined", stopped: { value: "2019", precision: "year" } },
  ],
  ["hadCancer", { had: true, which: ["Zebraoma", "Ring-tailed lemuroma"] }],
  ["hadCancer", { had: true, which: "unknown" }],
  ["hadCancer", { had: false }],
  ["riskGene", { has: true, which: { name: "ZEBRA1" } }],
  ["riskGene", { has: true, which: "declined" }],
  ["riskGene", { has: true, which: { name: "declined" } }], // typed, so it is a name
  ["riskGene", { has: false }],
];

describe("a page that was opened before", () => {
  const never = answered({ status: "never" });
  const smoked = answered({ status: "former", years: 5 });

  it("replaces no answer that it hasn't seen, and says so", async () => {
    const organs = answered(["ovaries"]);
    const since = { organs: null };
    await save({ answers: { organs }, since }).expect(200);
    const all = answered(["cervix", "uterus", "ovaries", "breasts"]);
    await save({
      answers: { organs: all, weightKg: typed(70, "kg") },
      since: { ...since, weightKg: null },
    }).expect(409, { error: "changed_since" });
    const { answers } = await read();
    expect(answers.organs).toMatchObject(organs);
    expect(answers).not.toHaveProperty("weightKg");

    await save({ answers: { organs: all }, since: { organs: answers.organs.at } }).expect(200);
    await save({ clear: ["organs"], since }).expect(409, { error: "changed_since" });
    expect((await read()).answers.organs).toMatchObject(all);
  });

  it("can send the same again, because an answer can be lost", async () => {
    const since = { smoking: null };
    await save({ answers: { smoking: smoked }, since }).expect(200);
    await save({ answers: { smoking: smoked }, since }).expect(200);
    const { at } = (await read()).answers.smoking;
    await save({ clear: ["smoking"], since: { smoking: at } }).expect(200);
    await save({ clear: ["smoking"], since: { smoking: at } }).expect(200);
    await save({ answers: { smoking: never }, since: { smoking: at } }).expect(409);
  });

  it("does the same for sex at birth, which has no date", async () => {
    const female = { sexAtBirth: answered("female") };
    const unknown = { sexAtBirth: { state: "unknown" } };
    await save({ answers: female, since: { sexAtBirth: null } }).expect(200);
    await save({ answers: female, since: { sexAtBirth: null } }).expect(200);
    await save({ answers: unknown, since: { sexAtBirth: null } }).expect(409, {
      error: "changed_since",
    });
    await save({ clear: ["sexAtBirth"], since: { sexAtBirth: "male" } }).expect(409);
    expect((await read()).answers).toEqual(female);
    await save({ answers: unknown, since: { sexAtBirth: "female" } }).expect(200);
    await save({ clear: ["sexAtBirth"], since: { sexAtBirth: "unknown" } }).expect(200);
    await save({ clear: ["sexAtBirth"], since: { sexAtBirth: "unknown" } }).expect(200);
    expect((await read()).answers).toEqual({});
  });

  it("wins at most once of several at the same moment", async () => {
    const values = [never, smoked, { state: "unknown" }];
    const sent = await Promise.all(
      values.map((smoking) => save({ answers: { smoking }, since: { smoking: null } })),
    );
    expect(sent.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
  });

  it("names only questions", async () => {
    await save({ seen: 1, since: { shoeSize: null } }).expect(400);
  });
});

describe("smoking", () => {
  // As the API counts: in places 14 hours ahead the new year has begun already.
  const thisYear = new Date(Date.now() + 14 * 3_600_000).getUTCFullYear();
  const born = async (date: string) =>
    owner.user.update({
      where: { id: me.userId },
      data: { dateOfBirth: new Date(date) },
    });
  const former = (more: object) => answer({ smoking: answered({ status: "former", ...more }) });
  const stopped = (value: string, precision: string) => former({ stopped: { value, precision } });

  it("can't be longer than the person has lived, or have ended before", async () => {
    await born(`${thisYear - 40}-01-01`);
    await former({ years: 41 }).expect(422, { error: "impossible" });
    await answer({ smoking: answered({ status: "current", years: 90 }) }).expect(422);
    await stopped(`${thisYear - 41}`, "year").expect(422, { error: "impossible" });
    expect((await read()).answers).not.toHaveProperty("smoking");
    // What is only unlikely is theirs to know.
    await former({ years: 40 }).expect(200);
    await stopped(`${thisYear - 40}`, "year").expect(200);
    await stopped(`${thisYear - 40}-01`, "month").expect(200);
    await stopped(`${thisYear - 40}-01-01`, "day").expect(200);
  });

  it("is not imported either if it can't be", async () => {
    await born(`${thisYear - 40}-01-01`);
    const smoking = { state: "answered", value: { status: "current", years: 41 } } as const;
    expect(
      await app
        .get(HealthProfileService)
        .importAnswers([{ answers: { smoking }, at: "2024-05-04T10:00:00.000Z" }], {
          userId: me.userId,
          clientIp: null,
        }),
    ).toEqual({ saved: [], skipped: [{ key: "smoking", reason: "impossible" }] });
  });
});

describe("an answer", () => {
  it("is missing until there is one", async () => {
    expect(await read()).toEqual({
      profileId: me.profileId,
      answers: {},
      familyHistory: [],
      seenScreens: [],
      promptDismissedAt: null,
      endedAnswers: [],
    });
  });

  it.each(VALUES)("%s keeps %j", async (key, value) => {
    const { body } = await answer({ [key]: answered(value) }).expect(200);
    expect(body.answers).toEqual({
      [key]: { ...answered(value), at: expect.stringMatching(DATE) },
    });
    expect(await read()).toEqual(body);
  });

  it.each([
    ["heightCm", 70, "in", 177.8],
    ["heightCm", 177.8, "cm", 177.8],
    ["weightKg", 154.3, "lb", 69.99],
    ["weightKg", 70.25, "kg", 70.25],
  ])("%s keeps %d %s as typed", async (key, value, unit, metric) => {
    await answer({ [key]: typed(value, unit) }).expect(200);
    expect((await read()).answers).toEqual({
      [key]: { ...typed(value, unit), value: metric, at: expect.stringMatching(DATE) },
    });
  });

  it.each([
    "organs",
    "heightCm",
    "weightKg",
    "noAllergies",
    "noMedications",
    "noConditions",
    "smoking",
    "hadCancer",
    "riskGene",
    "familyHistoryNone",
  ])("%s tells unknown, declined and not answered apart", async (key) => {
    for (const state of ["unknown", "declined"]) {
      await answer({ [key]: { state } }).expect(200);
      const at = expect.stringMatching(DATE);
      expect((await read()).answers).toEqual({ [key]: { state, at } });
    }
    await save({ clear: [key] }).expect(200);
    expect((await read()).answers).toEqual({});
  });

  it("about sex at birth is on the account, and nowhere else", async () => {
    for (const [given, saved] of [
      [answered("intersex"), "intersex"],
      [{ state: "unknown" }, "unknown"],
      [{ state: "declined" }, "prefer_not_to_say"],
    ] as const) {
      await answer({ sexAtBirth: given, smoking: { state: "unknown" } }).expect(200);
      expect((await read()).answers.sexAtBirth).toEqual(given);
      expect((await send(me, "get", "/users/me").expect(200)).body.sexAtBirth).toBe(saved);
      const row = await owner.healthProfile.findUniqueOrThrow({
        where: { profileId: me.profileId },
      });
      expect(Object.keys(row.answers as object)).toEqual(["smoking"]);
    }
    await save({ clear: ["sexAtBirth"] }).expect(200);
    expect((await read()).answers).not.toHaveProperty("sexAtBirth");
    expect((await send(me, "get", "/users/me").expect(200)).body.sexAtBirth).toBeNull();
    await expect(
      owner.healthProfile.update({
        where: { profileId: me.profileId },
        data: { answers: { sexAtBirth: { state: "unknown" } } },
      }),
    ).rejects.toThrow("HealthProfile_answers_check");
  });

  it("does no harm when it is sent again", async () => {
    const answers = { smoking: answered({ status: "never" }), sexAtBirth: { state: "unknown" } };
    const first = (await answer(answers).expect(200)).body;
    const again = (await answer(answers).expect(200)).body;
    const at = expect.any(String);
    expect(again).toEqual({
      ...first,
      answers: { ...first.answers, smoking: { ...first.answers.smoking, at } },
    });
    await save({ clear: ["smoking"] }).expect(200);
    const cleared = await read();
    await save({ clear: ["smoking", "organs"] }).expect(200);
    expect(await read()).toEqual(cleared);
  });

  it("is saved with the others of the request, or none of them is", async () => {
    await send(me, "post", "/health/allergies", {
      allergen: "Zebra",
      allergyType: "food",
      status: "active",
    }).expect(201);
    await answer({
      smoking: { state: "unknown" },
      sexAtBirth: { state: "unknown" },
      noAllergies: answered(true),
    }).expect(409, { error: "has_records" });
    expect((await read()).answers).toEqual({});
  });
});

describe("two tabs", () => {
  it("don't undo each other, also at the same moment", async () => {
    const answers: Record<string, object> = {
      organs: { state: "unknown" },
      heightCm: { state: "declined" },
      weightKg: { state: "unknown" },
      smoking: { state: "declined" },
      hadCancer: { state: "unknown" },
      riskGene: { state: "declined" },
      sexAtBirth: { state: "unknown" },
    };
    await Promise.all([
      ...Object.entries(answers).map(([key, value]) => answer({ [key]: value }).expect(200)),
      ...[1, 2, 3, 4].map((seen) => save({ seen }).expect(200)),
      save({ dismissPrompt: true }).expect(200),
    ]);
    const body = await read();
    expect(body.answers).toMatchObject(answers);
    expect(body.seenScreens).toEqual([1, 2, 3, 4]);
    expect(body.promptDismissedAt).toMatch(DATE);
  });

  it("can both change sex at birth and the account", async () => {
    await Promise.all(
      Array.from({ length: 4 }, (_, i) => [
        answer({ sexAtBirth: answered(i % 2 ? "female" : "male") }).expect(200),
        send(me, "patch", "/account", { firstName: `Ada${i}` }).expect(204),
      ]).flat(),
    );
    expect((await read()).answers.sexAtBirth.state).toBe("answered");
  });
});

// No route offers this yet.
describe("answers from an import", () => {
  const [old, newer] = ["2020-01-01T00:00:00.000Z", "2021-01-01T00:00:00.000Z"];
  const never = { smoking: answered({ status: "never" }) } as HealthAnswersInput;
  const declined: HealthAnswersInput = { smoking: { state: "declined" } };
  const take = (...from: ImportedAnswer[]) =>
    app.get(HealthProfileService).importAnswers(from, { userId: me.userId, clientIp: null });
  const smoking = async () => (await read()).answers.smoking;
  const late = (key: string, reason: string) => ({ saved: [], skipped: [{ key, reason }] });

  it("keep their own date, and never replace a newer one, in any order", async () => {
    expect(await take({ answers: never, at: old })).toEqual({ saved: ["smoking"], skipped: [] });
    expect(await smoking()).toEqual({ ...never.smoking, at: old });
    await take({ answers: declined, at: newer }, { answers: never, at: old });
    expect(await smoking()).toEqual({ state: "declined", at: newer });
    expect(await take({ answers: never, at: old })).toEqual(late("smoking", "older"));
    expect(await take({ answers: never, at: newer })).toEqual(late("smoking", "older"));
    // What the person says today is newer.
    await answer({ smoking: { state: "unknown" } }).expect(200);
    await take({ answers: never, at: newer });
    expect(await smoking()).toMatchObject({ state: "unknown" });
  });

  it("compare the time, and not how it is written", async () => {
    await take({ answers: never, at: "2021-01-01T00:00:00+02:00" }); // still 2020 in UTC
    await take({ answers: declined, at: "2020-12-31T23:00:00Z" });
    expect(await smoking()).toMatchObject({ state: "declined" });
  });

  it("are left out and named if they have no date, or one that has not been", async () => {
    await answer(never).expect(200);
    const before = await smoking();
    const inAMinute = new Date(Date.now() + 60_000).toISOString();
    const inTwoDays = new Date(Date.now() + 48 * 3_600_000).toISOString().slice(0, 10);
    for (const at of ["2999-01-01T00:00:00Z", inAMinute, inTwoDays]) {
      expect(await take({ answers: declined, at })).toEqual(late("smoking", "future"));
    }
    for (const at of [null, "not a date", "1", "2020-02-30", "2020-1-1", "2020-05", "2020"]) {
      expect(await take({ answers: declined, at })).toEqual(late("smoking", "no_date"));
    }
    expect(await smoking()).toEqual(before);
  });

  it("keep a day as a day, and lose to what was typed on that day anywhere", async () => {
    await take({ answers: never, at: "2020-05-04" });
    expect(await smoking()).toEqual({ ...never.smoking, at: "2020-05-04" });
    for (const at of ["2020-05-03", "2020-05-04"]) {
      expect(await take({ answers: declined, at })).toEqual(late("smoking", "older"));
    }
    await take({ answers: declined, at: "2020-05-05" });
    expect(await smoking()).toEqual({ state: "declined", at: "2020-05-05" });

    await answer(never).expect(200);
    const typedAt = Date.parse((await smoking()).at);
    // Where it is already tomorrow, that day can be the same.
    for (const hours of [0, 10]) {
      const at = new Date(typedAt + hours * 3_600_000).toISOString().slice(0, 10);
      expect(await take({ answers: declined, at })).toEqual(late("smoking", "unclear"));
    }
    expect(await smoking()).toMatchObject({ state: "answered" });
  });

  it("compare a day with a time by when the day began and ended anywhere", async () => {
    const from = "2020-05-04T12:00:00.000Z";
    await take({ answers: never, at: from });
    for (const at of ["2020-05-04", "2020-05-05"]) {
      expect(await take({ answers: declined, at })).toEqual(late("smoking", "unclear"));
    }
    // It ended at that very moment, in the last place on earth.
    expect(await take({ answers: declined, at: "2020-05-03" })).toEqual(late("smoking", "older"));
    expect((await take({ answers: declined, at: "2020-05-06" })).saved).toEqual(["smoking"]);
    const during = await take({ answers: never, at: "2020-05-07T11:00:00Z" });
    expect(during).toEqual(late("smoking", "unclear"));
    const before = await take({ answers: never, at: "2020-05-05T09:00:00Z" });
    expect(before).toEqual(late("smoking", "older"));
    expect((await take({ answers: never, at: "2020-05-07T13:00:00Z" })).saved).toHaveLength(1);
  });

  it("keep the decimals that they come with, which nobody can type", async () => {
    const answers = { heightCm: typed(111.506, "cm"), weightKg: typed(44.123456, "lb") } as never;
    await answer(answers).expect(400);
    const inRange = { ...(answers as object), weightKg: typed(144.123456, "lb") } as never;
    expect((await take({ answers: inRange, at: "1999-07-02" })).skipped).toEqual([]);
    expect((await read()).answers).toEqual({
      heightCm: { ...typed(111.506, "cm"), value: 111.506, at: "1999-07-02" },
      weightKg: { ...typed(144.123456, "lb"), value: 65.37, at: "1999-07-02" },
    });
    await expect(take({ answers, at: old })).rejects.toThrow(); // too light
  });

  it("don't contradict a record, and leave the others of the import alone", async () => {
    const allergy = { allergen: "Zebra", allergyType: "food", status: "active" };
    await send(me, "post", "/health/allergies", allergy).expect(201);
    const answers = { ...never, noAllergies: answered(true) } as HealthAnswersInput;
    expect(await take({ answers, at: old })).toEqual({
      saved: ["smoking"],
      skipped: [{ key: "noAllergies", reason: "has_records" }],
    });
    const wrong = { smoking: answered({ status: "zebra" }) } as never;
    await expect(take({ answers: wrong, at: old })).rejects.toThrow();
  });

  it("are one entry in the audit trail, and none if nothing was saved", async () => {
    await take({ answers: { ...never, hadCancer: { state: "unknown" } }, at: old });
    await take({ answers: never, at: old });
    expect((await entries()).map((e) => e.metadata)).toEqual([{ kind: "health_profile" }]);
  });
});

describe("the screens and the prompt", () => {
  it("are remembered once, without an entry in the audit trail", async () => {
    await save({ seen: 3 }).expect(200);
    await save({ seen: 1 }).expect(200);
    await save({ seen: 3 }).expect(200);
    const { promptDismissedAt } = (await save({ dismissPrompt: true }).expect(200)).body;
    await save({ dismissPrompt: true }).expect(200);
    expect(await read()).toMatchObject({ seenScreens: [1, 3], promptDismissedAt });
    expect((await entries()).map((e) => e.eventType)).toEqual(["record.read"]);
  });
});

describe("what is refused", () => {
  it.each([
    { seen: 0 },
    { seen: 8 },
    { dismissPrompt: false },
    { clear: ["zebra"] },
    { endedSeen: ["smoking"] },
    { at: "2020-01-01T00:00:00Z" },
    { seenScreens: [1] },
    { answers: { smoking: { state: "unknown" } }, clear: ["smoking"] },
    { answers: { heightCm: { ...typed(180, "cm"), value: 10 } } },
    { answers: { heightCm: typed(700, "cm") } },
    { answers: { noAllergies: answered(false) } },
    { answers: { smoking: { state: "unknown", at: "2020-01-01T00:00:00Z" } } },
  ])("%j", async (body) => {
    expect((await save(body).expect(400)).body.error).toBe("validation_error");
    expect((await read()).answers).toEqual({});
  });

  it("does not repeat what was typed", async () => {
    const which = `Zebraoma${"x".repeat(200)}`;
    for (const answers of [
      { hadCancer: answered({ had: true, which: [which] }) },
      { hadCancer: answered({ had: which }) },
      { hadCancer: { state: which } },
      { riskGene: answered({ has: false, which }) },
      { smoking: answered({ status: which }) },
    ]) {
      expect((await answer(answers).expect(400)).text).not.toContain("Zebraoma");
    }
    const { text } = await send(me, "post", FAMILY, { relative: which, condition: which });
    expect(text).not.toContain("Zebraoma");
  });
});

// ─── "I have none", and records ──────────────────────────────────────────

const kindOf = (kind: Kind["kind"]) => KINDS.find((k) => k.kind === kind) as Kind;
const NONE = [
  ["noAllergies", kindOf("allergy")],
  ["noMedications", kindOf("medication")],
  ["noConditions", kindOf("condition")],
] as const;
/** Deletes all records of this kind, whoever they belong to. */
const forget = ({ kind }: Kind) =>
  (Reflect.get(owner, kind) as typeof owner.condition).deleteMany();
const saysNone = async () => Object.keys((await read()).answers);

describe.each(NONE)("%s", (key, kind) => {
  const record = { ...kind.least, [kind.name]: "Zebra" };
  const none = { [key]: answered(true) };

  it("is refused beside a current record, in every state", async () => {
    const { id } = (await send(me, "post", kind.path, record).expect(201)).body;
    for (const state of [answered(true), { state: "unknown" }, { state: "declined" }]) {
      await answer({ [key]: state }).expect(409, { error: "has_records" });
    }
    await send(me, "patch", `${kind.path}/${id}`, {
      status: kind.kind === "medication" ? "stopped" : "resolved",
    }).expect(200);
    await answer(none).expect(200);
  });

  it("ends when a record is added, and only that one", async () => {
    await answer({ ...none, familyHistoryNone: answered(true) }).expect(200);
    const { body } = await send(me, "post", kind.path, record).expect(201);
    expect(body.endedAnswers).toEqual([key]);
    expect(await saysNone()).toEqual(["familyHistoryNone"]);
    // They were told already, and the next one ends nothing.
    expect((await read()).endedAnswers).toEqual([]);
    const next = (await send(me, "post", kind.path, record).expect(201)).body;
    expect(next).not.toHaveProperty("endedAnswers");
  });

  it("ends when a record is changed back to current, and not when a past one is added", async () => {
    const past = kind.kind === "medication" ? "stopped" : "resolved";
    const { id } = (await send(me, "post", kind.path, { ...record, status: past }).expect(201))
      .body;
    await answer(none).expect(200);
    await send(me, "patch", `${kind.path}/${id}`, { notes: "Zebra" }).expect(200);
    expect(await saysNone()).toEqual([key]);
    const back = await send(me, "patch", `${kind.path}/${id}`, { status: "active" }).expect(200);
    expect(back.body.endedAnswers).toEqual([key]);
    expect(await saysNone()).toEqual([]);
  });

  it("ends when a record is imported, also one that nobody has checked", async () => {
    for (const source of ["fhir_import", "ocr_extracted_pending"]) {
      await forget(kind);
      await answer(none).expect(200);
      await importRecord(owner, me, kind, { source });
      expect(await saysNone()).toEqual([]);
      // Nobody told them, so it stays until they have seen it. Another record doesn't take it away.
      const { body } = await send(me, "post", kind.path, record).expect(201);
      expect(body).not.toHaveProperty("endedAnswers");
      expect((await read()).endedAnswers).toEqual([key]);
      const seen = await save({ endedSeen: [key] }).expect(200);
      expect(seen.body.endedAnswers).toEqual([]);
    }
    // Answering again does the same.
    await forget(kind);
    await answer(none).expect(200);
    const imported = await importRecord(owner, me, kind);
    expect((await read()).endedAnswers).toEqual([key]);
    await send(me, "delete", `${kind.path}/${imported}${FOR_GOOD}`).expect(200);
    expect((await answer(none).expect(200)).body.endedAnswers).toEqual([]);
  });

  it("is not ended by someone else's record", async () => {
    const other = await createUser(db, `other-${people}@example.com`);
    await answer(none).expect(200);
    await send(other, "post", kind.path, record).expect(201);
    expect(await saysNone()).toEqual([key]);
  });

  it("can't be saved another way either", async () => {
    await importRecord(owner, me, kind);
    const at = new Date().toISOString();
    const data = { profileId: me.profileId, answers: { [key]: { ...answered(true), at } } };
    await expect(owner.healthProfile.create({ data })).rejects.toThrow("contradicts a record");
  });

  // Each order, held open until the other one waits, and then many at once.
  it("never stays beside a record that is saved at the same moment", async () => {
    const users = app.get(UserDbService);
    const add = () => send(me, "post", kind.path, record);

    // The record first: the statement waits, and is then refused.
    let refused: Promise<{ status: number }> | undefined;
    await owner.$transaction(async (tx) => {
      const data = { userId: me.userId, profileId: me.profileId, source: "manual", ...record };
      await (Reflect.get(tx, kind.kind) as typeof tx.condition).create({ data } as never);
      refused = answer(none).then((res) => res);
      await waitUntilBlocked(owner, 1);
    });
    expect((await refused)?.status).toBe(409);
    await forget(kind);

    // The statement first: the record waits, and then ends it.
    let added: Promise<{ status: number }> | undefined;
    await answer({ [key]: { state: "unknown" } }).expect(200);
    await users.run(me.userId, async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Profile" WHERE id = ${me.profileId} FOR NO KEY UPDATE`;
      const at = new Date().toISOString();
      const answers = { [key]: { ...answered(true), at } };
      await tx.healthProfile.update({ where: { profileId: me.profileId }, data: { answers } });
      added = add().then((res) => res);
      await waitUntilBlocked(owner, 1);
    });
    expect((await added)?.status).toBe(201);
    expect(await saysNone()).toEqual([]);

    for (let round = 0; round < 5; round += 1) {
      const who = await createUser(db, `race-${people}-${round}@example.com`);
      const results = await Promise.all([
        save({ answers: none }, who),
        send(who, "post", kind.path, record),
        save({ answers: none }, who),
      ]);
      expect(results[1].status).toBe(201);
      for (const at of [0, 2]) expect([200, 409]).toContain(results.at(at)?.status);
      expect((await read(who)).answers).toEqual({});
    }
  });
});

it("decides what is current by the same rule in the database and in the code", async () => {
  const statuses = ["active", "inactive", "resolved", "in_remission", "unknown"];
  statuses.push("paused", "completed", "stopped", "not_a_status");
  const verifications = ["unconfirmed", "provisional", "differential", "confirmed", "refuted"];
  verifications.push("entered_in_error", "unknown");
  for (const status of statuses) {
    for (const verificationStatus of [undefined, ...verifications]) {
      const [row] = await owner.$queryRaw<{ counts: boolean }[]>`
        SELECT app.is_against_none(${status}, ${verificationStatus ?? null}) AS counts`;
      expect(row?.counts, `${status}, ${verificationStatus}`).toBe(
        isCurrent({ status, verificationStatus }),
      );
    }
  }
});

it("makes no condition of an answer about cancer or a gene", async () => {
  await answer({
    hadCancer: answered({ had: true, which: ["Zebraoma"] }),
    riskGene: answered({ has: true, which: { name: "ZEBRA1" } }),
    noConditions: answered(true),
  }).expect(200);
  await send(me, "post", FAMILY, { relative: "mother", condition: "breast" }).expect(201);
  expect(await owner.condition.count({ where: { userId: me.userId } })).toBe(0);
  expect((await read()).answers.noConditions.value).toBe(true);
});

// ─── Family history ──────────────────────────────────────────────────────

describe("family history", () => {
  const entry = { relative: "sister", condition: "ovarian" };

  it("is added, changed and deleted, with each kind of age", async () => {
    for (const ageAtDiagnosis of [52, "unknown", "declined", null]) {
      const { body } = await send(me, "post", FAMILY, { ...entry, ageAtDiagnosis }).expect(201);
      expect(body).toEqual({
        ...entry,
        ageAtDiagnosis,
        id: expect.any(String),
        profileId: me.profileId,
        createdAt: expect.stringMatching(DATE),
        updatedAt: expect.stringMatching(DATE),
      });
    }
    const { familyHistory } = await read();
    expect(familyHistory.map((e: { ageAtDiagnosis: unknown }) => e.ageAtDiagnosis)).toEqual([
      52,
      "unknown",
      "declined",
      null,
    ]);
    const one = `${FAMILY}/${familyHistory[0].id}`;
    const change = async (body: object) => (await send(me, "patch", one, body).expect(200)).body;
    expect(await change({ relative: "mother" })).toMatchObject({
      relative: "mother",
      condition: "ovarian",
      ageAtDiagnosis: 52,
    });
    expect((await change({ ageAtDiagnosis: "declined" })).ageAtDiagnosis).toBe("declined");
    expect((await change({ ageAtDiagnosis: 40 })).ageAtDiagnosis).toBe(40);
    expect((await change({ ageAtDiagnosis: null })).ageAtDiagnosis).toBeNull();

    await send(me, "delete", one).expect(200, { ok: true });
    await send(me, "delete", one).expect(404);
    await send(me, "patch", one, { relative: "son" }).expect(404);
    expect((await read()).familyHistory).toHaveLength(3);
  });

  it("adds an entry once, however often it is sent", async () => {
    const body = { ...entry, draftId: randomUUID() };
    const sent = await Promise.all([1, 2, 3].map(() => send(me, "post", FAMILY, body).expect(201)));
    expect(new Set(sent.map((res) => res.body.id)).size).toBe(1);
    // Changed elsewhere since: what is there now stays, and is the answer.
    const { id } = sent[0]?.body as { id: string };
    const changed = await send(me, "patch", `${FAMILY}/${id}`, { relative: "brother" });
    expect((await send(me, "post", FAMILY, body).expect(201)).body).toEqual(changed.body);
    expect((await read()).familyHistory).toEqual([changed.body]);
    // The same ID from somebody else is another entry.
    const other = await createUser(db, `drafts-${people}@example.com`);
    await send(other, "post", FAMILY, body).expect(201);
    expect((await read(other)).familyHistory).toMatchObject([entry]);
  });

  it("stays deleted when it is sent again", async () => {
    const body = { ...entry, draftId: randomUUID() };
    const { id } = (await send(me, "post", FAMILY, body).expect(201)).body;
    await Promise.all([
      send(me, "delete", `${FAMILY}/${id}`).expect(200),
      send(me, "post", FAMILY, body),
    ]);
    await send(me, "post", FAMILY, body).expect(409, { error: "draft_used" });
    expect((await read()).familyHistory).toEqual([]);
    // What is remembered is the number, and nothing of what it was for.
    const { profileId } = me;
    const row = await owner.healthProfile.findUniqueOrThrow({ where: { profileId } });
    expect(row).toMatchObject({ answers: {}, endedAnswers: [] });
    expect(row.usedDrafts).toEqual([body.draftId, expect.stringMatching(/^[0-9a-f-]{36}$/)]);
    expect(JSON.stringify(await read())).not.toContain(body.draftId);
  });

  it("remembers one number for each change in the audit trail, whatever it was", async () => {
    const isEven = async () => {
      const { profileId } = me;
      const row = await owner.healthProfile.findUniqueOrThrow({ where: { profileId } });
      const changes = (await entries()).filter((e) => e.eventType === "record.updated");
      expect(row.usedDrafts).toHaveLength(changes.length);
      expect(new Set(row.usedDrafts).size).toBe(changes.length);
      return changes.length;
    };
    const { id } = (await send(me, "post", FAMILY, entry).expect(201)).body; // no draftId
    expect(await isEven()).toBe(1);
    await send(me, "post", FAMILY, { ...entry, draftId: randomUUID() }).expect(201);
    expect(await isEven()).toBe(2);
    await send(me, "patch", `${FAMILY}/${id}`, { ageAtDiagnosis: 41 }).expect(200);
    await send(me, "patch", `${FAMILY}/${id}`, { ageAtDiagnosis: 41 }).expect(200);
    expect(await isEven()).toBe(3);
    await send(me, "delete", `${FAMILY}/${id}`).expect(200);
    expect(await isEven()).toBe(4);
    await answer({ smoking: { state: "unknown" } }).expect(200);
    await answer({ sexAtBirth: { state: "unknown" } }).expect(200);
    await save({ clear: ["smoking", "sexAtBirth"] }).expect(200);
    await save({ seen: 1 }).expect(200);
    expect(await isEven()).toBe(7);
  });

  it("stands beside 'I don't know' about the others, which is another answer than about all", async () => {
    const others = async () => (await read()).answers.familyHistoryNone?.state;
    for (const state of ["unknown", "declined"]) {
      await answer({ familyHistoryNone: { state } }).expect(200);
      const { body } = await send(me, "post", FAMILY, entry).expect(201);
      expect(body).not.toHaveProperty("endedAnswers");
      // It was about all of them. Nobody has said it about the others.
      expect(await others()).toBeUndefined();
      await answer({ familyHistoryNone: { state } }).expect(200);
      const { id } = (await send(me, "post", FAMILY, entry).expect(201)).body;
      expect(await others()).toBe(state);
      await answer({ familyHistoryNone: answered(true) }).expect(409, { error: "has_records" });
      await send(me, "delete", `${FAMILY}/${id}`).expect(200);
      expect(await others()).toBe(state);
      // Nor about all of them, once the last one is gone.
      await send(me, "delete", `${FAMILY}/${body.id}`).expect(200);
      expect(await others()).toBeUndefined();
    }
  });

  it("ends the answer that there is none, and refuses it", async () => {
    await answer({ familyHistoryNone: answered(true), noAllergies: answered(true) }).expect(200);
    const { id, endedAnswers } = (await send(me, "post", FAMILY, entry).expect(201)).body;
    expect(endedAnswers).toEqual(["familyHistoryNone"]);
    expect((await read()).endedAnswers).toEqual([]);
    expect(await saysNone()).toEqual(["noAllergies"]);
    await answer({ familyHistoryNone: answered(true) }).expect(409, { error: "has_records" });
    await send(me, "delete", `${FAMILY}/${id}`).expect(200);
    await answer({ familyHistoryNone: answered(true) }).expect(200);

    const race = await Promise.all([
      send(me, "post", FAMILY, entry),
      answer({ familyHistoryNone: answered(true) }),
    ]);
    expect(race[0].status).toBe(201);
    expect(await saysNone()).toEqual(["noAllergies"]);
  });

  it("has a limit, also for requests at the same moment", async () => {
    await owner.familyHistoryEntry.createMany({
      data: Array.from({ length: MOST_FAMILY_HISTORY - 1 }, () => ({
        ...entry,
        profileId: me.profileId,
      })),
    });
    const statuses = (await Promise.all([1, 2, 3].map(() => send(me, "post", FAMILY, entry)))).map(
      ({ status }) => status,
    );
    expect(statuses.sort()).toEqual([201, 409, 409]);
    await send(me, "post", FAMILY, entry).expect(409, { error: "too_many_entries" });
  });

  it.each([
    { relative: "cousin" },
    { condition: "lung" },
    { ageAtDiagnosis: 0 },
    { ageAtDiagnosis: 121 },
    { name: "Ada" },
  ])("refuses %j", async (wrong) => {
    await send(me, "post", FAMILY, { ...entry, ...wrong }).expect(400);
  });
});

// ─── Who, and what is left behind ────────────────────────────────────────

const ROUTES = [
  ["get", PROFILE],
  ["patch", PROFILE],
  ["post", FAMILY],
  ["patch", `${FAMILY}/${randomUUID()}`],
  ["delete", `${FAMILY}/${randomUUID()}`],
] as const;

it("closes with the agreement about health data, and keeps what was said", async () => {
  await answer({ smoking: { state: "declined" } }).expect(200);
  await send(me, "delete", "/account/consents/health_data").expect(204);
  for (const [method, path] of ROUTES) {
    const { body } = await send(me, method, path, method === "get" ? undefined : {}).expect(403);
    expect(body).toEqual({ error: "account_not_ready", state: "consent_withdrawn" });
  }
  expect(await owner.healthProfile.count({ where: { profileId: me.profileId } })).toBe(1);
});

it("is closed for an account that isn't ready, also if that ended a moment ago", async () => {
  await owner.user.update({ where: { id: me.userId }, data: { country: null } });
  for (const [method, path] of ROUTES) {
    await send(me, method, path, method === "get" ? undefined : {}).expect(403);
  }
  const users = app.get(UserDbService);
  await expect(users.runWithAccount(me.userId, async () => "saved")).rejects.toMatchObject({
    status: 403,
  });
});

it("says in the audit trail that something changed, and not what", async () => {
  await answer({
    sexAtBirth: answered("intersex"),
    hadCancer: answered({ had: true, which: ["Zebraoma"] }),
    noAllergies: answered(true),
  }).expect(200);
  const body = { relative: "mother", condition: "breast", ageAtDiagnosis: 41 };
  const { id } = (await send(me, "post", FAMILY, body).expect(201)).body;
  await send(me, "patch", `${FAMILY}/${id}`, { ageAtDiagnosis: 42 }).expect(200);
  await send(me, "delete", `${FAMILY}/${id}`).expect(200);
  await save({ clear: ["hadCancer"] }).expect(200);
  await save({ clear: ["hadCancer"] }).expect(200); // changes nothing
  await read();

  const written = (await entries()).map((e) => [e.eventType, e.subjectId, e.metadata]);
  const answers = { kind: "health_profile" };
  expect(written).toEqual([
    ["record.updated", me.profileId, answers],
    // One about a relative looks like any other: that there is one says that there was a cancer.
    ["record.updated", me.profileId, answers],
    ["record.updated", me.profileId, answers],
    ["record.updated", me.profileId, answers],
    ["record.updated", me.profileId, answers],
    ["record.read", me.userId, answers],
  ]);
});

it("shows nobody in the activity log that a relative had cancer", async () => {
  const withoutIds = async (who: TestUser) =>
    (await entries(who)).map(({ eventId: _event, createdAt: _at, ...entry }) =>
      JSON.parse(
        JSON.stringify(entry).replaceAll(who.userId, "me").replaceAll(who.profileId, "mine"),
      ),
    );
  // One adds, changes and deletes an entry, and the other answers another question thrice.
  const other = await createUser(db, `log-${people}@example.com`);
  const draftId = randomUUID();
  const body = { relative: "mother", condition: "breast", draftId };
  const { id } = (await send(me, "post", FAMILY, body).expect(201)).body;
  await send(me, "post", FAMILY, body).expect(201); // changes nothing
  await send(me, "patch", `${FAMILY}/${id}`, { ageAtDiagnosis: 42 }).expect(200);
  await send(me, "delete", `${FAMILY}/${id}`).expect(200);
  await send(me, "post", FAMILY, body).expect(409);
  for (const state of ["unknown", "declined", "unknown"]) {
    await save({ answers: { smoking: { state } } }, other).expect(200);
  }
  expect(await withoutIds(me)).toEqual(await withoutIds(other));
  expect((await send(me, "get", "/audit").expect(200)).text).not.toMatch(/family_history|breast/);
});

it("does not say in the audit trail that a record ended an answer", async () => {
  await answer({ noAllergies: answered(true) }).expect(200);
  const before = (await entries()).length;
  const allergy = { allergen: "Zebra", allergyType: "food", status: "active" };
  const { id } = (await send(me, "post", "/health/allergies", allergy).expect(201)).body;
  const added = (await entries()).slice(before);
  expect(added.map((e) => [e.eventType, e.subjectId])).toEqual([["record.created", id]]);
  await send(me, "delete", `/health/allergies/${id}${FOR_GOOD}`).expect(200);
  // Deleting the allergy doesn't bring the statement back.
  expect(await saysNone()).toEqual([]);
});

it("lets the app change what was said, and nothing else of the two tables", async () => {
  const rows = await owner.$queryRaw<{ table: string; columns: string[] }[]>`
    SELECT c.relname AS table, array_agg(a.attname::text ORDER BY a.attname) AS columns
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0
    WHERE c.relname IN ('HealthProfile', 'FamilyHistoryEntry')
      AND has_column_privilege('familia_app', c.oid, a.attnum, 'UPDATE')
    GROUP BY c.relname ORDER BY c.relname`;
  expect(rows).toEqual([
    {
      table: "FamilyHistoryEntry",
      columns: ["ageAtDiagnosis", "ageNotGiven", "condition", "relative", "updatedAt"],
    },
    {
      table: "HealthProfile",
      columns: [
        ...["answers", "endedAnswers", "promptDismissedAt", "seenScreens", "updatedAt"],
        "usedDrafts",
      ],
    },
  ]);
});
