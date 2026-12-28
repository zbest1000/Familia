// Signing up in a browser: the email first, then the details and agreements. Only then
// is there an account, and someone who can't have one leaves nothing behind.

import { createHash } from "node:crypto";

import { LEGAL } from "@familia/copy";
import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { EMAIL_GUESSES_COUNT_FOR_MS } from "../src/auth/otp.service";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import {
  cookiesOf,
  DETAILS,
  FROM_PAGE,
  sessionCookie,
  type SignInFlow,
  signInFlow,
  signupCookie,
} from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";

const PATH = "/web/auth/signup";
const COOKIE = "__Host-signup";
const MINUTE = 60_000;
const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: "1", OPEN_COUNTRIES: "US,DE" });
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

const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");
let people = 0;
const newEmail = () => `new${++people}@example.com`;

const confirm = (body: object) =>
  flow.send("post", `${PATH}/confirm`, undefined, FROM_PAGE).send(body);
const complete = (token: string, changes: object = {}) =>
  flow
    .signingUp("post", `${PATH}/complete`, token)
    .send({ ...DETAILS, email: flow.addressOf(token), ...changes });
const pending = (token: string) => flow.signingUp("get", PATH, token);
const confirmations = (email: string) =>
  owner.authChallenge.findMany({ where: { email, purpose: "signup_confirmed" } });

/** The sign-up cookie as this response leaves it: its value, and for how many seconds. */
function signupCookieIn(res: request.Response): { value: string; maxAge: number } | null {
  const found = cookiesOf(res).filter((c) => c.startsWith(`${COOKIE}=`));
  expect(found.length).toBeLessThan(2);
  if (!found[0]) return null;
  const [pair = "", ...attributes] = found[0].split("; ");
  const others = attributes.filter((a) => !/^(Max-Age|Expires)=/.test(a)).sort();
  expect(others).toEqual(["HttpOnly", "Path=/", "SameSite=Lax", "Secure"]);
  const maxAge = Number(attributes.find((a) => a.startsWith("Max-Age="))?.slice(8));
  return { value: pair.slice(COOKIE.length + 1), maxAge };
}
const CLEARED = { value: "", maxAge: 0 };

/** Every row of every table that has this text in it, with the name of its table. */
async function rowsWith(text: string): Promise<[string, object][]> {
  const found: [string, object][] = [];
  for (const model of Object.values(Prisma.ModelName)) {
    const name = `${model[0]?.toLowerCase()}${model.slice(1)}` as "session";
    // eslint-disable-next-line security/detect-object-injection -- from the schema
    const rows: object[] = await owner[name].findMany();
    for (const row of rows) if (JSON.stringify(row).includes(text)) found.push([model, row]);
  }
  return found;
}

describe("confirming the email", () => {
  it("sets a cookie for 30 minutes, and makes no account", async () => {
    const email = newEmail();
    const res = await confirm(await flow.signupCode(email)).expect(204);
    expect(cookiesOf(res)).toHaveLength(1);
    const token = signupCookie(res);
    expect(signupCookieIn(res)).toEqual({ value: token, maxAge: 30 * 60 });
    expect(Buffer.from(token, "base64url")).toHaveLength(32);

    const [stored, ...more] = await confirmations(email);
    expect(more).toEqual([]);
    expect(stored?.codeHash).toBe(sha256(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(await owner.user.count({ where: { email } })).toBe(0);
    await pending(token).expect(200, { email });
  });

  it("says that there is an account only after the right code", async () => {
    const [known, unknown] = [newEmail(), newEmail()];
    await createUser(db, known);
    const answers = [];
    for (const email of [known, unknown]) {
      const { challengeId, code } = await flow.signupCode(email);
      const wrong = code === "0000-0000" ? "00000001" : "00000000";
      const res = await confirm({ challengeId, code: wrong }).expect(401);
      expect(cookiesOf(res)).toEqual([]);
      answers.push(res.body);
    }
    expect(answers[0]).toEqual(answers[1]);

    const challenge = await flow.signupCode(known);
    const res = await confirm(challenge).expect(409, { error: "account_exists" });
    expect(cookiesOf(res)).toEqual([]);
    expect(await confirmations(known)).toEqual([]);
    await confirm(challenge).expect(401);
  });

  it("happens once when the code is sent twice at the same time", async () => {
    for (let round = 0; round < 10; round++) {
      const email = newEmail();
      const challenge = await flow.signupCode(email);
      const responses = await Promise.all([confirm(challenge), confirm(challenge)]);
      expect(responses.map((r) => r.status).sort()).toEqual([204, 401]);
      expect(await confirmations(email)).toHaveLength(1);
    }
  });

  it("replaces the one that the browser had", async () => {
    const [first, second] = [newEmail(), newEmail()];
    const earlier = await flow.confirmEmail(first);
    const res = await flow
      .signingUp("post", `${PATH}/confirm`, earlier)
      .send(await flow.signupCode(second))
      .expect(204);
    await pending(signupCookie(res)).expect(200, { email: second });
    await pending(earlier).expect(404);
    expect(await confirmations(first)).toEqual([]);
  });

  it("does not make up for wrong guesses, so codes stay long", async () => {
    const email = newEmail();
    // 30 wrong guesses in the last day.
    await owner.authChallenge.createMany({
      data: Array.from({ length: 6 }, () => ({
        email,
        codeHash: "00".repeat(32),
        purpose: "signin",
        attempts: 5,
        expiresAt: new Date(),
      })),
    });
    const LONG = /^\w{4}-\w{4}-\w{4}$/;
    for (let i = 0; i < 2; i++) {
      const challenge = await flow.signupCode(email);
      expect(challenge.code).toMatch(LONG);
      const token = signupCookie(await confirm(challenge).expect(204));
      await complete(token, { email, dateOfBirth: "2020-01-01" }).expect(403);
    }
    expect((await flow.signupCode(email)).code).toMatch(LONG);
  });
});

describe("a sign-up that has begun", () => {
  it("is not there without exactly one cookie that is known", async () => {
    const token = await flow.confirmEmail(newEmail());
    const none = await flow.send("get", PATH).expect(404, { error: "no_signup" });
    expect(cookiesOf(none)).toEqual([]);
    for (const Cookie of [
      `${COOKIE}=${"A".repeat(43)}`,
      `${COOKIE}=${token}; ${COOKIE}=${token}`,
    ]) {
      const res = await flow.send("get", PATH, undefined, { Cookie }).expect(404);
      expect(signupCookieIn(res)).toEqual(CLEARED);
    }
    // An emailed code has a hash in the same place, but is no confirmation.
    await owner.authChallenge.create({
      data: {
        email: "x@example.com",
        codeHash: sha256("x"),
        purpose: "signup",
        expiresAt: new Date(Date.now() + MINUTE),
      },
    });
    await pending("x").expect(404);
    await pending(token).set("Authorization", "Bearer x").expect(400);
    await pending(token).expect(200);
  });

  it("ends after 30 minutes", async () => {
    const email = newEmail();
    const now = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now });
    const token = await flow.confirmEmail(email);
    vi.setSystemTime(now + 30 * MINUTE - 1);
    await pending(token).expect(200);
    vi.setSystemTime(now + 30 * MINUTE);
    expect(signupCookieIn(await pending(token).expect(404))).toEqual(CLEARED);
    const res = await complete(token).expect(404, { error: "no_signup" });
    expect(signupCookieIn(res)).toEqual(CLEARED);
    expect(await owner.user.count({ where: { email } })).toBe(0);
  });

  it("can be forgotten", async () => {
    const email = newEmail();
    const token = await flow.confirmEmail(email);
    for (let i = 0; i < 2; i++) {
      const res = await flow.signingUp("delete", PATH, token).expect(204);
      expect(signupCookieIn(res)).toEqual(CLEARED);
    }
    expect(await confirmations(email)).toEqual([]);
    await pending(token).expect(404);
    await flow.send("delete", PATH, undefined, FROM_PAGE).expect(204);
  });

  it("is not changed from another site", async () => {
    const token = await flow.confirmEmail(newEmail());
    const evil = { Origin: "https://evil.example" };
    await flow.signingUp("delete", PATH, token, evil).expect(403);
    await flow.signingUp("post", `${PATH}/complete`, token, evil).send(DETAILS).expect(403);
    const challenge = await flow.signupCode(newEmail());
    await flow.signingUp("post", `${PATH}/confirm`, token, evil).send(challenge).expect(403);
    await pending(token).expect(200);
    await confirm(challenge).expect(204);
  });
});

describe("completing it", () => {
  it("makes the account, its profile, both agreements and a session", async () => {
    const email = newEmail();
    const token = await flow.confirmEmail(email);
    const res = await complete(token, {
      firstName: " Ada ",
      lastName: "Example",
      country: "DE",
      timezone: "Europe/Berlin",
    }).expect(201);
    expect(signupCookieIn(res)).toEqual(CLEARED);
    const names = cookiesOf(res).map((c) => c.split("=")[0]);
    expect(names.sort()).toEqual(["__Host-device", "__Host-session", COOKIE]);

    const user = await owner.user.findUniqueOrThrow({
      where: { email },
      include: { ownedProfiles: true, consentRecords: true },
    });
    expect(res.body).toEqual({ userId: user.id });
    expect(user).toMatchObject({
      firstName: "Ada",
      lastName: "Example",
      dateOfBirth: new Date("1980-02-03"),
      country: "DE",
      preferredUnits: "metric",
      timezone: "Europe/Berlin",
      restrictedReason: null,
    });
    expect(user.ownedProfiles).toMatchObject([
      { kind: "self", displayName: "Ada Example", dateOfBirth: new Date("1980-02-03") },
    ]);
    const agreed = user.consentRecords.map(({ kind, version }) => [kind, version]).sort();
    expect(agreed).toEqual([
      ["health_data", LEGAL.health_data.version],
      ["terms", LEGAL.terms.version],
    ]);

    const log = await owner.auditEntry.findMany({ where: { targetUserId: user.id } });
    expect(log.map((e) => e.eventType).sort()).toEqual([
      "auth.signed_in",
      "consent.accepted",
      "consent.accepted",
      "user.created",
    ]);
    const agreements = log.filter((e) => e.eventType === "consent.accepted");
    expect(agreements.map((e) => e.metadata)).toEqual(
      expect.arrayContaining([
        { kind: "terms", version: LEGAL.terms.version },
        { kind: "health_data", version: LEGAL.health_data.version },
      ]),
    );
    expect(JSON.stringify(log)).not.toMatch(/Ada|Example|1980|"DE"|Berlin/);

    const as = { cookie: sessionCookie(res) };
    const me = await flow.send("get", "/users/me", as).expect(200);
    expect(me.body).toMatchObject({ id: user.id, accountState: "ready", country: "DE" });
    await flow
      .send("post", "/health/conditions", as)
      .send({ name: "Asthma", status: "active" })
      .expect(201);

    // It is used up.
    expect(await confirmations(email)).toEqual([]);
    await complete(token).expect(404);
  });

  it("starts with the units that are usual there", async () => {
    const email = newEmail();
    await flow.signUp(email, { country: "US" });
    const user = await owner.user.findUniqueOrThrow({ where: { email } });
    expect(user.preferredUnits).toBe("imperial");
  });

  it("goes on after a mistake, or a text that has changed", async () => {
    const email = newEmail();
    const token = await flow.confirmEmail(email);
    const { terms, health_data } = DETAILS.accept;
    for (const wrong of [
      { firstName: " " },
      { email: undefined },
      { email: "not an address" },
      { dateOfBirth: undefined },
      { dateOfBirth: "2023-02-29" },
      { country: undefined },
      { country: "XX" },
      { accept: undefined },
      { accept: { terms } },
      { accept: { health_data } },
      // Nobody can agree to this before there are families.
      { accept: { terms, health_data, family_name_age: LEGAL.family_name_age.version } },
    ]) {
      const res = await complete(token, wrong);
      expect(res.status, JSON.stringify(wrong)).toBe(400);
    }
    for (const old of [{ terms: "2020-01-01" }, { health_data: "2020-01-01" }]) {
      const res = await complete(token, { accept: { ...DETAILS.accept, ...old } });
      expect([res.status, res.body]).toEqual([409, { error: "text_changed" }]);
      expect(cookiesOf(res)).toEqual([]);
    }
    expect(await owner.user.count({ where: { email } })).toBe(0);
    // A browser can know a time zone that this server does not.
    await complete(token, { timezone: "Mars/Olympus" }).expect(201);
    expect((await owner.user.findUniqueOrThrow({ where: { email } })).timezone).toBeNull();
  });

  // A page shows one address, and another tab has confirmed another one meanwhile.
  it("makes nothing for another address than the page shows, and ends nothing", async () => {
    const [shown, confirmed] = [newEmail(), newEmail()];
    const token = await flow.confirmEmail(confirmed);
    for (const details of [
      {},
      // Nothing here may be judged, because it is about someone else.
      { dateOfBirth: "2015-08-09" },
      { country: "FR" },
      { accept: { ...DETAILS.accept, terms: "2020-01-01" } },
    ]) {
      const res = await complete(token, { email: shown, ...details });
      expect([res.status, res.body]).toEqual([409, { error: "signup_replaced" }]);
      expect(cookiesOf(res)).toEqual([]);
    }
    expect(await owner.user.count({ where: { email: { in: [shown, confirmed] } } })).toBe(0);
    expect(await confirmations(confirmed)).toHaveLength(1);
    await pending(token).expect(200, { email: confirmed });
    // Written in another way, it is still the same address.
    await complete(token, { email: ` ${confirmed.toUpperCase()} ` }).expect(201);
  });

  // At 03:00 in UTC it is still the 14th in Los Angeles. At 11:00 it is already the 16th
  // on Kiritimati.
  it.each([
    ["03:00", "2009-06-15", undefined, 201],
    ["03:00", "2009-06-16", undefined, 403],
    ["03:00", "2009-06-14", "America/Los_Angeles", 201],
    ["03:00", "2009-06-15", "America/Los_Angeles", 403],
    ["11:00", "2009-06-16", "Pacific/Kiritimati", 201],
    ["11:00", "2009-06-17", "Pacific/Kiritimati", 403],
    // Not the name of a place, and nowhere is it that late.
    ["03:00", "2009-06-16", "+23:59", 403],
  ])("at %s, someone born on %s in %s gets %i", async (time, dateOfBirth, timezone, status) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`2027-06-15T${time}:00Z`) });
    const token = await flow.confirmEmail(newEmail());
    await complete(token, { dateOfBirth, timezone }).expect(status);
  });

  it.each([
    ["adults_only", { dateOfBirth: "2015-08-09" }],
    ["country_closed", { country: "FR" }],
    ["adults_only", { dateOfBirth: "2015-08-09", country: "FR" }],
  ])("%s ends it and keeps only the emailed code, for a day: %j", async (error, details) => {
    const email = newEmail();
    const token = await flow.confirmEmail(email);
    expect(await rowsWith(email)).toHaveLength(2); // the code and the confirmation
    const res = await complete(token, { firstName: "Zebra", lastName: "Quagga", ...details });
    expect([res.status, res.body]).toEqual([403, { error }]);
    expect(cookiesOf(res)).toHaveLength(1);
    expect(signupCookieIn(res)).toEqual(CLEARED);

    // Not even with a better answer.
    await complete(token).expect(404);
    await pending(token).expect(404);
    for (const text of ["Zebra", "Quagga", "2015-08-09"]) {
      expect(await rowsWith(text), text).toEqual([]);
    }
    // The code stays while wrong guesses at it count: a refusal must not give new ones.
    const [code, ...others] = await rowsWith(email);
    expect(others).toEqual([]);
    expect(code).toEqual([
      "AuthChallenge",
      expect.objectContaining({ purpose: "signup", consumedAt: expect.any(Date) }),
    ]);
    const old = new Date(Date.now() - EMAIL_GUESSES_COUNT_FOR_MS - 60 * MINUTE);
    await owner.authChallenge.updateMany({ where: { email }, data: { createdAt: old } });
    await app.get(DocumentSweepService, { strict: false }).run();
    expect(await rowsWith(email)).toEqual([]);

    // They can start again, with a new code.
    await flow.signUp(email);
  });

  it("a refusal also ends what other browsers confirmed for that address", async () => {
    const [email, other] = [newEmail(), newEmail()];
    const tokens = [await flow.confirmEmail(email), await flow.confirmEmail(email)];
    const unrelated = await flow.confirmEmail(other);
    await complete(tokens[0] ?? "", { dateOfBirth: "2015-08-09" }).expect(403);
    expect(await confirmations(email)).toEqual([]);
    await complete(tokens[1] ?? "").expect(404, { error: "no_signup" });
    expect(await owner.user.count({ where: { email } })).toBe(0);
    await pending(unrelated).expect(200, { email: other });
  });

  it("a refusal and an account at the same moment: the first one counts", async () => {
    for (let round = 0; round < 20; round++) {
      const email = newEmail();
      const [young = "", adult = ""] = [
        await flow.confirmEmail(email),
        await flow.confirmEmail(email),
      ];
      const send = [
        () => complete(young, { dateOfBirth: "2015-08-09" }).then((r) => r.status),
        () => complete(adult).then((r) => r.status),
      ];
      const [first, second] = round % 2 ? send : send.reverse();
      const statuses = (await Promise.all([first?.(), second?.()])).sort();
      const accounts = await owner.user.count({ where: { email } });
      expect([
        [[403, 404], 0],
        [[201, 409], 1],
      ]).toContainEqual([statuses, accounts]);
      expect(await confirmations(email)).toEqual([]);
    }
  });

  it("makes one account when it is sent twice at the same time", async () => {
    for (let round = 0; round < 10; round++) {
      const email = newEmail();
      const token = await flow.confirmEmail(email);
      const responses = await Promise.all([complete(token), complete(token)]);
      expect(responses.map((r) => r.status).sort()).toEqual([201, 404]);
      const users = await owner.user.findMany({
        where: { email },
        include: { ownedProfiles: true, consentRecords: true, sessions: true },
      });
      expect(users).toHaveLength(1);
      expect(users[0]?.ownedProfiles).toHaveLength(1);
      expect(users[0]?.consentRecords).toHaveLength(2);
      expect(users[0]?.sessions).toHaveLength(1);
    }
  });

  it("makes one account from two browsers that confirmed the same email", async () => {
    for (let round = 0; round < 10; round++) {
      const email = newEmail();
      const tokens = [await flow.confirmEmail(email), await flow.confirmEmail(email.toUpperCase())];
      const responses = await Promise.all(tokens.map((token) => complete(token)));
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      const late = responses.find((r) => r.status === 409);
      expect(late?.body).toEqual({ error: "account_exists" });
      expect(late && signupCookieIn(late)).toEqual(CLEARED);
      expect(await owner.user.count({ where: { email } })).toBe(1);
      expect(await confirmations(email)).toEqual([]);
    }
  });

  it("makes nothing when it fails part way, and can be sent again", async () => {
    const email = newEmail();
    const token = await flow.confirmEmail(email);
    // The account and its profile are written before the audit entries: make those fail.
    await owner.$executeRaw`REVOKE INSERT ON "AuditEntry" FROM familia_system`;
    try {
      await complete(token).expect(500);
    } finally {
      await owner.$executeRaw`GRANT INSERT ON "AuditEntry" TO familia_system`;
    }
    expect(await owner.user.count({ where: { email } })).toBe(0);
    await complete(token).expect(201);
  });
});

describe("when someone else is signed in, in the same browser", () => {
  const both = (session: string, signup: string) => ({
    ...FROM_PAGE,
    Cookie: `__Host-session=${session}; ${COOKIE}=${signup}`,
  });

  it("a new account ends their session, and is not theirs", async () => {
    const bob = newEmail();
    const { userId: bobId } = await createUser(db, bob);
    const { cookie } = await flow.signInOnWeb(bob);
    const token = await flow.confirmEmail(newEmail());
    const res = await flow
      .send("post", `${PATH}/complete`, undefined, both(cookie, token))
      .send({ ...DETAILS, email: flow.addressOf(token) })
      .expect(201);
    expect(res.body.userId).not.toBe(bobId);
    await flow.send("get", "/users/me", { cookie }).expect(401);
    const me = await flow.send("get", "/users/me", { cookie: sessionCookie(res) }).expect(200);
    expect(me.body.id).toBe(res.body.userId);
    const { firstName } = await owner.user.findUniqueOrThrow({ where: { id: bobId } });
    expect(firstName).toBe("Test");
  });

  it("a refusal leaves their session alone", async () => {
    const bob = newEmail();
    await createUser(db, bob);
    const { cookie } = await flow.signInOnWeb(bob);
    const token = await flow.confirmEmail(newEmail());
    await flow
      .send("post", `${PATH}/complete`, undefined, both(cookie, token))
      .send({ ...DETAILS, email: flow.addressOf(token), country: "FR" })
      .expect(403);
    await flow.send("get", "/users/me", { cookie }).expect(200);
  });

  it("signing in forgets a sign-up that another person left", async () => {
    const [bob, ada] = [newEmail(), newEmail()];
    await createUser(db, bob);
    const token = await flow.confirmEmail(ada);
    const res = await flow
      .signingUp("post", "/web/auth/signin/verify", token)
      .send(await flow.emailedCode(bob))
      .expect(200);
    expect(sessionCookie(res)).not.toBe("");
    expect(signupCookieIn(res)).toEqual(CLEARED);
    expect(await confirmations(ada)).toEqual([]);
    await pending(token).expect(404);
  });
});

it("asks for one proof of who it is before it signs anyone in", async () => {
  const bob = newEmail();
  const { userId } = await createUser(db, bob);
  const token = await flow.confirmEmail(newEmail());
  const code = await flow.emailedCode(bob);
  const before = await owner.session.count({ where: { userId } });
  const signIn = () => flow.signingUp("post", "/web/auth/signin/verify", token).send(code);
  await signIn().set("Authorization", "Bearer x").expect(400);
  expect(await owner.session.count({ where: { userId } })).toBe(before);
  await signIn().expect(200); // the code was not used
});

it("asks for that before the second step too", async () => {
  const bob = newEmail();
  const { userId } = await createUser(db, bob);
  const { recoveryCodes } = await flow.turnOn(await flow.signInOnPhone(bob));
  const token = await flow.confirmEmail(newEmail());
  const body = { challengeId: await flow.secondStepId(bob), code: recoveryCodes[0] };
  const before = await owner.session.count({ where: { userId } });
  const finish = () => flow.signingUp("post", "/web/auth/signin/second-step", token).send(body);
  await finish().set("Authorization", "Bearer x").expect(400);
  expect(await owner.session.count({ where: { userId } })).toBe(before);
  await finish().expect(200);
});

it.each(["confirm", "complete"])("limits how often one address can %s", async (step) => {
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const res = await request(app.getHttpServer())
      .post(`${PATH}/${step}`)
      .set({ ...FROM_PAGE, "X-Forwarded-For": "192.0.2.77" })
      .send({});
    statuses.push(res.status);
  }
  expect(statuses).toEqual([...Array(10).fill(400), 429]);
});

it("is not there for phones any more", async () => {
  const body = { ...(await flow.signupCode(newEmail())), ...DETAILS };
  await flow.send("post", "/auth/signup/verify").send(body).expect(404);
});
