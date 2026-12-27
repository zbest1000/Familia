// The regular sweep deletes sign-in codes and what belongs to them, with the addresses in
// them, once no limit counts them any more. It must not give anyone more guesses or codes.

import { randomUUID } from "node:crypto";

import { Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMAIL_GUESSES_COUNT_FOR_MS } from "../src/auth/otp.service";
import { APP_GUESSES_COUNT_FOR_MS } from "../src/auth/totp.service";
import { SystemDbService } from "../src/common/system-db.service";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { type SignInFlow, signInFlow } from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let sweep: DocumentSweepService;
let flow: SignInFlow;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, {
    TRUSTED_PROXY_HOPS: "1",
    OCR_QUEUE_NAME: `ocr-test-${randomUUID()}`,
  });
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  sweep = app.get(DocumentSweepService, { strict: false });
  flow = signInFlow(app, ses);
});

beforeEach(async () => {
  await owner.authChallenge.deleteMany();
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = { ...originalEnv };
});

const ago = (ms: number) => new Date(Date.now() - ms);

/** A row that was made this long ago, as the API makes them. */
function row(purpose: string, age: number, more: object = {}) {
  return {
    email: "x@example.com",
    ipAddress: "192.0.2.1",
    codeHash: "00".repeat(32),
    purpose,
    createdAt: ago(age),
    expiresAt: ago(age - 10 * MINUTE),
    ...more,
  } satisfies Prisma.AuthChallengeCreateManyInput;
}

describe("a code", () => {
  it.each([
    ["signup", EMAIL_GUESSES_COUNT_FOR_MS],
    ["signin", EMAIL_GUESSES_COUNT_FOR_MS],
    ["fresh", EMAIL_GUESSES_COUNT_FOR_MS],
    ["second_step", APP_GUESSES_COUNT_FOR_MS],
    ["fresh_totp", APP_GUESSES_COUNT_FOR_MS],
    // Nobody knows what counts it, so it stays as long as any other.
    ["something_new", APP_GUESSES_COUNT_FOR_MS],
  ])("%s stays while a limit counts it, used or not, and then goes", async (purpose, counts) => {
    const used = { consumedAt: new Date() };
    const counted = [row(purpose, counts - MINUTE), row(purpose, counts - MINUTE, used)];
    await owner.authChallenge.createMany({ data: [...counted, row(purpose, 0)] });
    expect((await sweep.run()).codesDeleted).toBe(0);
    expect(await owner.authChallenge.count()).toBe(3);

    const day = 25 * HOUR;
    await owner.authChallenge.createMany({
      data: [row(purpose, counts + day), row(purpose, counts + day, used)],
    });
    expect((await sweep.run()).codesDeleted).toBe(2);
    expect(await owner.authChallenge.count({ where: { createdAt: { lt: ago(counts) } } })).toBe(0);
    expect(await owner.authChallenge.count()).toBe(3);
  });

  it("does not become easier to guess because of the sweep", async () => {
    const email = "guessed@example.com";
    // The 30 wrong guesses that make codes long, at the very end of the time they count.
    const guesses = row("signup", EMAIL_GUESSES_COUNT_FOR_MS - MINUTE, { email, attempts: 5 });
    await owner.authChallenge.createMany({ data: Array.from({ length: 6 }, () => guesses) });
    await sweep.run();
    expect((await flow.signupCode(email)).code).toMatch(/^\w{4}-\w{4}-\w{4}$/);
  });

  it("from an authenticator app, and the codes for losing it, go on working", async () => {
    const email = "app@example.com";
    await createUser(db, email);
    const { recoveryCodes } = await flow.turnOn(await flow.signInOnPhone(email));
    await owner.authChallenge.updateMany({ data: { createdAt: ago(30 * 24 * HOUR) } });
    await sweep.run();
    expect(await owner.authChallenge.count()).toBe(0); // the setup too
    const id = await flow.secondStepId(email);
    await flow.secondStep(id, recoveryCodes[0] ?? "").expect(200);
  });
});

it("a confirmed email goes as soon as its 30 minutes are over", async () => {
  const left = (ms: number) => ({ expiresAt: new Date(Date.now() + ms) });
  await owner.authChallenge.createMany({
    data: [
      row("signup_confirmed", 30 * MINUTE, left(-1000)),
      row("signup_confirmed", 29 * MINUTE, { ...left(MINUTE), email: "y@example.com" }),
    ],
  });
  expect((await sweep.run()).codesDeleted).toBe(1);
  expect(await owner.authChallenge.findMany()).toMatchObject([{ email: "y@example.com" }]);
});

it("deletes a large number too, with several servers at once, and logs only how many", async () => {
  const log = vi.spyOn(Logger.prototype, "log");
  const warn = vi.spyOn(Logger.prototype, "warn");
  await owner.authChallenge.createMany({
    data: Array.from({ length: 2300 }, () => row("signin", 48 * HOUR)),
  });
  await owner.authChallenge.create({ data: row("signin", HOUR) });
  const runs = await Promise.all([sweep.run(), sweep.run(), sweep.run()]);
  expect(runs.reduce((sum, { codesDeleted }) => sum + codesDeleted, 0)).toBe(2300);
  expect(await owner.authChallenge.count()).toBe(1);
  expect(warn).not.toHaveBeenCalled();
  expect(log.mock.calls.length).toBeGreaterThan(0);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/example\.com|192\.0\.2/);
});

it("is the only way for the sign-in role to delete a code, and leaves new ones", async () => {
  const system = app.get(SystemDbService, { strict: false });
  await owner.authChallenge.createMany({
    data: [row("signin", 0), row("signin", 48 * HOUR), row("second_step", 0)],
  });
  expect(await system.authChallenge.deleteMany()).toEqual({ count: 0 });
  expect(await system.$queryRaw`SELECT app.delete_old_codes(1000) AS count`).toEqual([
    { count: 1 },
  ]);
  expect(await owner.authChallenge.count()).toBe(2);
});
