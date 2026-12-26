// The real API for browser tests (apps/web/e2e), with its own test database and
// a stand-in for the email service. Removes all of it when it is stopped.
//
//   node --import tsx tests/support/e2e-api.ts    after `pnpm --filter @familia/api build`
//
// Settings: PORT for the API, CONTROL_PORT for what the tests need to know, and
// the API's own settings, such as WEB_ORIGINS.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import { Queue } from "bullmq";
import IORedis from "ioredis";

import { createTestDb } from "./db";
import { startFakeSes } from "./fake-ses";

async function main(): Promise<void> {
  const db = await createTestDb();
  const ses = await startFakeSes();
  const owner = new PrismaClient({ datasourceUrl: db.ownerUrl });

  const uploads = await mkdtemp(join(tmpdir(), "familia-e2e-"));
  // A queue of its own: other workers on this Redis server must not take the jobs.
  const queueName = `ocr-e2e-${randomBytes(4).toString("hex")}`;

  const { MIGRATION_DATABASE_URL: _owner, ...inherited } = process.env;
  const api = spawn(process.execPath, [join(__dirname, "../../dist/main.js")], {
    env: {
      ...inherited,
      ...ses.env,
      NODE_ENV: "test",
      DATABASE_URL: db.appUrl,
      SYSTEM_DATABASE_URL: db.systemUrl,
      JWT_SECRET: randomBytes(32).toString("hex"),
      OTP_SECRET: randomBytes(32).toString("hex"),
      LOCAL_STORAGE_ROOT: uploads,
      OCR_QUEUE_NAME: queueName,
    },
    stdio: "inherit",
  });

  const control = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://control.invalid");
      const email = url.searchParams.get("email") ?? "";
      if (url.pathname === "/code") {
        // As the person sees it in the email.
        const text = ses.requests.filter((r) => r.to === email).at(-1)?.text ?? "";
        return /^Your code is (\S+)\.$/m.exec(text)?.[1] ?? "";
      }
      if (url.pathname === "/guessed") {
        // As after many wrong guesses: the next code is a long one.
        await owner.authChallenge.create({
          data: { email, codeHash: "", purpose: "signin", attempts: 30, expiresAt: new Date() },
        });
        return "";
      }
      res.statusCode = 404;
      return "";
    })().then(
      (body) => res.end(body),
      () => res.writeHead(500).end(),
    );
  }).listen(Number(process.env.CONTROL_PORT), "127.0.0.1");

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    control.close();
    if (api.exitCode === null && api.signalCode === null) {
      const exited = new Promise((resolve) => api.once("exit", resolve));
      api.kill("SIGTERM");
      await exited;
    }
    const redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: null,
    });
    const queue = new Queue(queueName, { connection: redis });
    await queue.obliterate({ force: true });
    await queue.close();
    await redis.quit();
    await rm(uploads, { recursive: true, force: true });
    await owner.$disconnect();
    await ses.close();
    await db.drop();
    process.exit();
  };
  process.on("SIGTERM", () => void stop());
  process.on("SIGINT", () => void stop());
  api.once("exit", () => void stop());
}

void main();
