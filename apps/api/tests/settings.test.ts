// The API's own settings. The ones that sign-in needs are in otp.test.ts, and the
// ones that several servers share are in packages/observability/tests.

import { randomBytes } from "node:crypto";
import { type AddressInfo, createServer, type Server } from "node:net";
import { inspect } from "node:util";

import { Logger } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { logLevelSetting, wholeNumberSetting } from "../src/common/environment";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { startWorker } from "./support/worker";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db?.drop());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** The error that stopped the API, or "started". */
async function start(env: Record<string, string | undefined>): Promise<string> {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  try {
    const app = await createTestApp(db, ["error", "warn"]);
    await app.close();
    return "started";
  } catch (err) {
    return (err as Error).message;
  }
}

const LIVE = {
  NODE_ENV: "production",
  JWT_SECRET: randomBytes(32).toString("hex"),
  OTP_SECRET: randomBytes(32).toString("hex"),
  WEB_PROXY_SECRET: randomBytes(32).toString("hex"),
  REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
  SES_REGION: "us-east-1",
  SES_FROM_ADDRESS: "sender@example.com",
  S3_REGION: "us-east-1",
  S3_BUCKET: "documents",
  AWS_ACCESS_KEY_ID: "id",
  AWS_SECRET_ACCESS_KEY: "key",
  SUPPORT_EMAIL: "support@example.com",
  TESTERS_ONLY: "1",
};

it("starts in production when everything is set", async () => {
  expect(await start(LIVE)).toBe("started");
});

it.each([
  ["REDIS_URL", { REDIS_URL: undefined }],
  ["REDIS_URL", { REDIS_URL: "redis://default:12/34@localhost:6379" }],
  ["S3_BUCKET", { S3_BUCKET: "" }],
  ["S3_REGION", { S3_REGION: undefined }],
  ["JWT_SECRET and OTP_SECRET must be different", { OTP_SECRET: LIVE.JWT_SECRET }],
  ["WEB_PROXY_SECRET and JWT_SECRET must be different", { WEB_PROXY_SECRET: LIVE.JWT_SECRET }],
  ["WEB_PROXY_SECRET and OTP_SECRET must be different", { WEB_PROXY_SECRET: LIVE.OTP_SECRET }],
])("refuses to start in production, naming %s (%o)", async (expected, env) => {
  const message = await start({ ...LIVE, ...env });
  expect(message).toContain("Refusing to start: ");
  expect(message).toContain(expected);
  expect(message).not.toContain(LIVE.JWT_SECRET);
  expect(message).not.toContain(LIVE.OTP_SECRET);
});

it.each(["15m", "1.5", "-1", "0", "9e9", "0x10", " 900", "31536001"])(
  "refuses a sign-in that lasts %j seconds",
  async (value) => {
    for (const name of ["JWT_ACCESS_TTL_SECONDS", "JWT_REFRESH_TTL_SECONDS"]) {
      expect(await start({ [name]: value })).toContain(
        `Refusing to start: ${name} must be a whole number`,
      );
      vi.unstubAllEnvs();
    }
  },
);

it("reads PORT and LOG_LEVEL, or says which one is wrong", () => {
  const port = (value?: string) =>
    wholeNumberSetting(value, "PORT", { otherwise: 3000, min: 1, max: 65535 });
  expect([port(), port(""), port("8080")]).toEqual([3000, 3000, 8080]);
  expect(() => port("abc")).toThrow("Refusing to start: PORT must be a whole number");
  expect(() => port("70000")).toThrow("PORT");
  expect([logLevelSetting(undefined), logLevelSetting("debug")]).toEqual(["info", "debug"]);
  expect(() => logLevelSetting("verbose")).toThrow("Refusing to start: LOG_LEVEL must be one of");
});

// ─── Redis with another password ──────────────────────────────────────

/** Refuses every password, as Redis does. */
async function strictRedis(): Promise<{ server: Server; url: string }> {
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      const commands = chunk.toString().match(/^\*\d+/gm) ?? [];
      socket.write(commands.map(() => "-WRONGPASS invalid username-password pair\r\n").join(""));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return { server, url: `redis://default:hunter2-secret@127.0.0.1:${port}` };
}

it("never logs the Redis password when Redis refuses it", async () => {
  const redis = await strictRedis();
  vi.stubEnv("REDIS_URL", redis.url);
  const printed: unknown[] = [];
  for (const method of ["log", "warn", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void printed.push(...args));
    vi.spyOn(Logger.prototype, method).mockImplementation((...args) => void printed.push(...args));
  }
  const app = await createTestApp(db, ["error", "warn"]);
  const worker = startWorker({ WORKER_DATABASE_URL: db.workerUrl, REDIS_URL: redis.url });
  try {
    const api = () => inspect(printed, { depth: 10, maxArrayLength: null });
    await vi.waitFor(() => expect(api()).toContain("WRONGPASS"), { timeout: 10_000 });
    await vi.waitFor(() => expect(worker.output()).toContain("WRONGPASS"), { timeout: 10_000 });
    expect(api()).not.toContain("hunter2");
    expect(worker.output()).not.toContain("hunter2");
  } finally {
    const exited = new Promise((done) => worker.child.once("exit", done));
    worker.child.kill("SIGKILL");
    await exited;
    redis.server.close();
    void app.close().catch(() => {});
  }
});
