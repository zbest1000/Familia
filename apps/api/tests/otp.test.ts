// Sign-in codes: used once, hard to guess, honest when email fails, and no hint
// about who has an account.

import { randomInt } from "node:crypto";

import { Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SystemDbService } from "../src/common/system-db.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";

import type { INestApplication } from "@nestjs/common";

const KNOWN = "ada@example.com";
const DISCARDED = "success@simulator.amazonses.com";

let db: TestDb;
let ses: FakeSes;
let owner: PrismaClient;
let app: INestApplication | undefined;
const originalEnv = { ...process.env };

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  await createUser(db, KNOWN);
});

afterAll(async () => {
  await owner?.$disconnect();
  await ses?.close();
  await db?.drop();
});

beforeEach(() => {
  ses.reply = "ok";
  ses.requests.length = 0;
});

afterEach(() => vi.restoreAllMocks());

async function start(env: Record<string, string>): Promise<void> {
  Object.assign(process.env, ses.env, env);
  app = await createTestApp(db);
  // One listening server for all requests, including parallel ones.
  await app.listen(0, "127.0.0.1");
}

async function stop(): Promise<void> {
  await app?.close();
  app = undefined;
  process.env = { ...originalEnv };
}

function post(path: string, body: object, forwardedFor = randomAddress()) {
  if (!app) throw new Error("no app");
  return request(app.getHttpServer()).post(path).set("X-Forwarded-For", forwardedFor).send(body);
}

// Behind one trusted proxy, each request can come from its own address, so that
// the rate limit does not hide what the code checks themselves do.
const randomAddress = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

const wrongCodes = (right: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    String((Number(right) + i + 1) % 1_000_000).padStart(6, "0"),
  );

async function startChallenge(purpose: "signin" | "signup", email: string) {
  const res = await post(`/auth/${purpose}/start`, { email }).expect(200);
  return { challengeId: res.body.challengeId as string, code: ses.lastCode() };
}

describe("codes", () => {
  beforeAll(() => start({ TRUSTED_PROXY_HOPS: "1" }));
  afterAll(stop);

  it("lets a code be used once when submitted twice at the same time", async () => {
    for (let round = 0; round < 10; round++) {
      const challenge = await startChallenge("signin", KNOWN);
      const before = await owner.session.count();
      const responses = await Promise.all([
        post("/auth/signin/verify", challenge),
        post("/auth/signin/verify", challenge),
      ]);
      expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
      expect(await owner.session.count()).toBe(before + 1);
    }
  });

  it("creates one account when a sign-up code is submitted twice at the same time", async () => {
    const challenge = await startChallenge("signup", "twice@example.com");
    const responses = await Promise.all([
      post("/auth/signup/verify", { ...challenge, firstName: "Grace" }),
      post("/auth/signup/verify", { ...challenge, firstName: "Grace" }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it("blocks after 5 wrong codes even when sent in parallel", async () => {
    const { challengeId, code } = await startChallenge("signin", KNOWN);
    const wrong = await Promise.all(
      wrongCodes(code, 20).map((c) => post("/auth/signin/verify", { challengeId, code: c })),
    );
    expect(wrong.map((r) => r.status)).toEqual(Array(20).fill(401));
    await post("/auth/signin/verify", { challengeId, code }).expect(401);
    const challenge = await owner.authChallenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(challenge).toMatchObject({ attempts: 5, consumedAt: null });
  });

  it("accepts the right code on the fifth attempt", async () => {
    const { challengeId, code } = await startChallenge("signin", KNOWN);
    for (const wrong of wrongCodes(code, 4)) {
      await post("/auth/signin/verify", { challengeId, code: wrong }).expect(401);
    }
    await post("/auth/signin/verify", { challengeId, code }).expect(200);
  });

  it("rejects a signup code used for signin", async () => {
    const challenge = await startChallenge("signup", KNOWN);
    await post("/auth/signin/verify", challenge).expect(401);
  });

  it("rejects a signin code used for signup", async () => {
    const challenge = await startChallenge("signin", KNOWN);
    await post("/auth/signup/verify", { ...challenge, firstName: "Ada" }).expect(401);
  });

  it("rejects an expired code", async () => {
    const challenge = await startChallenge("signin", KNOWN);
    await owner.authChallenge.update({
      where: { id: challenge.challengeId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await post("/auth/signin/verify", challenge).expect(401);
  });

  it("answers every kind of failed code the same way", async () => {
    const wrong = await startChallenge("signin", KNOWN);
    const [wrongCode] = wrongCodes(wrong.code, 1);
    const used = await startChallenge("signin", KNOWN);
    await post("/auth/signin/verify", used).expect(200);

    const bodies = [];
    for (const body of [
      { ...wrong, code: wrongCode },
      used,
      { challengeId: "00000000-0000-4000-8000-000000000000", code: "123456" },
    ]) {
      bodies.push((await post("/auth/signin/verify", body).expect(401)).body);
    }
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  it("records the address the trusted proxy saw, not the one the client claimed", async () => {
    const res = await post("/auth/signin/start", { email: KNOWN }, "6.6.6.6, 198.51.100.7");
    const { ipAddress } = await owner.authChallenge.findUniqueOrThrow({
      where: { id: res.body.challengeId },
    });
    expect(ipAddress).toBe("198.51.100.7");
  });
});

describe("starting sign-in", () => {
  const operations: string[] = [];

  beforeAll(async () => {
    await start({ TRUSTED_PROXY_HOPS: "1" });
    app?.get(SystemDbService).$use((params, next) => {
      operations.push([params.model, params.action].filter(Boolean).join("."));
      return next(params);
    });
  });
  afterAll(stop);

  async function startSignin(email: string) {
    operations.length = 0;
    const emailsBefore = ses.requests.length;
    const res = await post("/auth/signin/start", { email });
    const emails = ses.requests.slice(emailsBefore);
    return { status: res.status, body: res.body, operations: [...operations], emails };
  }

  it("tells only the owner of the address that there is no account", async () => {
    const known = await startSignin(KNOWN);
    const unknown = await startSignin("nobody@example.com");

    expect(known.emails).toMatchObject([
      { to: KNOWN, text: expect.stringMatching(/Your code is \d{6}\./) },
    ]);
    expect(unknown.emails).toMatchObject([
      {
        to: "nobody@example.com",
        text: expect.stringContaining("There is no account for this email"),
      },
    ]);
    expect(unknown.emails[0]?.text).not.toMatch(/\d{6}/);

    for (const result of [known, unknown]) {
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ challengeId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    }
    expect(known.operations.length).toBeGreaterThan(0);
    expect(unknown.operations).toEqual(known.operations);
  });

  it("sends an unknown address at most 3 messages an hour, and still does the same work", async () => {
    const known = await startSignin(KNOWN);
    // The same mailbox, however it is typed.
    const typed = ["Limit_ed@example.com", "limit_ed@example.com", "LIMIT_ED@example.com"];
    for (const email of typed) expect((await startSignin(email)).emails[0]?.to).toBe(email);

    const fourth = await startSignin("limit_ed@example.com");
    expect(fourth.emails.map((e) => e.to)).toEqual([DISCARDED]);
    expect(fourth.status).toBe(200);
    expect(Object.keys(fourth.body)).toEqual(Object.keys(known.body));
    expect(fourth.operations).toEqual(known.operations);

    // Others are not affected, and nor is this address an hour later.
    expect((await startSignin("limitXed@example.com")).emails[0]?.to).toBe("limitXed@example.com");
    await owner.authChallenge.updateMany({
      where: { email: { in: typed } },
      data: { createdAt: new Date(Date.now() - 61 * 60_000) },
    });
    expect((await startSignin("limit_ed@example.com")).emails[0]?.to).toBe("limit_ed@example.com");
  });

  it("keeps the limit when the requests arrive together", async () => {
    const email = "together@example.com";
    await Promise.all(Array.from({ length: 10 }, () => post("/auth/signin/start", { email })));
    expect(ses.requests).toHaveLength(10);
    expect(ses.requests.filter((r) => r.to === email).length).toBeLessThanOrEqual(3);
  });

  it("does not limit the codes sent to someone with an account", async () => {
    for (let i = 0; i < 5; i++) expect((await startSignin(KNOWN)).emails[0]?.to).toBe(KNOWN);
  });

  it("returns 503 email_unavailable when sending fails, whoever asked", async () => {
    const unknown = "down@example.com";
    const logged = vi.spyOn(Logger.prototype, "error").mockReturnValue(undefined);
    ses.reply = "reject";
    const results = [await startSignin(KNOWN)];
    for (let i = 0; i < 4; i++) results.push(await startSignin(unknown));
    for (const result of results) {
      expect(result.status).toBe(503);
      expect(result.body).toEqual({ error: "email_unavailable" });
      expect(result.operations).toEqual(results[0]?.operations);
      expect(result.emails).toHaveLength(1);
    }
    expect(results.at(-1)?.emails[0]?.to).toBe(DISCARDED);

    const signup = await post("/auth/signup/start", { email: unknown });
    expect(signup.status).toBe(503);
    expect(signup.body).toEqual({ error: "email_unavailable" });
    expect(logged).toHaveBeenCalledWith("email not sent: MessageRejected");
  });

  it("gives up on a slow email service before the client does", async () => {
    const logged = vi.spyOn(Logger.prototype, "error").mockReturnValue(undefined);
    ses.reply = "hang";
    const started = Date.now();
    const res = await post("/auth/signin/start", { email: KNOWN });
    expect(res.status).toBe(503);
    expect(logged).toHaveBeenCalledTimes(1);
    // The app's own client stops waiting after 10 seconds.
    expect(Date.now() - started).toBeLessThan(9_500);
  });
});

describe("rate limits", () => {
  afterEach(stop);

  it("ignores a forged X-Forwarded-For when TRUSTED_PROXY_HOPS=0", async () => {
    await start({ TRUSTED_PROXY_HOPS: "0" });
    const statuses = [];
    for (let i = 1; i <= 11; i++) {
      const res = await post("/auth/signin/start", { email: KNOWN }, `203.0.113.${i}`);
      statuses.push(res.status);
    }
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
  });

  it("allows other routes far more than sign-in", async () => {
    await start({});
    const server = app?.getHttpServer();
    const statuses = [];
    for (let i = 0; i < 301; i++) {
      statuses.push((await request(server).get("/health/live")).status);
    }
    expect(statuses.filter((s) => s === 200)).toHaveLength(300);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("settings", () => {
  afterEach(stop);

  const PRODUCTION = { NODE_ENV: "production", OTP_SECRET: "x".repeat(32) };

  it("starts in production when everything is set", () => start(PRODUCTION));

  it.each([
    ["with DEV_PRINT_OTP=1", { DEV_PRINT_OTP: "1" }, "DEV_PRINT_OTP"],
    ["without email configured", { SES_REGION: "" }, "email"],
    ["without a sender address", { SES_FROM_ADDRESS: "" }, "SES_FROM_ADDRESS"],
    ["without OTP_SECRET", { OTP_SECRET: "" }, "OTP_SECRET"],
    ["with a short OTP_SECRET", { OTP_SECRET: "x".repeat(31) }, "OTP_SECRET"],
    ["with a TRUSTED_PROXY_HOPS that is not a number", { TRUSTED_PROXY_HOPS: "all" }, "HOPS"],
  ])("refuses to start in production %s", async (_case, env, message) => {
    await expect(start({ ...PRODUCTION, ...env })).rejects.toThrow(message);
  });
});
