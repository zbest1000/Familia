// Sign-in codes: used once, hard to guess, honest when email fails, and no hint
// about who has an account.

import { randomBytes, randomInt } from "node:crypto";

import { decryptField, encryptField } from "@familia/crypto";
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

async function start(env: Record<string, string | undefined>): Promise<void> {
  Object.assign(process.env, ses.env);
  for (const [name, value] of Object.entries(env)) {
    // eslint-disable-next-line security/detect-object-injection -- names from this file
    if (value === undefined) delete process.env[name];
    // eslint-disable-next-line security/detect-object-injection -- names from this file
    else process.env[name] = value;
  }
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
    String((Number(right.replace("-", "")) + i + 1) % 100_000_000).padStart(8, "0"),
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
    for (let round = 0; round < 10; round++) {
      // Someone new each time: the limit per person comes later.
      const email = `parallel${round}@example.com`;
      await createUser(db, email);
      const { challengeId, code } = await startChallenge("signin", email);
      const wrong = await Promise.all(
        wrongCodes(code, 20).map((c) => post("/auth/signin/verify", { challengeId, code: c })),
      );
      expect(wrong.map((r) => r.status)).toEqual(Array(20).fill(401));
      await post("/auth/signin/verify", { challengeId, code }).expect(401);
      const challenge = await owner.authChallenge.findUniqueOrThrow({ where: { id: challengeId } });
      expect(challenge).toMatchObject({ attempts: 5, consumedAt: null });
    }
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
      { challengeId: "00000000-0000-4000-8000-000000000000", code: "12345678" },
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

describe("many wrong codes for one person", () => {
  // What each code check asked of the database, and how many wrong guesses it saw.
  const operations: string[] = [];
  let guessesSeen: number[] = [];

  beforeAll(async () => {
    await start({ TRUSTED_PROXY_HOPS: "1" });
    app?.get(SystemDbService).$use(async (params, next) => {
      operations.push([params.model, params.action].filter(Boolean).join("."));
      const result = await next(params);
      if (params.action === "aggregate") guessesSeen.push(result._sum.attempts ?? 0);
      return result;
    });
  });
  afterAll(stop);

  // Emails show codes in groups of four.
  const SHORT_CODE = /^\d{4}-\d{4}$/;
  const LONG_CODE = /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;

  /** Sends 5 wrong codes to each of `challenges` codes, all at once. */
  async function guess(email: string, challenges: number): Promise<void> {
    const guesses = [];
    for (let i = 0; i < challenges; i++) {
      const purpose = i % 2 ? "signup" : "signin";
      const res = await post(`/auth/${purpose}/start`, { email }).expect(200);
      const { challengeId } = res.body;
      // No code matches this, so a guess is never right by chance.
      await owner.authChallenge.update({
        where: { id: challengeId },
        data: { codeHash: "00".repeat(32) },
      });
      for (const code of ["00000000", "11111111", "22222222", "33333333", "44444444"]) {
        guesses.push({ path: `/auth/${purpose}/verify`, challengeId, code });
      }
    }
    guessesSeen = [];
    const responses = await Promise.all(
      guesses.map(({ path, ...body }) => post(path, { ...body, firstName: "Mallory" })),
    );
    expect(new Set(responses.map((r) => r.status))).toEqual(new Set([401]));
  }

  it("compares 30 guesses at eight-digit codes, however many arrive together", async () => {
    for (const [round, known] of [true, false, true].entries()) {
      const email = `guessed${round}@example.com`;
      if (known) await createUser(db, email);
      await guess(email, 12);
      // Each of the 60 saw all those before it, so only 30 were below the limit.
      expect(guessesSeen.sort((a, b) => a - b)).toEqual(Array.from({ length: 60 }, (_, i) => i));
    }
  });

  it("accepts the right eight-digit code after 29 wrong guesses, but not after 30", async () => {
    for (const [wrong, status] of [
      [29, 200],
      [30, 401],
    ] as const) {
      const email = `after${wrong}@example.com`;
      await createUser(db, email);
      const challenge = await startChallenge("signin", email);
      await guess(email, 5);
      const { challengeId, code } = await startChallenge("signin", email);
      for (const guessed of wrongCodes(code, wrong - 25)) {
        await post("/auth/signin/verify", { challengeId, code: guessed }).expect(401);
      }
      await post("/auth/signin/verify", challenge).expect(status);
    }
  });

  it("does the same work to refuse a code past the limit as for any wrong code", async () => {
    const [fresh, guessed] = ["work-fresh@example.com", "work-guessed@example.com"];
    const challenges = [];
    for (const email of [fresh, guessed]) {
      await createUser(db, email);
      challenges.push(await startChallenge("signin", email));
    }
    await guess(guessed, 6);

    async function check(challengeId: string, code: string) {
      operations.length = 0;
      const { status, body } = await post("/auth/signin/verify", { challengeId, code });
      const { attempts, consumedAt } = await owner.authChallenge.findUniqueOrThrow({
        where: { id: challengeId },
      });
      return { status, body, operations: [...operations], attempts, consumedAt };
    }

    const [usual, refused] = challenges;
    if (!usual || !refused) throw new Error("no challenge");
    // The sixth is one more than a code allows. The right code comes first, and
    // past the limit it must look like a wrong one.
    const [wrong] = wrongCodes(usual.code, 1);
    for (const code of [refused.code, ...wrongCodes(refused.code, 5)]) {
      const expected = await check(usual.challengeId, wrong ?? "");
      expect(expected).toMatchObject({ status: 401, consumedAt: null });
      expect(expected.operations).toContain("AuthChallenge.updateMany");
      expect(await check(refused.challengeId, code)).toEqual(expected);
    }

    // The form of the code makes no difference either.
    const usualLong = await check(usual.challengeId, "AAAA-AAAA-AAAA");
    expect(await check(refused.challengeId, "AAAA-AAAA-AAAA")).toEqual(usualLong);
    expect(await check(refused.challengeId, "00000000")).toEqual(usualLong);
  });

  it("never blocks the owner: refuses eight-digit codes, and sends long ones that work", async () => {
    const email = "target@example.com";
    await createUser(db, email);
    const first = await startChallenge("signin", email);
    expect(first.code).toMatch(SHORT_CODE);
    await guess(email, 6);

    const refused = await post("/auth/signin/verify", first).expect(401);
    const unknown = { challengeId: "00000000-0000-4000-8000-000000000000", code: "12345678" };
    const usual = await post("/auth/signin/verify", unknown).expect(401);
    expect(refused.body).toEqual(usual.body);

    for (const type of [
      (code: string) => code,
      (code: string) => ` ${code.toLowerCase().replaceAll("-", " ")} `,
      (code: string) => code.replaceAll("-", ""),
    ]) {
      const { challengeId, code } = await startChallenge("signin", email);
      expect(code).toMatch(LONG_CODE);
      await post("/auth/signin/verify", { challengeId, code: type(code) }).expect(200);
    }

    // Guesses at long codes are still limited to 5 for each.
    const { challengeId, code } = await startChallenge("signin", email);
    await Promise.all(
      Array.from({ length: 10 }, () =>
        post("/auth/signin/verify", { challengeId, code: "AAAA-AAAA-AAAA" }).expect(401),
      ),
    );
    await post("/auth/signin/verify", { challengeId, code }).expect(401);
    expect((await owner.authChallenge.findUnique({ where: { id: challengeId } }))?.attempts).toBe(
      5,
    );
    await post("/auth/signin/verify", await startChallenge("signin", email)).expect(200);
  });

  it("does not say that the code is longer, whoever asks", async () => {
    const [known, unknown, fresh] = ["long@example.com", "nobody-long@example.com", KNOWN];
    await createUser(db, known);
    await guess(known, 6);
    await guess(unknown, 6);
    const responses = [];
    for (const email of [known, unknown, fresh]) {
      const { status, body } = await post("/auth/signin/start", { email });
      responses.push({ status, body: { ...body, challengeId: "id" } });
    }
    expect(responses[1]).toEqual(responses[0]);
    expect(responses[2]).toEqual(responses[0]);
    const signup = await startChallenge("signup", unknown);
    expect(signup.code).toMatch(LONG_CODE);
  });

  it("goes back to eight digits a day later", async () => {
    const email = "later@example.com";
    await createUser(db, email);
    await guess(email, 6);
    expect((await startChallenge("signin", email)).code).toMatch(LONG_CODE);
    await owner.authChallenge.updateMany({
      where: { email },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60_000) },
    });
    expect((await startChallenge("signin", email)).code).toMatch(SHORT_CODE);
  });

  it("does not count codes that were right", async () => {
    const email = "frequent@example.com";
    await createUser(db, email);
    for (let i = 0; i < 31; i++) {
      await post("/auth/signin/verify", await startChallenge("signin", email)).expect(200);
    }
    expect((await startChallenge("signin", email)).code).toMatch(SHORT_CODE);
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
      { to: KNOWN, text: expect.stringMatching(/Your code is \d{4}-\d{4}\./) },
    ]);
    expect(unknown.emails).toMatchObject([
      {
        to: "nobody@example.com",
        text: expect.stringContaining("There is no account for this email"),
      },
    ]);
    expect(unknown.emails[0]?.text).not.toMatch(/\d{4}/);

    for (const result of [known, unknown]) {
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ challengeId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    }
    expect(known.operations.length).toBeGreaterThan(0);
    expect(unknown.operations).toEqual(known.operations);
  });

  it("sends an unknown address at most 3 messages an hour, and still does the same work", async () => {
    const known = await startSignin(KNOWN);
    const email = "limit_ed@example.com";
    // The same mailbox, however it is typed.
    for (const typed of ["Limit_ed@example.com", email, " LIMIT_ED@example.com"]) {
      expect((await startSignin(typed)).emails[0]?.to).toBe(email);
    }

    const fourth = await startSignin(email);
    expect(fourth.emails.map((e) => e.to)).toEqual([DISCARDED]);
    expect(fourth.status).toBe(200);
    expect(Object.keys(fourth.body)).toEqual(Object.keys(known.body));
    expect(fourth.operations).toEqual(known.operations);

    // Others are not affected, and nor is this address an hour later.
    expect((await startSignin("limitxed@example.com")).emails[0]?.to).toBe("limitxed@example.com");
    await owner.authChallenge.updateMany({
      where: { email },
      data: { createdAt: new Date(Date.now() - 61 * 60_000) },
    });
    expect((await startSignin(email)).emails[0]?.to).toBe(email);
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

  const FIELD_KEY = randomBytes(32).toString("base64");
  const SHORT_KEY = randomBytes(31).toString("base64");
  // Each secret has exactly the shortest length allowed.
  const SECRETS = {
    OTP_SECRET: "x".repeat(32),
    JWT_SECRET: "y".repeat(32),
    WEB_PROXY_SECRET: "z".repeat(32),
    WEB_ORIGINS: "https://app.familia.example",
    FIELD_KEYS: `a:${FIELD_KEY}`,
    REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
    S3_REGION: "us-east-1",
    S3_BUCKET: "documents",
    SUPPORT_EMAIL: "support@example.com",
    TESTERS_ONLY: "1",
  };

  // Only "development" and "test" are relaxed. A typing mistake must not be.
  const LIVE = ["production", "Production", "prod", "production ", "Development", "", undefined];
  const UNSAFE: [string, Record<string, string | undefined>, string][] = [
    ["with DEV_PRINT_OTP=1", { DEV_PRINT_OTP: "1" }, "DEV_PRINT_OTP"],
    ["without email configured", { SES_REGION: "" }, "email"],
    ["without a sender address", { SES_FROM_ADDRESS: "" }, "SES_FROM_ADDRESS"],
    ["without OTP_SECRET", { OTP_SECRET: "" }, "OTP_SECRET"],
    ["with no OTP_SECRET at all", { OTP_SECRET: undefined }, "OTP_SECRET"],
    ["with a short OTP_SECRET", { OTP_SECRET: "x".repeat(31) }, "OTP_SECRET"],
    ["without JWT_SECRET", { JWT_SECRET: "" }, "JWT_SECRET"],
    ["with no JWT_SECRET at all", { JWT_SECRET: undefined }, "JWT_SECRET"],
    ["with a JWT_SECRET of one character", { JWT_SECRET: "x" }, "JWT_SECRET"],
    ["with a short JWT_SECRET", { JWT_SECRET: "x".repeat(31) }, "JWT_SECRET"],
    ["with the example JWT_SECRET", { JWT_SECRET: "change-me-in-prod" }, "JWT_SECRET"],
    ["with the old default JWT_SECRET", { JWT_SECRET: "dev-only-change-me" }, "JWT_SECRET"],
    ["without FIELD_KEYS", { FIELD_KEYS: "" }, "Refusing to start: FIELD_KEYS"],
    ["with no FIELD_KEYS at all", { FIELD_KEYS: undefined }, "Refusing to start: FIELD_KEYS"],
    ["with FIELD_KEYS that are no keys", { FIELD_KEYS: "change-me-in-prod" }, "FIELD_KEYS entry 1"],
    ["with a short key", { FIELD_KEYS: `a:${SHORT_KEY}` }, "FIELD_KEYS entry 1"],
    [
      "with a bad second key",
      { FIELD_KEYS: `a:${FIELD_KEY},b:${SHORT_KEY}` },
      "FIELD_KEYS entry 2",
    ],
    ["without WEB_ORIGINS", { WEB_ORIGINS: "" }, "WEB_ORIGINS"],
    ["with no WEB_ORIGINS at all", { WEB_ORIGINS: undefined }, "WEB_ORIGINS"],
    ["with an empty list of WEB_ORIGINS", { WEB_ORIGINS: " , " }, "WEB_ORIGINS"],
    ["with any origin allowed", { WEB_ORIGINS: "*" }, "WEB_ORIGINS"],
    ["with a page in WEB_ORIGINS", { WEB_ORIGINS: "https://app.familia.example/" }, "WEB_ORIGINS"],
    ["without WEB_PROXY_SECRET", { WEB_PROXY_SECRET: "" }, "WEB_PROXY_SECRET"],
    ["with no WEB_PROXY_SECRET at all", { WEB_PROXY_SECRET: undefined }, "WEB_PROXY_SECRET"],
    ["with a short WEB_PROXY_SECRET", { WEB_PROXY_SECRET: "x".repeat(31) }, "WEB_PROXY_SECRET"],
    ["with a TRUSTED_PROXY_HOPS that is not a number", { TRUSTED_PROXY_HOPS: "all" }, "HOPS"],
  ];

  describe.each(LIVE)("with NODE_ENV=%j", (NODE_ENV) => {
    it("starts when everything is set", () => start({ ...SECRETS, NODE_ENV }));

    it.each(UNSAFE)("refuses to start %s", async (_case, env, message) => {
      await expect(start({ ...SECRETS, NODE_ENV, ...env })).rejects.toThrow(message);
    });
  });

  it.each(["development", "test"])("refuses malformed FIELD_KEYS with NODE_ENV=%s", (NODE_ENV) =>
    expect(start({ NODE_ENV, FIELD_KEYS: `a:${SHORT_KEY}` })).rejects.toThrow("FIELD_KEYS entry 1"),
  );

  it("encrypts with a key of its own when development has none", async () => {
    await start({ NODE_ENV: "development", FIELD_KEYS: undefined, SES_REGION: "" });
    expect(decryptField(encryptField("text", "context"), "context")).toBe("text");
  });

  it.each(["development", "test"])("starts with NODE_ENV=%s and no settings", (NODE_ENV) =>
    start({
      NODE_ENV,
      OTP_SECRET: undefined,
      JWT_SECRET: undefined,
      WEB_ORIGINS: undefined,
      WEB_PROXY_SECRET: undefined,
      FIELD_KEYS: undefined,
      SES_REGION: "",
      DEV_PRINT_OTP: "1",
    }),
  );
});
