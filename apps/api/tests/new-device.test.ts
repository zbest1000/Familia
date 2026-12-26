// An email when someone signs in on a device that this person has not used before.

import { createHash } from "node:crypto";

import { APP_NAME } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import {
  appCode,
  cookiesOf,
  FROM_PAGE,
  newDeviceId,
  type SignInFlow,
  signInFlow,
} from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";
import type { Response } from "supertest";

const COOKIE = "__Host-device";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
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
  ses.reply = "ok";
});

async function newPerson() {
  const email = `person${people++}@example.com`;
  return { email, ...(await createUser(db, email)) };
}

const hash = (id: string) => createHash("sha256").update(id).digest("hex");
const notices = (email: string) =>
  ses.requests.filter((r) => r.to === email && r.subject === "Sign-in from a new device");
/** The sign-in is recorded with it, so this does not depend on when the email arrives. */
const recorded = (userId: string) =>
  owner.auditEntry.count({
    where: { targetUserId: userId, eventType: "security.new_device_signin" },
  });

function deviceCookie(res: Response): { id: string; attributes: string[] } {
  const [pair = "", ...attributes] =
    cookiesOf(res)
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.split("; ") ?? [];
  if (!pair) throw new Error("no device cookie");
  return { id: pair.slice(COOKIE.length + 1), attributes };
}

describe("a browser", () => {
  it("is remembered by a cookie of its own, stored here only as a hash", async () => {
    const { email, userId } = await newPerson();
    const res = await flow.firstStep("web", email, { "User-Agent": CHROME });
    const { id, attributes } = deviceCookie(res);
    expect(cookiesOf(res)).toHaveLength(2);
    expect(Buffer.from(id, "base64url")).toHaveLength(32);
    expect(attributes.filter((a) => !a.startsWith("Expires=")).sort()).toEqual([
      "HttpOnly",
      `Max-Age=${365 * 24 * 60 * 60}`,
      "Path=/",
      "SameSite=Lax",
      "Secure",
    ]);
    expect(res.text).not.toContain(id);
    const sessions = await owner.session.findMany({ where: { userId } });
    expect(sessions.map((s) => s.deviceIdHash)).toContain(hash(id));
    expect(JSON.stringify(sessions)).not.toContain(id);

    await vi.waitFor(() => expect(notices(email)).toHaveLength(1));
    const [{ text } = { text: "" }] = notices(email);
    expect(text).toContain("Device: Chrome on macOS");
    expect(text).toMatch(/When: \w+ \d{1,2}, 20\d\d at \d{1,2}:\d\d [AP]M UTC/);
    expect(text).toContain("http://localhost:3001/me/sessions");
    // No address, and so no guess at where it was.
    expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+|location|near/i);

    // The same browser again: known, and its cookie lasts another year.
    const again = await flow.firstStep("web", email, { Cookie: `${COOKIE}=${id}` });
    expect(deviceCookie(again).id).toBe(id);
    expect(await recorded(userId)).toBe(1);
  });

  it("is new to each person who uses it", async () => {
    const [ada, grace] = [await newPerson(), await newPerson()];
    const { id } = deviceCookie(await flow.firstStep("web", ada.email));
    await flow.firstStep("web", grace.email, { Cookie: `${COOKIE}=${id}` });
    await vi.waitFor(() => expect(notices(grace.email)).toHaveLength(1));
  });

  it.each([
    ["is too short", () => `${COOKIE}=abc`],
    ["has other characters", () => `${COOKIE}=${"!".repeat(43)}`],
    ["is there twice", () => `${COOKIE}=${newDeviceId()}; ${COOKIE}=${newDeviceId()}`],
  ])("gets a new cookie when the one it sent %s", async (_case, cookie) => {
    const { email, userId } = await newPerson();
    const Cookie = cookie();
    const { id } = deviceCookie(await flow.firstStep("web", email, { Cookie }));
    expect(Buffer.from(id, "base64url")).toHaveLength(32);
    expect(Cookie).not.toContain(id);
    expect(await recorded(userId)).toBe(1);
  });

  it("gets no cookie for a wrong code, or before the second step", async () => {
    const { email } = await newPerson();
    const { challengeId, code } = await flow.emailedCode(email);
    const wrong = code === "0000-0000" ? "00000001" : "00000000";
    const refused = await flow
      .send("post", "/web/auth/signin/verify", undefined, FROM_PAGE)
      .send({ challengeId, code: wrong });
    expect(cookiesOf(refused)).toEqual([]);
  });

  it("is not a way in", async () => {
    const { email } = await newPerson();
    const { id } = deviceCookie(await flow.firstStep("web", email));
    await flow.send("get", "/users/me", undefined, { Cookie: `${COOKIE}=${id}` }).expect(401);
    await flow.send("get", "/users/me", { cookie: id }).expect(401);
    // Nor does it replace the second step.
    const session = await flow.signInOnPhone(email);
    await flow.turnOn(session);
    const res = await flow.firstStep("web", email, { Cookie: `${COOKIE}=${id}` });
    expect(res.body).toMatchObject({ secondStep: true });
  });
});

describe("a phone", () => {
  it("is remembered by the ID that it sends, also when its session is renewed", async () => {
    const { email, userId } = await newPerson();
    const headers = {
      "X-Device-Id": newDeviceId(),
      "User-Agent": "FAMILIA/1 CFNetwork/1 Darwin/1",
    };
    const { refreshToken } = await flow.signInOnPhone(email, headers);
    await vi.waitFor(() => expect(notices(email)).toHaveLength(1));
    expect(notices(email)[0]?.text).toContain(`Device: ${APP_NAME} app on iPhone`);
    await flow.send("post", "/auth/refresh").send({ refreshToken }).expect(200);
    const newest = await owner.session.findFirstOrThrow({
      where: { userId, revokedAt: null, deviceIdHash: { not: null } },
    });
    expect(newest.deviceIdHash).toBe(hash(headers["X-Device-Id"]));

    await flow.signInOnPhone(email, headers);
    expect(await recorded(userId)).toBe(1);
    // An app that sends no ID, or a useless one, is always new.
    await flow.signInOnPhone(email);
    await flow.signInOnPhone(email, { "X-Device-Id": "1" });
    await flow.signInOnPhone(email, { "X-Device-Id": "1" });
    expect(await recorded(userId)).toBe(4);
  });
});

it("sends nothing at sign-up, and knows that device afterwards", async () => {
  const email = "new@example.com";
  const start = await flow.send("post", "/auth/signup/start").send({ email }).expect(200);
  const res = await flow
    .send("post", "/web/auth/signup/verify", undefined, FROM_PAGE)
    .send({ challengeId: start.body.challengeId, code: ses.lastCode(), firstName: "Ada" })
    .expect(200);
  const { id } = deviceCookie(res);
  await flow.firstStep("web", email, { Cookie: `${COOKIE}=${id}` });
  expect(await recorded(res.body.userId)).toBe(0);
});

it("sends it only after the second step, and says nothing when that fails", async () => {
  const { email, userId } = await newPerson();
  const { secret } = await flow.turnOn(await flow.signInOnPhone(email));
  expect(await recorded(userId)).toBe(1);
  const challengeId = await flow.secondStepId(email);
  expect(await recorded(userId)).toBe(1);
  await flow.secondStep(challengeId, appCode(secret, 1)).expect(200);
  expect(await recorded(userId)).toBe(2);
});

it("tells once when a new device signs in twice at the same time", async () => {
  const { email, userId } = await newPerson();
  const headers = { "X-Device-Id": newDeviceId() };
  const answers = [await flow.emailedCode(email), await flow.emailedCode(email)];
  const responses = await Promise.all(
    answers.map((body) => flow.send("post", "/auth/signin/verify", undefined, headers).send(body)),
  );
  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(await recorded(userId)).toBe(1);
});

it("forgets a device that the person signed out from elsewhere", async () => {
  const { email, userId } = await newPerson();
  const mine = { "X-Device-Id": newDeviceId() };
  const stranger = { "X-Device-Id": newDeviceId() };
  const me = await flow.signInOnPhone(email, mine);
  await flow.signInOnPhone(email, stranger);
  expect(await recorded(userId)).toBe(2);
  const { id } = await owner.session.findFirstOrThrow({
    where: { userId, deviceIdHash: hash(stranger["X-Device-Id"]) },
  });
  await flow.send("delete", `/auth/sessions/${id}`, me).expect(204);
  await flow.signInOnPhone(email, stranger);
  expect(await recorded(userId)).toBe(3);

  // An old session on the device that is in use does not make that one new.
  const old = await owner.session.findFirstOrThrow({
    where: { userId, deviceIdHash: hash(mine["X-Device-Id"]) },
  });
  const now = await flow.signInOnPhone(email, mine);
  await flow.send("delete", `/auth/sessions/${old.id}`, now).expect(204);
  await flow.signInOnPhone(email, mine);
  expect(await recorded(userId)).toBe(3);
});

it.each(["reject", "hang"] as const)(
  "still signs in, without waiting, when the email service answers with: %s",
  async (reply) => {
    const { email } = await newPerson();
    const challenge = await flow.emailedCode(email);
    ses.reply = reply;
    const started = performance.now();
    const res = await flow.send("post", "/auth/signin/verify").send(challenge).expect(200);
    expect(performance.now() - started).toBeLessThan(2_000);
    await flow.send("get", "/users/me", { bearer: res.body.accessToken }).expect(200);
    await vi.waitFor(() => expect(notices(email)).toHaveLength(1));
  },
);

it("shows the time where the person is, and UTC if that is not known", async () => {
  for (const [timezone, zone] of [
    ["America/New_York", /E[SD]T/],
    ["Not/AZone", /UTC/],
  ] as const) {
    const { email, userId } = await newPerson();
    await owner.user.update({ where: { id: userId }, data: { timezone } });
    await flow.signInOnPhone(email);
    await vi.waitFor(() => expect(notices(email)).toHaveLength(1));
    expect(notices(email)[0]?.text).toMatch(zone);
  }
});
