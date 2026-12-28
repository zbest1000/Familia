// Finishing an account that exists already, changing it, and agreeing to our texts or
// taking that back.

import { LEGAL } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { fhirRegion } from "../src/health-records/fhir-region";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { textOfPdf } from "./support/pdf";
import { DETAILS, type SignInFlow, signInFlow } from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

const originalEnv = { ...process.env };
const SETUP = { ...DETAILS, firstName: undefined };
const BORN = new Date("1980-02-03");

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: "1", OPEN_COUNTRIES: "US,IE" });
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  flow = signInFlow(app, ses);
});

afterEach(() => vi.useRealTimers());

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = { ...originalEnv };
});

let people = 0;
type Person = { userId: string; bearer: string };

/** Someone with a finished account, apart from what is given. */
async function person(data: Prisma.UserUpdateInput = {}, agreed = true): Promise<Person> {
  const { userId, bearer } = await createUser(db, `person${++people}@example.com`);
  await owner.user.update({ where: { id: userId }, data });
  if (!agreed) await owner.consentRecord.deleteMany({ where: { userId } });
  return { userId, bearer };
}
/** From before anyone was asked for a country or an agreement. */
const oldAccount = (data: Prisma.UserUpdateInput = {}) =>
  person({ dateOfBirth: null, country: null, ...data }, false);

type Method = "get" | "post" | "patch" | "delete";
const send = (me: Person, method: Method, path: string, body?: object) =>
  flow.send(method, path, { bearer: me.bearer }).send(body);
const setUp = (me: Person, changes: object = {}) =>
  send(me, "post", "/account/setup", { ...SETUP, ...changes });
const change = (me: Person, body: object) => send(me, "patch", "/account", body);
const agree = (
  me: Person,
  kind: keyof typeof LEGAL | "marketing",
  version = LEGAL[kind === "marketing" ? "terms" : kind].version,
) => send(me, "post", "/account/consents", { kind, version });
const withdraw = (me: Person) => send(me, "delete", "/account/consents/health_data");
const stateOf = async (me: Person) =>
  (await send(me, "get", "/users/me").expect(200)).body.accountState as string;

const stored = ({ userId }: Person) =>
  owner.user.findUniqueOrThrow({
    where: { id: userId },
    include: { ownedProfiles: true, consentRecords: { orderBy: { acceptedAt: "asc" } } },
  });
const events = async ({ userId }: Person, eventType = { startsWith: "" }) => {
  const where = { targetUserId: userId, eventType };
  const log = await owner.auditEntry.findMany({ where, orderBy: { createdAt: "asc" } });
  return log.map((entry) => [entry.eventType, entry.metadata]);
};
const notReady = (state: string) => ({ error: "account_not_ready", state });

describe("finishing an account", () => {
  it("saves the details and agreements, and opens it", async () => {
    const me = await oldAccount();
    await setUp(me, { country: "IE", lastName: "Example", timezone: "Europe/Dublin" }).expect(204);
    expect(await stored(me)).toMatchObject({
      firstName: "Test",
      lastName: "Example",
      dateOfBirth: BORN,
      country: "IE",
      preferredUnits: "metric",
      timezone: "Europe/Dublin",
      ownedProfiles: [{ displayName: "Test Example", dateOfBirth: BORN }],
    });
    expect((await stored(me)).consentRecords.map((c) => c.kind).sort()).toEqual([
      "health_data",
      "terms",
    ]);
    expect(await stateOf(me)).toBe("ready");
    const [[, changed] = [], ...more] = await events(me, { startsWith: "account." });
    expect(more).toEqual([]);
    expect((changed as { fields: string[] }).fields.sort()).toEqual([
      "country",
      "dateOfBirth",
      "lastName",
      "preferredUnits",
      "timezone",
    ]);
    expect(await events(me, { startsWith: "consent." })).toEqual(
      expect.arrayContaining([
        ["consent.accepted", { kind: "terms", version: LEGAL.terms.version }],
        ["consent.accepted", { kind: "health_data", version: LEGAL.health_data.version }],
      ]),
    );
    await setUp(me).expect(409, { error: "already_set_up" });
  });

  it("takes out a last name with null, and leaves it alone without one", async () => {
    const [kept, taken] = [
      await oldAccount({ lastName: "Old" }),
      await oldAccount({ lastName: "Old" }),
    ];
    await setUp(kept).expect(204);
    await setUp(taken, { lastName: null }).expect(204);
    expect((await stored(kept)).lastName).toBe("Old");
    expect(await stored(taken)).toMatchObject({
      lastName: null,
      ownedProfiles: [{ displayName: "Test" }],
    });
  });

  it.each([
    ["adults_only", "under_18", { dateOfBirth: "2015-08-09" }],
    ["country_closed", "country_closed", { country: "FR" }],
  ])("%s restricts it, and keeps no birth date", async (error, restrictedReason, wrong) => {
    const me = await oldAccount({ dateOfBirth: BORN });
    const where = { ownerUserId: me.userId };
    await owner.profile.updateMany({ where, data: { dateOfBirth: BORN } });
    await setUp(me, { firstName: "Zebra", ...wrong }).expect(403, { error });
    expect(await stored(me)).toMatchObject({
      firstName: "Test",
      dateOfBirth: null,
      country: null,
      restrictedReason,
      ownedProfiles: [{ displayName: "Test", dateOfBirth: null }],
      consentRecords: [],
    });
    expect(await events(me)).toEqual([["account.restricted", {}]]);

    // There is no way back in the app.
    await setUp(me).expect(403, notReady("restricted"));
    await agree(me, "health_data").expect(403, notReady("restricted"));
    await change(me, { dateOfBirth: "1980-02-03" }).expect(403, notReady("restricted"));
  });

  it("does not ask again whether the country is open once it was finished", async () => {
    // Moved to a closed country, and then there was a new text.
    const me = await person({ country: "DE", preferredUnits: "imperial" }, false);
    expect(await stateOf(me)).toBe("needs_consent");
    await setUp(me, { country: "DE" }).expect(204);
    expect(await stored(me)).toMatchObject({ country: "DE", preferredUnits: "imperial" });
    expect(await stateOf(me)).toBe("ready");
  });

  it("saves nothing when a text has changed or something is missing", async () => {
    const me = await oldAccount();
    const accept = { ...DETAILS.accept, terms: "2020-01-01" };
    await setUp(me, { accept }).expect(409, { error: "text_changed" });
    await setUp(me, { country: undefined }).expect(400);
    await setUp(me, { dateOfBirth: undefined }).expect(400);
    await setUp(me, { accept: { terms: DETAILS.accept.terms } }).expect(400);
    expect(await stored(me)).toMatchObject({
      dateOfBirth: null,
      country: null,
      consentRecords: [],
    });
    expect(await events(me)).toEqual([]);
  });

  it("happens once when it is sent twice at the same time", async () => {
    for (let round = 0; round < 5; round++) {
      const me = await oldAccount();
      const responses = await Promise.all([setUp(me), setUp(me)]);
      expect(responses.map((r) => r.status).sort()).toEqual([204, 409]);
      expect((await stored(me)).consentRecords).toHaveLength(2);
      expect(await events(me)).toHaveLength(3);
    }
  });
});

describe("changing an account", () => {
  it("reaches the profile, and no profile of someone else in the family", async () => {
    const me = await person({ timezone: "America/New_York" });
    const child = { kind: "minor", ownerUserId: me.userId, displayName: "Kid" };
    await owner.profile.create({ data: child });
    const changes = {
      lastName: "Example",
      sexAtBirth: "female",
      genderIdentity: "woman",
      timezone: "Europe/Dublin",
    };
    await change(me, { ...changes, firstName: " Grace ", dateOfBirth: "1975-12-31" }).expect(204);
    const born = new Date("1975-12-31");
    const user = await stored(me);
    expect(user).toMatchObject({ ...changes, firstName: "Grace", dateOfBirth: born });
    expect(user.ownedProfiles).toHaveLength(2);
    expect(user.ownedProfiles.find((p) => p.kind === "self")).toMatchObject({
      displayName: "Grace Example",
      dateOfBirth: born,
    });
    expect(user.ownedProfiles.find((p) => p.kind === "minor")).toMatchObject({
      displayName: "Kid",
      dateOfBirth: null,
    });
  });

  it("reaches the summary for a doctor", async () => {
    const me = await person();
    await change(me, { firstName: "Grace", dateOfBirth: "1975-12-31" }).expect(204);
    const pdf = await send(me, "post", "/exports/doctor-packet", {}).responseType("blob");
    const text = await textOfPdf(pdf.body as Buffer);
    expect(text).toContain("Grace");
    expect(text).toContain("Date of birth: December 31, 1975");
    expect(text).not.toMatch(/Test|1980/);
  });

  it("logs the names of the fields that changed, and nothing else", async () => {
    const me = await person();
    await change(me, { firstName: "Zebra", country: "US", preferredUnits: "metric" }).expect(204);
    expect(await events(me)).toEqual([
      ["account.details_changed", { fields: ["firstName", "preferredUnits"] }],
    ]);
    await change(me, { firstName: "Zebra" }).expect(204);
    await change(me, {}).expect(204);
    expect(await events(me)).toHaveLength(1);
  });

  it("takes an answer back", async () => {
    const me = await person({ lastName: "Example", sexAtBirth: "male", genderIdentity: "man" });
    const none = { lastName: null, sexAtBirth: null, genderIdentity: null };
    await change(me, none).expect(204);
    expect(await stored(me)).toMatchObject({ ...none, ownedProfiles: [{ displayName: "Test" }] });
  });

  it("keeps not answered and rather not say apart, for sex at birth and gender", async () => {
    const me = await person();
    const about = async () => {
      const { sexAtBirth, genderIdentity, genderDeclined } = await stored(me);
      const { body } = await send(me, "get", "/users/me").expect(200);
      expect(body).toMatchObject({ sexAtBirth, genderIdentity, genderDeclined });
      return [sexAtBirth, genderIdentity, genderDeclined];
    };
    expect(await about()).toEqual([null, null, false]);
    await change(me, { sexAtBirth: "prefer_not_to_say", genderDeclined: true }).expect(204);
    expect(await about()).toEqual(["prefer_not_to_say", null, true]);
    // Text is another answer, and declining takes the text away.
    await change(me, { genderIdentity: "woman" }).expect(204);
    expect(await about()).toEqual(["prefer_not_to_say", "woman", false]);
    await change(me, { genderDeclined: true }).expect(204);
    expect(await about()).toEqual(["prefer_not_to_say", null, true]);
    await change(me, { sexAtBirth: null, genderIdentity: null }).expect(204);
    expect(await about()).toEqual([null, null, true]);
    await change(me, { genderDeclined: false }).expect(204);
    expect(await about()).toEqual([null, null, false]);
  });

  it("does not log which answer was given about gender", async () => {
    const me = await person();
    await change(me, { genderDeclined: true }).expect(204);
    await change(me, { genderIdentity: "woman" }).expect(204);
    const changed = ["account.details_changed", { fields: ["genderIdentity"] }];
    expect(await events(me)).toEqual([changed, changed]);
  });

  it("can't hold a gender and rather not say at once", async () => {
    const me = await person({ genderIdentity: "woman" });
    const where = { id: me.userId };
    await expect(owner.user.update({ where, data: { genderDeclined: true } })).rejects.toThrow(
      "User_genderDeclined_check",
    );
  });

  it("lets people move to any country, with the units they have", async () => {
    const me = await person();
    await change(me, { country: "DE" }).expect(204);
    expect(await stored(me)).toMatchObject({ country: "DE", preferredUnits: "imperial" });
    expect(await stateOf(me)).toBe("ready");
  });

  it("refuses a birth date under 18, and changes nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-06-15T03:00:00Z") });
    const me = await person({ timezone: "America/Los_Angeles" });
    const before = await stored(me);
    // It is still the 14th there.
    const young = { firstName: "Zebra", dateOfBirth: "2009-06-15" };
    await change(me, young).expect(422, { error: "adults_only" });
    expect(await stored(me)).toEqual(before);
    expect(await events(me)).toEqual([]);
    expect(await stateOf(me)).toBe("ready");
    await change(me, { dateOfBirth: "2009-06-14" }).expect(204);
  });

  it.each([
    { firstName: null },
    { firstName: "\u200b" },
    { lastName: "" },
    { dateOfBirth: null },
    { dateOfBirth: "2023-02-29" },
    { country: null },
    { country: "XX" },
    { preferredUnits: "stones" },
    { sexAtBirth: "x" },
    { genderIdentity: " " },
    { genderDeclined: null },
    { genderIdentity: "woman", genderDeclined: true },
    { timezone: "Mars/Olympus" },
    { timezone: "+23:59" },
    { timezone: "-05" },
  ])("refuses %j", async (body) => {
    await change(await person(), body).expect(400);
  });

  it("does not take what is not the person's to change", async () => {
    const me = await person();
    const before = await stored(me);
    const others = { email: "x@example.com", restrictedReason: "under_18", id: "x" };
    await change(me, others).expect(204);
    expect(await stored(me)).toEqual(before);
  });

  it("does not save something that arrives while the person withdraws", async () => {
    const me = await person();
    let late: Promise<{ status: number; body: unknown }> | undefined;
    await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "User" WHERE id = ${me.userId} FOR UPDATE`;
      late = change(me, { firstName: "Late" }).then(({ status, body }) => ({ status, body }));
      await waitUntilBlocked(owner, 1);
      const where = { userId: me.userId, kind: "health_data" };
      await tx.consentRecord.updateMany({ where, data: { withdrawnAt: new Date() } });
    });
    expect(await late).toEqual({ status: 403, body: notReady("consent_withdrawn") });
    expect((await stored(me)).firstName).toBe("Test");
  });
});

describe("agreements", () => {
  it("can be withdrawn and given again", async () => {
    const me = await person();
    const { version } = LEGAL.health_data;
    await send(me, "post", "/health/conditions", { name: "Asthma", status: "active" }).expect(201);
    for (let i = 0; i < 2; i++) await withdraw(me).expect(204);
    expect(await stateOf(me)).toBe("consent_withdrawn");
    await send(me, "get", "/health/conditions").expect(403, notReady("consent_withdrawn"));
    await change(me, { firstName: "X" }).expect(403, notReady("consent_withdrawn"));
    await setUp(me).expect(403, notReady("consent_withdrawn"));

    for (let i = 0; i < 2; i++) await agree(me, "health_data", version).expect(204);
    expect(await stateOf(me)).toBe("ready");
    const { body } = await send(me, "get", "/health/conditions").expect(200);
    expect(body).toHaveLength(1);

    const log = await events(me);
    expect(log.filter(([type]) => /^consent\.(accepted|withdrawn)$/.test(String(type)))).toEqual([
      ["consent.withdrawn", { kind: "health_data", version }],
      ["consent.accepted", { kind: "health_data", version }],
    ]);
    const { consentRecords } = await stored(me);
    expect(consentRecords.filter((c) => c.kind === "health_data")).toMatchObject([
      { withdrawnAt: expect.any(Date) },
      { withdrawnAt: null },
    ]);
  });

  it("are only to the newest text", async () => {
    const me = await person();
    await agree(me, "terms", "2020-01-01").expect(409, { error: "text_changed" });
    expect((await stored(me)).consentRecords).toHaveLength(2);
  });

  it("are not taken here for families, which ask for it themselves, or for anything else", async () => {
    const me = await person();
    for (const kind of ["family_name_age", "marketing"] as const) {
      await agree(me, kind).expect(400);
    }
    await send(me, "delete", "/account/consents/terms").expect(404);
    expect((await stored(me)).consentRecords).toHaveLength(2);
  });

  it("wait for the details, which say whether the person may agree", async () => {
    const me = await oldAccount();
    await agree(me, "terms").expect(403, notReady("needs_details"));
    expect((await stored(me)).consentRecords).toEqual([]);
  });

  it("can be given one by one, and withdrawn while one is missing", async () => {
    const me = await person({}, false);
    await agree(me, "health_data").expect(204);
    expect(await stateOf(me)).toBe("needs_consent");
    await withdraw(me).expect(204);
    await agree(me, "terms").expect(204);
    expect(await stateOf(me)).toBe("consent_withdrawn");
  });

  // Each one adds a row, which every later request reads.
  it("cannot be given and withdrawn without end", async () => {
    const me = await person();
    const from = (method: "post" | "delete", path: string) =>
      request(app.getHttpServer())
        [method](path)
        .set({ Authorization: `Bearer ${me.bearer}`, "X-Forwarded-For": "192.0.2.80" });
    const last = { post: 0, delete: 0 };
    for (let i = 0; i < 11; i++) {
      last.post = (await from("post", "/account/consents").send({})).status;
      last.delete = (await from("delete", "/account/consents/health_data")).status;
    }
    expect(last).toEqual({ post: 429, delete: 429 });
  });
});

it("uses the FHIR rules of the person's country", () => {
  expect(fhirRegion("US")).toBe("us");
  expect(fhirRegion("DE")).toBe("international");
});
