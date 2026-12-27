// The second sign-in step: an authenticator app and recovery codes.

import { APP_NAME } from "@familia/copy";
import { activityOf } from "@familia/domain";
import { Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { base32, totpCode } from "../src/auth/totp";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import {
  advanceClock,
  appCode,
  type Credential,
  cookiesOf,
  freezeClock,
  newDeviceId,
  FROM_PAGE,
  sessionCookie,
  type SignInFlow,
  signInFlow,
  STEP_MS,
  wrongAppCodes,
} from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

const NOBODY = "00000000-0000-4000-8000-000000000000";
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

beforeEach(freezeClock);
afterEach(() => vi.useRealTimers());

async function newPerson() {
  const email = `person${people++}@example.com`;
  const { userId } = await createUser(db, email);
  return { email, userId };
}

/** Someone with the second step on, whose next app code has not been used yet. */
async function protectedPerson() {
  const person = await newPerson();
  const session = await flow.signInOnPhone(person.email);
  const second = await flow.turnOn(session);
  advanceClock(STEP_MS);
  return { ...person, ...second, session };
}

async function replaceCodes(as: Credential): Promise<string[]> {
  const { body } = await flow.send("post", "/auth/totp/recovery-codes", as).expect(200);
  const { setId, recoveryCodes } = body;
  await flow.send("post", "/auth/totp/recovery-codes/use", as).send({ setId }).expect(204);
  return recoveryCodes;
}

const sessionsOf = (userId: string) => owner.session.count({ where: { userId } });
const status = async (as: Credential) =>
  (await flow.send("get", "/auth/totp", as).expect(200)).body as object;
const works = (as: Credential) => flow.send("get", "/users/me", as).expect(200);
const isRefused = (as: Credential) => flow.send("get", "/users/me", as).expect(401);

describe("codes", () => {
  // RFC 6238, appendix B, for SHA-1. It lists eight digits, and apps show the last six.
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ])("at %i seconds match the standard", (seconds, code) => {
    const secret = Buffer.from("12345678901234567890");
    expect(totpCode(secret, Math.floor(seconds / 30))).toBe(code);
  });

  // RFC 4648, section 10, without the padding.
  it.each([
    ["", ""],
    ["f", "MY"],
    ["fo", "MZXQ"],
    ["foo", "MZXW6"],
    ["foob", "MZXW6YQ"],
    ["fooba", "MZXW6YTB"],
    ["foobar", "MZXW6YTBOI"],
  ])("write %j for an app as the standard does", (text, expected) => {
    expect(base32(Buffer.from(text))).toBe(expected);
  });
});

describe("turning on", () => {
  it("changes nothing until a code from the app is confirmed", async () => {
    const { email } = await newPerson();
    const phone = await flow.signInOnPhone(email);
    const off = { on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null };
    expect(await status(phone)).toEqual(off);

    const { body } = await flow.send("post", "/auth/totp/setup", phone).expect(200);
    expect(body.secret).toMatch(/^[A-Z2-7]{32}$/);
    const uri = new URL(body.uri);
    expect([uri.protocol, uri.host]).toEqual(["otpauth:", "totp"]);
    expect(decodeURIComponent(uri.pathname)).toBe(`/${APP_NAME}:${email}`);
    expect(Object.fromEntries(uri.searchParams)).toEqual({
      secret: body.secret,
      issuer: APP_NAME,
      algorithm: "SHA1",
      digits: "6",
      period: "30",
    });

    expect(await status(phone)).toEqual(off);
    await flow.signInOnPhone(email); // one step only

    const [wrong = ""] = wrongAppCodes(body.secret, 1);
    await flow
      .send("post", "/auth/totp/confirm", phone)
      .send({ setupId: body.setupId, code: wrong })
      .expect(400, { error: "wrong_code" });
    expect(await status(phone)).toEqual(off);

    // The person saves the codes before this, so nothing is lost with the answer.
    expect(body.recoveryCodes).toHaveLength(10);
    const confirmed = await flow
      .send("post", "/auth/totp/confirm", phone)
      .send({ setupId: body.setupId, code: appCode(body.secret) })
      .expect(204);
    expect(confirmed.text).toBe("");
    expect(await status(phone)).toEqual({
      on: true,
      turnedOnAt: expect.any(String),
      recoveryCodesLeft: 10,
      codeSetId: body.setupId, // so a page can tell that its own codes are the ones
    });
    const [saved] = body.recoveryCodes;
    await flow.secondStep(await flow.secondStepId(email), saved).expect(200);
  });

  it("does not accept the recovery codes of a setup that was not finished", async () => {
    const { email } = await newPerson();
    const phone = await flow.signInOnPhone(email);
    const [old] = (await flow.send("post", "/auth/totp/setup", phone).expect(200)).body
      .recoveryCodes;
    const { setupId, secret, recoveryCodes } = (await flow.send("post", "/auth/totp/setup", phone))
      .body;
    // Not to turn it on, not as a fresh check, and not to sign in.
    await flow
      .send("post", "/auth/totp/confirm", phone)
      .send({ setupId, code: recoveryCodes[0] })
      .expect(400);
    await flow
      .send("post", "/auth/fresh", phone)
      .send({ method: "totp", code: recoveryCodes[0] })
      .expect(403);
    await flow.signInOnPhone(email);
    await flow
      .send("post", "/auth/totp/confirm", phone)
      .send({ setupId, code: appCode(secret) })
      .expect(204);
    await flow.secondStep(await flow.secondStepId(email), old).expect(401);
  });

  it("forgets the devices that it signs out, and not the one in use", async () => {
    const { email, userId } = await newPerson();
    const [mine, stranger] = [newDeviceId(), newDeviceId()].map((id) => ({ "X-Device-Id": id }));
    await flow.signInOnPhone(email, stranger);
    const phone = await flow.signInOnPhone(email, mine);
    const { recoveryCodes } = await flow.turnOn(phone);
    const reported = () =>
      owner.auditEntry.count({
        where: { targetUserId: userId, eventType: "security.new_device_signin" },
      });
    const before = await reported();
    const [first = "", second = ""] = recoveryCodes;
    await flow.secondStep(await flow.secondStepId(email), first, mine).expect(200);
    expect(await reported()).toBe(before);
    await flow.secondStep(await flow.secondStepId(email), second, stranger).expect(200);
    expect(await reported()).toBe(before + 1);
  });

  it("gives a new secret for each setup, and only the last one can be confirmed", async () => {
    const phone = await flow.signInOnPhone((await newPerson()).email);
    const first = (await flow.send("post", "/auth/totp/setup", phone).expect(200)).body;
    const second = (await flow.send("post", "/auth/totp/setup", phone).expect(200)).body;
    expect(second.secret).not.toBe(first.secret);
    const confirm = (setupId: string, secret: string) =>
      flow.send("post", "/auth/totp/confirm", phone).send({ setupId, code: appCode(secret) });
    await confirm(first.setupId, first.secret).expect(400);
    await confirm(second.setupId, second.secret).expect(204);
  });

  it("ends a setup after 5 wrong codes, however they arrive, and lets the person start again", async () => {
    const phone = await flow.signInOnPhone((await newPerson()).email);
    const { setupId, secret } = (await flow.send("post", "/auth/totp/setup", phone)).body;
    const confirm = (code: string) =>
      flow.send("post", "/auth/totp/confirm", phone).send({ setupId, code });
    await Promise.all(wrongAppCodes(secret, 20).map((code) => confirm(code).expect(400)));
    await confirm(appCode(secret)).expect(400, { error: "setup_ended" });
    const { attempts } = await owner.authChallenge.findUniqueOrThrow({ where: { id: setupId } });
    expect(attempts).toBe(5);
    await flow.turnOn(phone);
  });

  it("does not confirm another person's setup, or one that is too old", async () => {
    const [ada, eve] = [await newPerson(), await newPerson()];
    const [adas, eves] = [await flow.signInOnPhone(ada.email), await flow.signInOnPhone(eve.email)];
    const { setupId, secret } = (await flow.send("post", "/auth/totp/setup", adas)).body;
    const confirm = (as: Credential) =>
      flow.send("post", "/auth/totp/confirm", as).send({ setupId, code: appCode(secret) });
    await confirm(eves).expect(400, { error: "setup_ended" });
    await owner.authChallenge.update({
      where: { id: setupId },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    await confirm(adas).expect(400, { error: "setup_ended" });
  });

  it("refuses a second setup while it is on", async () => {
    const { session } = await protectedPerson();
    await flow.send("post", "/auth/totp/setup", session).expect(409, { error: "second_step_on" });
  });

  it("turns on once when the code is sent twice at the same time", async () => {
    const phone = await flow.signInOnPhone((await newPerson()).email);
    const { setupId, secret } = (await flow.send("post", "/auth/totp/setup", phone)).body;
    const confirm = () =>
      flow.send("post", "/auth/totp/confirm", phone).send({ setupId, code: appCode(secret) });
    const statuses = (await Promise.all([confirm(), confirm()])).map((r) => r.status);
    expect(statuses.sort()).toEqual([204, 400]);
    expect(await status(phone)).toMatchObject({ on: true, recoveryCodesLeft: 10 });
  });

  it("signs out every other session, on the web and on phones", async () => {
    const { email } = await newPerson();
    const phone = await flow.signInOnPhone(email);
    const otherPhone = await flow.signInOnPhone(email);
    const web = await flow.signInOnWeb(email);
    await flow.turnOn(phone);
    await works(phone);
    await isRefused(otherPhone);
    await isRefused(web);
    await flow
      .send("post", "/auth/refresh")
      .send({ refreshToken: otherPhone.refreshToken })
      .expect(401);
  });

  it("stores the secret encrypted for this person, and only hashes of recovery codes", async () => {
    const { userId, secret, recoveryCodes } = await protectedPerson();
    const credential = await owner.totpCredential.findUniqueOrThrow({ where: { userId } });
    expect(credential.secretEnc).toMatch(/^v1\./);
    const codes = await owner.recoveryCode.findMany({ where: { userId } });
    expect(codes).toHaveLength(10);
    const stored = JSON.stringify([
      credential,
      codes,
      await owner.authChallenge.findMany({ where: { userId } }),
      await owner.auditEntry.findMany({ where: { targetUserId: userId } }),
    ]);
    for (const code of recoveryCodes) {
      expect(stored).not.toContain(code);
      expect(stored).not.toContain(code.replaceAll("-", ""));
    }
    expect(stored).not.toContain(secret);

    // Copied to someone else's account, it is of no use.
    const other = await protectedPerson();
    await owner.totpCredential.update({
      where: { userId: other.userId },
      data: { secretEnc: credential.secretEnc },
    });
    const res = await flow.secondStep(await flow.secondStepId(other.email), appCode(secret));
    expect(res.status).toBe(500);
  });
});

describe("signing in", () => {
  it("makes no session between the steps", async () => {
    const { email, userId, secret } = await protectedPerson();
    const before = await sessionsOf(userId);
    for (const kind of ["phone", "web"] as const) {
      const res = await flow.firstStep(kind, email);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ secondStep: true, challengeId: expect.any(String) });
      expect(cookiesOf(res)).toEqual([]);
      expect(await sessionsOf(userId)).toBe(before);
      // The ID alone is no credential.
      await isRefused({ bearer: res.body.challengeId });
      await isRefused({ cookie: res.body.challengeId });
    }

    const phone = await flow.secondStep(await flow.secondStepId(email), appCode(secret));
    expect(phone.status).toBe(200);
    expect(phone.body).toEqual({
      userId,
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      accessTtlSeconds: 900,
    });
    await works({ bearer: phone.body.accessToken });

    advanceClock(STEP_MS);
    const { challengeId } = (await flow.firstStep("web", email)).body;
    const web = await flow
      .send("post", "/web/auth/signin/second-step", undefined, FROM_PAGE)
      .send({ challengeId, code: appCode(secret) })
      .expect(200);
    expect(web.body).toEqual({ userId });
    await works({ cookie: sessionCookie(web) });
    expect(await sessionsOf(userId)).toBe(before + 2);
  });

  it("refuses the web's second step from another site, and does not use up the code", async () => {
    const { email, secret } = await protectedPerson();
    const { challengeId } = (await flow.firstStep("web", email)).body;
    const finish = (headers: Record<string, string>) =>
      flow
        .send("post", "/web/auth/signin/second-step", undefined, headers)
        .send({ challengeId, code: appCode(secret) });
    await finish({}).expect(403);
    await finish({ ...FROM_PAGE, Origin: "https://evil.example" }).expect(403);
    await finish(FROM_PAGE).expect(200);
  });

  it("replaces the session that the browser had only after the second step", async () => {
    const { email, secret } = await protectedPerson();
    const finish = async (code: string, headers: Record<string, string> = {}) => {
      const { challengeId } = (await flow.firstStep("web", email, headers)).body;
      return flow
        .send("post", "/web/auth/signin/second-step", undefined, { ...FROM_PAGE, ...headers })
        .send({ challengeId, code });
    };
    const first = { cookie: sessionCookie(await finish(appCode(secret))) };
    advanceClock(STEP_MS);
    const [wrong = ""] = wrongAppCodes(secret, 1);
    const Cookie = `__Host-session=${first.cookie}`;
    expect((await finish(wrong, { Cookie })).status).toBe(401);
    await works(first);
    const second = { cookie: sessionCookie(await finish(appCode(secret), { Cookie })) };
    await works(second);
    await isRefused(first);
  });

  it("does not say that the second step is on without the emailed code", async () => {
    const [plain, secured] = [await newPerson(), await protectedPerson()];
    const answers = [];
    for (const { email } of [plain, secured]) {
      const start = await flow.send("post", "/auth/signin/start").send({ email });
      const { challengeId } = start.body;
      const code = ses.lastCode() === "0000-0000" ? "00000001" : "00000000";
      const verify = await flow.send("post", "/auth/signin/verify").send({ challengeId, code });
      const second = await flow.secondStep(challengeId, "000000");
      answers.push([start, verify, second].map((r) => [r.status, { ...r.body, challengeId: "" }]));
    }
    expect(answers[1]).toEqual(answers[0]);
  });

  it("accepts a code one window early or late, but not two", async () => {
    const { email, secret } = await protectedPerson();
    advanceClock(5 * STEP_MS);
    for (const [steps, expected] of [
      [-2, 401],
      [2, 401],
      [-1, 200],
      [1, 200],
    ] as const) {
      const res = await flow.secondStep(await flow.secondStepId(email), appCode(secret, steps));
      expect([steps, res.status]).toEqual([steps, expected]);
    }
  });

  it("accepts a code once, and no earlier one after it", async () => {
    const person = await newPerson();
    const { secret } = await flow.turnOn(await flow.signInOnPhone(person.email));
    const enter = async (steps: number) =>
      (await flow.secondStep(await flow.secondStepId(person.email), appCode(secret, steps))).status;
    expect(await enter(0)).toBe(401); // used to turn it on
    expect(await enter(-1)).toBe(401);
    expect(await enter(1)).toBe(200);
    expect(await enter(1)).toBe(401);
    advanceClock(STEP_MS);
    expect(await enter(0)).toBe(401); // the same code, now on time
    advanceClock(STEP_MS);
    expect(await enter(0)).toBe(200);
  });

  it("lets one in when the same code arrives twice at once, in one sign-in or two", async () => {
    const { email, userId, secret } = await protectedPerson();
    for (let round = 0; round < 6; round++) {
      const first = await flow.secondStepId(email);
      const second = round % 2 ? first : await flow.secondStepId(email);
      const before = await sessionsOf(userId);
      const code = appCode(secret);
      const responses = await Promise.all([
        flow.secondStep(first, code),
        flow.secondStep(second, code),
      ]);
      expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
      expect(await sessionsOf(userId)).toBe(before + 1);
      advanceClock(STEP_MS);
    }
  });

  it("ends after 5 wrong codes, and the right one does not help any more", async () => {
    const { email, secret } = await protectedPerson();
    const challengeId = await flow.secondStepId(email);
    const errors = [];
    for (const code of wrongAppCodes(secret, 5)) {
      const res = await flow.secondStep(challengeId, code).expect(401);
      errors.push(res.body.error);
    }
    expect(errors).toEqual([...Array(4).fill("wrong_code"), "sign_in_again"]);
    await flow.secondStep(challengeId, appCode(secret)).expect(401, { error: "sign_in_again" });
    await flow.secondStep(await flow.secondStepId(email), appCode(secret)).expect(200);
  });

  it("accepts the right code on the fifth attempt", async () => {
    const { email, secret } = await protectedPerson();
    const challengeId = await flow.secondStepId(email);
    for (const code of wrongAppCodes(secret, 4)) {
      await flow.secondStep(challengeId, code).expect(401);
    }
    await flow.secondStep(challengeId, appCode(secret)).expect(200);
  });

  it("counts no more than 5 of many wrong codes at once", async () => {
    const { email, secret } = await protectedPerson();
    const challengeId = await flow.secondStepId(email);
    const responses = await Promise.all(
      wrongAppCodes(secret, 20).map((code) => flow.secondStep(challengeId, code)),
    );
    expect(new Set(responses.map((r) => r.status))).toEqual(new Set([401]));
    const challenge = await owner.authChallenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(challenge).toMatchObject({ attempts: 5, consumedAt: null });
    await flow.secondStep(challengeId, appCode(secret)).expect(401);
  });

  it("refuses a sign-in that waited too long, is unknown, or belongs to another step", async () => {
    const { email, secret } = await protectedPerson();
    const old = await flow.secondStepId(email);
    await owner.authChallenge.update({
      where: { id: old },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    const emailed = await flow.emailedCode(email);
    for (const id of [old, NOBODY, emailed.challengeId]) {
      await flow.secondStep(id, appCode(secret)).expect(401, { error: "sign_in_again" });
    }
    // And the second step's ID is no use where an emailed code is expected.
    const challengeId = await flow.secondStepId(email);
    for (const path of ["/auth/signin/verify", "/web/auth/signup/confirm"]) {
      const body = { challengeId, code: "00000000" };
      await flow.send("post", path, undefined, FROM_PAGE).send(body).expect(401);
    }
  });

  it("does not accept one person's codes for another", async () => {
    const [ada, eve] = [await protectedPerson(), await protectedPerson()];
    const challengeId = await flow.secondStepId(ada.email);
    await flow.secondStep(challengeId, appCode(eve.secret)).expect(401);
    await flow.secondStep(challengeId, eve.recoveryCodes[0] ?? "").expect(401);
    await flow.secondStep(challengeId, appCode(ada.secret)).expect(200);
  });
});

describe("many wrong codes for one person", () => {
  /** Sends 5 wrong codes to each of `count` sign-ins, all at once. */
  async function guess(email: string, secret: string, count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) ids.push(await flow.secondStepId(email));
    const codes = wrongAppCodes(secret, 5);
    const responses = await Promise.all(
      ids.flatMap((id) => codes.map((code) => flow.secondStep(id, code))),
    );
    return responses.map((r) => r.body.error);
  }

  it("compares 10, however many arrive together, and then asks for two codes in a row", async () => {
    const { email, userId, secret, recoveryCodes } = await protectedPerson();
    const errors = await guess(email, secret, 6);
    expect(errors.filter((e) => e === "two_codes_needed")).toHaveLength(20);
    const { _sum } = await owner.authChallenge.aggregate({
      where: { userId, purpose: "second_step" },
      _sum: { attempts: true },
    });
    expect(_sum.attempts).toBe(10);

    // Right or wrong, one code gets the same answer, so there is nothing to learn.
    const challengeId = await flow.secondStepId(email);
    const [wrong = ""] = wrongAppCodes(secret, 1);
    for (const code of [appCode(secret), wrong, appCode(secret)]) {
      await flow.secondStep(challengeId, code).expect(401, { error: "two_codes_needed" });
    }

    // The owner is not locked out: this code, and the next one half a minute later.
    const first = appCode(secret);
    advanceClock(STEP_MS);
    const pair = `${first} ${appCode(secret)}`;
    await flow.secondStep(challengeId, pair).expect(200);
    // Both are used now.
    await flow.secondStep(await flow.secondStepId(email), pair).expect(401);
    // A recovery code is long enough by itself.
    await flow.secondStep(await flow.secondStepId(email), recoveryCodes[0] ?? "").expect(200);
  });

  it("accepts only two codes that follow each other, in order and on time", async () => {
    const { email, secret } = await protectedPerson();
    await guess(email, secret, 2);
    advanceClock(10 * STEP_MS);
    const enter = async (a: number, b: number) =>
      (
        await flow.secondStep(
          await flow.secondStepId(email),
          appCode(secret, a) + appCode(secret, b),
        )
      ).status;
    for (const [a, b] of [
      [0, 0],
      [0, -1],
      [-2, 0],
      [-3, -2],
      [1, 2],
    ] as const) {
      expect([a, b, await enter(a, b)]).toEqual([a, b, 401]);
    }
    expect(await enter(-2, -1)).toBe(200); // slow to send
  });

  it("holds for guesses with a signed-in session too, and counts them together", async () => {
    const { email, secret, session } = await protectedPerson();
    await guess(email, secret, 1);
    const confirm = (code: string) =>
      flow.send("post", "/auth/fresh", session).send({ method: "totp", code });
    const errors = await Promise.all(
      wrongAppCodes(secret, 15).map(async (code) => (await confirm(code).expect(400)).body.error),
    );
    expect(errors.filter((e) => e === "wrong_code")).toHaveLength(5);
    expect(errors.filter((e) => e === "two_codes_needed")).toHaveLength(10);
    await confirm(appCode(secret)).expect(400, { error: "two_codes_needed" });
    await flow
      .secondStep(await flow.secondStepId(email), appCode(secret))
      .expect(401, { error: "two_codes_needed" });
    const first = appCode(secret);
    advanceClock(STEP_MS);
    await confirm(first + appCode(secret)).expect(204);
  });

  it("goes back to one code after a week, and does not count right ones", async () => {
    const { email, userId, secret } = await protectedPerson();
    for (let i = 0; i < 12; i++) {
      await flow.secondStep(await flow.secondStepId(email), appCode(secret)).expect(200);
      advanceClock(STEP_MS);
    }
    await guess(email, secret, 2);
    const enter = async () =>
      (await flow.secondStep(await flow.secondStepId(email), appCode(secret))).status;
    expect(await enter()).toBe(401);
    await owner.authChallenge.updateMany({
      where: { userId },
      data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) },
    });
    expect(await enter()).toBe(200);
  });

  it("does not affect the emailed codes, or anyone else", async () => {
    const [target, other] = [await protectedPerson(), await protectedPerson()];
    await guess(target.email, target.secret, 7);
    expect((await flow.emailedCode(target.email)).code).toMatch(/^\d{4}-\d{4}$/);
    await flow.secondStep(await flow.secondStepId(other.email), appCode(other.secret)).expect(200);
  });
});

describe("recovery codes", () => {
  it("are ten, hard to guess, and work once each, typed in any form", async () => {
    const { email, recoveryCodes, session } = await protectedPerson();
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const code of recoveryCodes) {
      // 20 characters out of 31 are 99 random bits.
      expect(code).toMatch(/^([2-9A-HJKMNP-Z]{4}-){4}[2-9A-HJKMNP-Z]{4}$/);
    }
    for (const [i, code] of recoveryCodes.entries()) {
      const typed = i % 2 ? code.toLowerCase().replaceAll("-", " ") : code;
      const challengeId = await flow.secondStepId(email);
      await flow.secondStep(challengeId, typed).expect(200);
      await flow.secondStep(await flow.secondStepId(email), code).expect(401);
      expect(await status(session)).toMatchObject({ recoveryCodesLeft: 9 - i });
    }
  });

  it("work once when the same one is used twice at the same time", async () => {
    const { email, userId, recoveryCodes } = await protectedPerson();
    for (const code of recoveryCodes.slice(0, 5)) {
      const ids = [await flow.secondStepId(email), await flow.secondStepId(email)];
      const before = await sessionsOf(userId);
      const responses = await Promise.all(ids.map((id) => flow.secondStep(id, code)));
      expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
      expect(await sessionsOf(userId)).toBe(before + 1);
    }
  });

  it("are replaced as a whole by new ones, and never shown again", async () => {
    const { email, recoveryCodes: old, session } = await protectedPerson();
    const fresh = await replaceCodes(session);
    expect(fresh).toHaveLength(10);
    expect(fresh.filter((code) => old.includes(code))).toEqual([]);
    await flow.secondStep(await flow.secondStepId(email), old[0] ?? "").expect(401);
    await flow.secondStep(await flow.secondStepId(email), fresh[0] ?? "").expect(200);
    expect(JSON.stringify(await status(session))).not.toContain(fresh[1]);
  });

  it("keep working until the person has saved the new ones", async () => {
    const { email, userId, recoveryCodes: old, session } = await protectedPerson();
    const enter = async (code = "") =>
      (await flow.secondStep(await flow.secondStepId(email), code)).status;
    const make = async () =>
      (await flow.send("post", "/auth/totp/recovery-codes", session).expect(200)).body as {
        setId: string;
        recoveryCodes: string[];
      };
    const use = (setId: string) =>
      flow.send("post", "/auth/totp/recovery-codes/use", session).send({ setId });

    const abandoned = await make();
    const fresh = await make();
    expect(await status(session)).toMatchObject({ recoveryCodesLeft: 10 });
    expect(await enter(fresh.recoveryCodes[0])).toBe(401);
    expect(await enter(old[0])).toBe(200);

    await use(abandoned.setId).expect(400, { error: "codes_ended" });
    await use(NOBODY).expect(400, { error: "codes_ended" });
    expect(await enter(old[1])).toBe(200);

    await use(fresh.setId).expect(204);
    expect(await status(session)).toMatchObject({ recoveryCodesLeft: 10, codeSetId: fresh.setId });
    expect(await enter(old[2])).toBe(401);
    expect(await enter(fresh.recoveryCodes[0])).toBe(200);

    // Sent again because the answer was lost: nothing more happens.
    await use(fresh.setId).expect(204);
    expect(await status(session)).toMatchObject({ recoveryCodesLeft: 9 });
    expect(
      await owner.auditEntry.count({
        where: { targetUserId: userId, eventType: "security.recovery_codes_replaced" },
      }),
    ).toBe(1);
  });

  it("switch over once when that is asked twice at the same time", async () => {
    const { session } = await protectedPerson();
    const { setId } = (await flow.send("post", "/auth/totp/recovery-codes", session)).body;
    const use = () =>
      flow.send("post", "/auth/totp/recovery-codes/use", session).send({ setId }).expect(204);
    await Promise.all([use(), use()]);
    expect(await status(session)).toMatchObject({ recoveryCodesLeft: 10, codeSetId: setId });
  });

  it("cannot be switched to by someone else, or too late", async () => {
    const [ada, eve] = [await protectedPerson(), await protectedPerson()];
    const { setId } = (await flow.send("post", "/auth/totp/recovery-codes", ada.session)).body;
    const use = (as: Credential) =>
      flow.send("post", "/auth/totp/recovery-codes/use", as).send({ setId });
    await use(eve.session).expect(400);
    await owner.recoveryCode.updateMany({
      where: { setId },
      data: { createdAt: new Date(Date.now() - 31 * 60_000) },
    });
    await use(ada.session).expect(400, { error: "codes_ended" });
    await flow
      .secondStep(await flow.secondStepId(ada.email), ada.recoveryCodes[0] ?? "")
      .expect(200);
  });

  it("cannot be made while the second step is off", async () => {
    const phone = await flow.signInOnPhone((await newPerson()).email);
    await flow
      .send("post", "/auth/totp/recovery-codes", phone)
      .expect(409, { error: "second_step_off" });
  });
});

describe("turning off", () => {
  it("removes the secret and the codes, and signing in takes one step again", async () => {
    const { email, userId, session } = await protectedPerson();
    await flow.send("delete", "/auth/totp", session).expect(204);
    expect(await status(session)).toMatchObject({ on: false, recoveryCodesLeft: 0 });
    expect(await owner.totpCredential.count({ where: { userId } })).toBe(0);
    expect(await owner.recoveryCode.count({ where: { userId } })).toBe(0);
    await flow.signInOnPhone(email);
    // Off already, so there is nothing to do or to report.
    const before = await owner.auditEntry.count({ where: { targetUserId: userId } });
    await flow.send("delete", "/auth/totp", session).expect(204);
    expect(await owner.auditEntry.count({ where: { targetUserId: userId } })).toBe(before);
  });
});

describe("at the same time as", () => {
  /** Runs `first` and then `second`, each waiting for this person's lock, in that order. */
  async function inOrder<A, B>(
    userId: string,
    first: () => PromiseLike<A>,
    second: () => PromiseLike<B>,
  ): Promise<[A, B]> {
    let results: Promise<[A, B]> | undefined;
    await owner.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
        const a = Promise.resolve(first());
        await waitUntilBlocked(owner, 1);
        const b = Promise.resolve(second());
        await waitUntilBlocked(owner, 2);
        results = Promise.all([a, b]);
      },
      { timeout: 10_000 },
    );
    if (!results) throw new Error("not started");
    return results;
  }

  async function aboutToTurnOn() {
    const person = await newPerson();
    const phone = await flow.signInOnPhone(person.email);
    const { setupId, secret } = (await flow.send("post", "/auth/totp/setup", phone)).body;
    const confirm = () =>
      flow
        .send("post", "/auth/totp/confirm", phone)
        .send({ setupId, code: appCode(secret) })
        .then((r) => r);
    return { ...person, phone, secret, confirm };
  }

  it("turning on: a sign-in with one step gets no session, or loses it", async () => {
    for (const turnOnFirst of [true, false]) {
      const { email, userId, confirm } = await aboutToTurnOn();
      const challenge = await flow.emailedCode(email);
      const signIn = () =>
        flow
          .send("post", "/auth/signin/verify")
          .send(challenge)
          .then((r) => r);
      const [a, b] = turnOnFirst
        ? await inOrder(userId, confirm, signIn)
        : await inOrder(userId, signIn, confirm);
      expect([a.status, b.status]).toEqual(turnOnFirst ? [204, 200] : [200, 204]);
      const signedIn = turnOnFirst ? b : a;
      if (turnOnFirst) expect(signedIn.body.secondStep).toBe(true);
      else await isRefused({ bearer: signedIn.body.accessToken });
      expect(await owner.session.count({ where: { userId, revokedAt: null } })).toBe(1);
    }
  });

  it("turning on: another phone cannot keep its session by renewing it", async () => {
    for (const turnOnFirst of [true, false]) {
      const { email, userId, confirm } = await aboutToTurnOn();
      const { refreshToken } = await flow.signInOnPhone(email);
      const renew = () =>
        flow
          .send("post", "/auth/refresh")
          .send({ refreshToken })
          .then((r) => r);
      const [a, b] = turnOnFirst
        ? await inOrder(userId, confirm, renew)
        : await inOrder(userId, renew, confirm);
      const renewed = turnOnFirst ? b : a;
      if (turnOnFirst) expect(renewed.status).toBe(401);
      else await isRefused({ bearer: renewed.body.accessToken });
      expect(await owner.session.count({ where: { userId, revokedAt: null } })).toBe(1);
    }
  });

  it("turning off: a sign-in that waits for the second step starts again, or finishes", async () => {
    for (const turnOffFirst of [true, false]) {
      const { email, userId, secret, session } = await protectedPerson();
      const challengeId = await flow.secondStepId(email);
      const before = await sessionsOf(userId);
      const finish = () => flow.secondStep(challengeId, appCode(secret)).then((r) => r);
      const turnOff = () => flow.send("delete", "/auth/totp", session).then((r) => r);
      const [a, b] = turnOffFirst
        ? await inOrder(userId, turnOff, finish)
        : await inOrder(userId, finish, turnOff);
      expect([a.status, b.status]).toEqual(turnOffFirst ? [204, 401] : [200, 204]);
      expect(await sessionsOf(userId)).toBe(before + (turnOffFirst ? 0 : 1));
      expect(await owner.totpCredential.count({ where: { userId } })).toBe(0);
      await flow.signInOnPhone(email);
    }
  });

  it("being signed out: a session that has ended changes nothing", async () => {
    const { userId, session } = await protectedPerson();
    const signOut = () =>
      owner.session.updateMany({ where: { userId }, data: { revokedAt: new Date() } });
    let turnOff: Promise<number> | undefined;
    await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
      turnOff = flow.send("delete", "/auth/totp", session).then((r) => r.status);
      await waitUntilBlocked(owner, 1);
      await signOut();
    });
    expect(await turnOff).toBe(401);
    expect(await owner.totpCredential.count({ where: { userId } })).toBe(1);
  });
});

describe("ending sessions", () => {
  const DEVICE = { "X-Device-Id": newDeviceId() };
  const idOf = (as: { bearer: string }) =>
    JSON.parse(Buffer.from(as.bearer.split(".")[1] ?? "", "base64url").toString()).sid as string;

  it("works when two sessions of one device are signed out at the same moment", async () => {
    const { email } = await newPerson();
    const me = await flow.signInOnPhone(email);
    for (let round = 0; round < 15; round++) {
      const pair = [
        await flow.signInOnPhone(email, DEVICE),
        await flow.signInOnPhone(email, DEVICE),
      ];
      const ended = await Promise.all(
        pair.map((s) => flow.send("delete", `/auth/sessions/${idOf(s)}`, me)),
      );
      expect(ended.map((r) => r.status)).toEqual([204, 204]);
      for (const session of pair) await isRefused(session);
    }
  });

  // Someone with a stolen session is about to turn it on with their own app.
  for (const how of ["revoked by the owner", "signed out"] as const) {
    it(`stops a session that is being ${how} from turning the second step on`, async () => {
      const { email, userId } = await newPerson();
      const [mine, stolen] = [await flow.signInOnPhone(email), await flow.signInOnPhone(email)];
      const { setupId, secret } = (await flow.send("post", "/auth/totp/setup", stolen)).body;
      const end = () =>
        how === "signed out"
          ? flow.send("delete", "/auth/signout", stolen)
          : flow.send("delete", `/auth/sessions/${idOf(stolen)}`, mine);
      let results: Promise<number[]> | undefined;
      await owner.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
          const ending = end().then((r) => r.status);
          await waitUntilBlocked(owner, 1);
          const confirming = flow
            .send("post", "/auth/totp/confirm", stolen)
            .send({ setupId, code: appCode(secret) })
            .then((r) => r.status);
          await waitUntilBlocked(owner, 2);
          results = Promise.all([ending, confirming]);
        },
        { timeout: 10_000 },
      );
      expect(await results).toEqual([204, 401]);
      await works(mine);
      expect(await status(mine)).toMatchObject({ on: false });
    });
  }

  it("does not let a session that has just ended end another", async () => {
    const { email, userId } = await newPerson();
    const [mine, stolen] = [await flow.signInOnPhone(email), await flow.signInOnPhone(email)];
    let ending: Promise<number> | undefined;
    await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
      ending = flow.send("delete", `/auth/sessions/${idOf(mine)}`, stolen).then((r) => r.status);
      await waitUntilBlocked(owner, 1);
      await owner.session.update({ where: { id: idOf(stolen) }, data: { revokedAt: new Date() } });
    });
    expect(await ending).toBe(401);
    await works(mine);
  });

  it("answers 503 when the person's other requests take too long", async () => {
    const { email, userId } = await newPerson();
    const phone = await flow.signInOnPhone(email);
    const challenge = await flow.emailedCode(email);
    await owner.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
        const [setup, signIn] = await Promise.all([
          flow.send("post", "/auth/totp/setup", phone),
          flow.send("post", "/auth/signin/verify").send(challenge),
        ]);
        for (const res of [setup, signIn]) {
          expect([res.status, res.body]).toEqual([503, { error: "try_again" }]);
        }
      },
      { timeout: 15_000 },
    );
    await flow.send("post", "/auth/totp/setup", phone).expect(200);
  });

  it("answers 503 too when so many wait that no database connection is free", async () => {
    const { email, userId } = await newPerson();
    const phone = await flow.signInOnPhone(email);
    const answers = await owner.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
        return Promise.all(
          Array.from({ length: 40 }, () => flow.send("post", "/auth/totp/setup", phone)),
        );
      },
      { timeout: 25_000 },
    );
    const seen = new Set(answers.map((r) => `${r.status} ${JSON.stringify(r.body)}`));
    expect([...seen]).toEqual(['503 {"error":"try_again"}']);
    await flow.send("post", "/auth/totp/setup", phone).expect(200);
  }, 30_000);
});

describe("the owner", () => {
  const guessEmails = (email: string) =>
    ses.requests.filter((r) => r.to === email && r.subject.includes("Wrong codes"));

  it("hears once that someone with the emailed code keeps entering wrong app codes", async () => {
    const { email, userId, secret } = await protectedPerson();
    const recorded = () =>
      owner.auditEntry.count({
        where: { targetUserId: userId, eventType: "security.second_step_guessed" },
      });
    const codes = wrongAppCodes(secret, 5);
    const guess = (id: string) =>
      Promise.all(codes.map((code) => flow.secondStep(id, code).expect(401)));
    await guess(await flow.secondStepId(email));
    expect(await recorded()).toBe(0);
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await flow.secondStepId(email));
    await Promise.all(ids.map(guess));
    expect(await recorded()).toBe(1);
    await vi.waitFor(() => expect(guessEmails(email)).toHaveLength(1));
    expect(guessEmails(email)[0]?.text).toContain("someone may be able to read your email");
    const later = await flow.secondStep(await flow.secondStepId(email), appCode(secret));
    expect(later.body).toEqual({ error: "two_codes_needed" });
    expect(await recorded()).toBe(1);
  });

  it("finds all of it in their activity log, in words, and who did it", async () => {
    const { userId, email, secret, session } = await protectedPerson();
    await replaceCodes(session);
    await owner.authChallenge.create({
      data: { userId, purpose: "second_step", attempts: 9, expiresAt: new Date() },
    });
    const [wrong = ""] = wrongAppCodes(secret, 1);
    await flow.secondStep(await flow.secondStepId(email), wrong).expect(401);
    await flow.send("delete", "/auth/totp", session).expect(204);

    const read = async (scope: string) => {
      const { body } = await flow.send("get", `/audit?scope=${scope}`, session).expect(200);
      type Item = Parameters<typeof activityOf>[0] & { byMe: boolean; clientIp: string | null };
      return (body.items as Item[]).map((item) => {
        expect(item).not.toHaveProperty("actorUserId");
        expect(item.clientIp === null, item.eventType).toBe(!item.byMe);
        return `${activityOf(item, { familyEnabled: false })} ${item.byMe}`;
      });
    };
    const all = await read("mine");
    expect(all).toEqual(
      expect.arrayContaining([
        "signedIn true",
        "secondStepOn true",
        "recoveryCodesReplaced true",
        "secondStepOff true",
        // Nobody knows who entered them.
        "secondStepGuessed false",
      ]),
    );
    expect(all.join()).not.toMatch(/other|featureOff|undefined/);
    expect(await read("by_me")).not.toContain("secondStepGuessed false");
  });

  it("hears about it only once the wrong code is counted", async () => {
    const { email, userId, secret } = await protectedPerson();
    await owner.authChallenge.create({
      data: { userId, purpose: "second_step", attempts: 9, expiresAt: new Date() },
    });
    const id = await flow.secondStepId(email);
    // Makes each commit that writes to the audit trail slow.
    await owner.$executeRawUnsafe(`CREATE FUNCTION slow_commit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1); RETURN NULL; END $$`);
    await owner.$executeRawUnsafe(`CREATE CONSTRAINT TRIGGER slow_commit
      AFTER INSERT ON "AuditEntry" DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION slow_commit()`);
    const [wrong = ""] = wrongAppCodes(secret, 1);
    try {
      const refused = flow.secondStep(id, wrong).expect(401);
      const counted = vi.waitFor(
        async () => {
          expect(guessEmails(email)).toHaveLength(1);
          const where = { targetUserId: userId, eventType: "security.second_step_guessed" };
          return owner.auditEntry.count({ where });
        },
        { timeout: 5_000, interval: 10 },
      );
      expect((await Promise.all([refused, counted]))[1]).toBe(1);
    } finally {
      await owner.$executeRawUnsafe("DROP FUNCTION slow_commit CASCADE");
    }
  });

  it("leaves a trace in the log when the stored secret cannot be read", async () => {
    const { email, userId, secret } = await protectedPerson();
    await owner.totpCredential.update({ where: { userId }, data: { secretEnc: "v1.zebra" } });
    const logged = vi.spyOn(Logger.prototype, "error").mockReturnValue(undefined);
    await flow.secondStep(await flow.secondStepId(email), appCode(secret)).expect(500);
    expect(logged.mock.calls).toEqual([
      ["could not decrypt the secret of an authenticator app: check FIELD_KEYS"],
      [
        expect.stringMatching(
          /^request failed: status=500 class=Error code=none request=[\da-f-]{36} /,
        ),
      ],
    ]);
    logged.mockRestore();
  });

  const securityEmails = (email: string) =>
    ses.requests.filter((r) => r.to === email && r.subject.includes("second step"));

  it("gets an email when it is turned on or off and when codes are replaced", async () => {
    const { email, secret, recoveryCodes, session } = await protectedPerson();
    await vi.waitFor(() => expect(securityEmails(email)).toHaveLength(1));
    await replaceCodes(session);
    await vi.waitFor(() => expect(securityEmails(email)).toHaveLength(2));
    await flow.send("delete", "/auth/totp", session).expect(204);
    await vi.waitFor(() => expect(securityEmails(email)).toHaveLength(3));

    const [on, codes, off] = securityEmails(email);
    expect(on?.text).toContain("is now on");
    expect(codes?.text).toContain("new recovery codes");
    expect(off?.text).toContain("is now off");
    // Leads with the link, because the owner may be unable to sign in.
    expect(on?.text).toMatch(
      /This wasn't me:\nhttp:\/\/localhost:3001\/undo-second-step#[\w-]{43}\n/,
    );
    expect(on?.text).toContain("Change your email password first");
    for (const { text } of [codes, off] as { text: string }[]) {
      expect(text).toContain("http://localhost:3001/me/sessions");
    }
    for (const { text } of securityEmails(email)) {
      for (const hidden of [secret, ...recoveryCodes]) expect(text).not.toContain(hidden);
    }
  });

  it("can change it when no email can be sent", async () => {
    const { email } = await newPerson();
    const phone = await flow.signInOnPhone(email);
    ses.reply = "hang";
    try {
      await flow.turnOn(phone);
      await flow.send("delete", "/auth/totp", phone).expect(204);
    } finally {
      ses.reply = "ok";
    }
  });

  it("finds each change and each use in the audit trail, without secrets", async () => {
    const { email, userId, secret, recoveryCodes, session } = await protectedPerson();
    await flow.secondStep(await flow.secondStepId(email), appCode(secret)).expect(200);
    await flow.secondStep(await flow.secondStepId(email), recoveryCodes[0] ?? "").expect(200);
    await replaceCodes(session);
    await flow.send("delete", "/auth/totp", session).expect(204);

    const entries = await owner.auditEntry.findMany({ where: { targetUserId: userId } });
    const kept = entries
      .filter((e) => e.eventType !== "security.new_device_signin")
      .map((e) => [e.eventType, e.fromState, e.toState, e.metadata]);
    const expected = [
      ["auth.signed_in", null, "active", {}],
      ["security.mfa_changed", "off", "on", { sessionsEnded: 1 }],
      ["auth.signed_in", null, "active", { secondStep: "authenticator" }],
      ["security.recovery_code_used", null, null, { left: 9 }],
      ["auth.signed_in", null, "active", { secondStep: "recovery_code" }],
      ["security.recovery_codes_replaced", null, null, {}],
      ["security.mfa_changed", "on", "off", {}],
    ];
    expect(kept).toHaveLength(expected.length);
    expect(kept).toEqual(expect.arrayContaining(expected));
    expect(entries.every((e) => e.actorUserId === userId)).toBe(true);
  });
});
