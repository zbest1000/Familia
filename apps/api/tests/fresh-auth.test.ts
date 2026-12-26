// Checks of who is asking, before a sensitive action: at most five minutes old.

import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import {
  advanceClock,
  appCode,
  type Credential,
  freezeClock,
  FROM_PAGE,
  type SignInFlow,
  signInFlow,
  STEP_MS,
  wrongAppCodes,
} from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";

const MINUTE = 60_000;
const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;
let people = 0;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: "1" });
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  flow = signInFlow(app, ses);
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = { ...originalEnv };
});

beforeEach(() => {
  freezeClock();
  ses.reply = "ok";
});
afterEach(() => vi.useRealTimers());

async function newPerson() {
  const email = `person${people++}@example.com`;
  const { userId } = await createUser(db, email);
  return { email, userId, session: await flow.signInOnPhone(email) };
}

const refusal = (method: "totp" | "email") => ({ error: "fresh_auth_required", methods: [method] });
const packet = (as: Credential) => flow.send("post", "/exports/doctor-packet", as).send({});
const confirm = (as: Credential, body: object) => flow.send("post", "/auth/fresh", as).send(body);

/** Asks for a code by email, as the session `as`. */
async function askForCode(as: Credential) {
  const res = await flow.send("post", "/auth/fresh/start", as).expect(200);
  return { method: "email", challengeId: res.body.challengeId as string, code: ses.lastCode() };
}

describe("a sensitive action", () => {
  it("works until five minutes after signing in, on phones and on the web", async () => {
    const { email } = await newPerson();
    for (const signIn of [flow.signInOnPhone, flow.signInOnWeb]) {
      const session = await signIn(email);
      advanceClock(5 * MINUTE - 1_000);
      await packet(session).expect(201);
      advanceClock(2_000);
      await packet(session).expect(403, refusal("email"));
    }
  });

  it("is each of these, and nothing happens without the check", async () => {
    const { userId, session } = await newPerson();
    const { secret } = await flow.turnOn(session);
    const before = await owner.recoveryCode.findMany({ where: { userId } });
    advanceClock(5 * MINUTE + 1_000);
    for (const [method, path] of [
      ["post", "/auth/totp/setup"],
      ["post", "/auth/totp/recovery-codes"],
      ["delete", "/auth/totp"],
      ["post", "/exports/doctor-packet"],
    ] as const) {
      const res = await flow.send(method, path, session);
      expect([path, res.status, res.body]).toEqual([path, 403, refusal("totp")]);
    }
    expect(await owner.recoveryCode.findMany({ where: { userId } })).toEqual(before);

    await confirm(session, { method: "totp", code: appCode(secret) }).expect(204);
    advanceClock(5 * MINUTE - 1_000);
    await flow.send("delete", "/auth/totp", session).expect(204);
  });

  it("is refused for a session from before these checks existed", async () => {
    const { userId, session } = await newPerson();
    await owner.session.updateMany({ where: { userId }, data: { freshAuthAt: null } });
    await packet(session).expect(403, refusal("email"));
  });

  it("does not become possible by renewing a phone's session", async () => {
    const { session } = await newPerson();
    const renew = async (refreshToken: string) => {
      const { body } = await flow.send("post", "/auth/refresh").send({ refreshToken }).expect(200);
      return { bearer: body.accessToken as string, refreshToken: body.refreshToken as string };
    };
    advanceClock(4 * MINUTE);
    const renewed = await renew(session.refreshToken);
    await packet(renewed).expect(201);
    advanceClock(MINUTE + 1_000);
    await packet(await renew(renewed.refreshToken)).expect(403);
  });
});

describe("a check by email", () => {
  it("sends a code to the account's address and lasts five minutes, for this session only", async () => {
    const { email, userId } = await newPerson();
    const [web, other] = [await flow.signInOnWeb(email), await flow.signInOnWeb(email)];
    advanceClock(10 * MINUTE);
    const answer = await askForCode(web);
    expect(ses.requests.at(-1)).toMatchObject({
      to: email,
      text: expect.stringContaining("/me/sessions"),
    });
    await packet(web).expect(403);
    await confirm(web, answer).expect(204);
    await packet(other).expect(403);
    advanceClock(5 * MINUTE - 1_000);
    await packet(web).expect(201);
    advanceClock(2_000);
    await packet(web).expect(403);
    const events = await owner.auditEntry.findMany({
      where: { targetUserId: userId, eventType: "auth.identity_confirmed" },
    });
    expect(events.map((e) => e.metadata)).toEqual([{ method: "email" }]);
  });

  it("accepts a code once, also when it arrives twice at the same time", async () => {
    const { session } = await newPerson();
    const answer = await askForCode(session);
    const responses = await Promise.all([confirm(session, answer), confirm(session, answer)]);
    expect(responses.map((r) => r.status).sort()).toEqual([204, 400]);
  });

  it("answers 400 to a wrong code, because the person is still signed in", async () => {
    const { session } = await newPerson();
    advanceClock(6 * MINUTE);
    const { challengeId, code } = await askForCode(session);
    const wrong = code === "0000-0000" ? "00000001" : "00000000";
    for (let i = 0; i < 5; i++) {
      await confirm(session, { method: "email", challengeId, code: wrong }).expect(400, {
        error: "wrong_code",
      });
    }
    await confirm(session, { method: "email", challengeId, code }).expect(400);
    await packet(session).expect(403);
  });

  it("does not accept a code that someone else asked for, or one for signing in", async () => {
    const [ada, eve] = [await newPerson(), await newPerson()];
    advanceClock(6 * MINUTE);
    // Eve has Ada's phone token, and her own email.
    await confirm(ada.session, await askForCode(eve.session)).expect(400);
    const signIn = { method: "email", ...(await flow.emailedCode(ada.email)) };
    await confirm(ada.session, signIn).expect(400);
    await packet(ada.session).expect(403);
    // Nor does the code for a check sign anyone in.
    const { challengeId, code } = await askForCode(ada.session);
    await flow.send("post", "/auth/signin/verify").send({ challengeId, code }).expect(401);
  });

  it("says so when the code cannot be sent", async () => {
    const { session } = await newPerson();
    ses.reply = "reject";
    await flow
      .send("post", "/auth/fresh/start", session)
      .expect(503, { error: "email_unavailable" });
  });
});

describe("a check with the second step on", () => {
  async function protectedPerson() {
    const person = await newPerson();
    const second = await flow.turnOn(person.session);
    advanceClock(6 * MINUTE);
    return { ...person, ...second };
  }

  it("needs the app or a recovery code, never only an email", async () => {
    const confirmations = ses.requests.filter((r) => r.subject.includes("confirmation")).length;
    const { session, secret, recoveryCodes, userId } = await protectedPerson();
    await flow.send("post", "/auth/fresh/start", session).expect(403, refusal("totp"));
    expect(ses.requests.filter((r) => r.subject.includes("confirmation"))).toHaveLength(
      confirmations,
    );

    const [wrong = ""] = wrongAppCodes(secret, 1);
    await confirm(session, { method: "totp", code: wrong }).expect(400, { error: "wrong_code" });
    await packet(session).expect(403);
    const code = appCode(secret);
    await confirm(session, { method: "totp", code }).expect(204);
    await packet(session).expect(201);
    // Used, here as for signing in.
    await confirm(session, { method: "totp", code }).expect(400);

    advanceClock(6 * MINUTE);
    const recovery = { method: "totp", code: recoveryCodes[0] };
    await confirm(session, recovery).expect(204);
    await confirm(session, recovery).expect(400);
    const events = await owner.auditEntry.findMany({
      where: { targetUserId: userId, eventType: "auth.identity_confirmed" },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((e) => e.metadata)).toEqual([
      { method: "authenticator" },
      { method: "recovery_code" },
    ]);
  });

  it("does not accept an emailed code from before it was turned on", async () => {
    const { session } = await newPerson();
    const answer = await askForCode(session);
    await flow.turnOn(session);
    advanceClock(6 * MINUTE);
    await confirm(session, answer).expect(403, refusal("totp"));
    await packet(session).expect(403);
  });

  it("asks for an email again once it is off", async () => {
    const { session, secret } = await protectedPerson();
    await confirm(session, { method: "totp", code: appCode(secret) }).expect(204);
    await flow.send("delete", "/auth/totp", session).expect(204);
    advanceClock(6 * MINUTE);
    await packet(session).expect(403, refusal("email"));
    await confirm(session, { method: "totp", code: appCode(secret) }).expect(403, refusal("email"));
  });
});

it("needs a session, and on the web a request from our own pages", async () => {
  const { email } = await newPerson();
  const { cookie } = await flow.signInOnWeb(email);
  for (const [method, path] of [
    ["post", "/auth/fresh"],
    ["post", "/auth/fresh/start"],
    ["post", "/auth/totp/setup"],
    ["post", "/auth/totp/confirm"],
    ["post", "/auth/totp/recovery-codes"],
    ["delete", "/auth/totp"],
  ] as const) {
    await flow.send(method, path).expect(401);
    for (const headers of [{}, { ...FROM_PAGE, Origin: "https://evil.example" }]) {
      const Cookie = `__Host-session=${cookie}`;
      await flow.send(method, path, undefined, { ...headers, Cookie }).expect(403);
    }
  }
  await flow.send("get", "/auth/totp").expect(401);
});

it("limits guesses from one address", async () => {
  const { session } = await newPerson();
  await flow.turnOn(session);
  advanceClock(STEP_MS);
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const res = await flow
      .send("post", "/auth/fresh", session, { "X-Forwarded-For": "192.0.2.80" })
      .send({});
    statuses.push(res.status);
  }
  expect(statuses).toEqual([...Array(10).fill(400), 429]);
});
