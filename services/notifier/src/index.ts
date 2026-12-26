// Notifier worker. Processes the `notifications` queue and dispatches
// push (APNs/FCM) and email (SES).
//
// Resilience: see ../../README.md and docs/16. This worker is non-critical:
// failures retry per BullMQ defaults, in-app inbox covers the gap.
//
// Connection: supports both rediss:// (TLS, used by Upstash) and redis://
// (plain, used by local Redis or Memurai). ioredis reads all of it from the URL.

// MUST be the first import: starts the OTel SDK before any HTTP/Redis
// modules load so auto-instrumentation can patch them.
import "@familia/observability/init";

import { familyEnabled } from "@familia/domain";
import { redisUrl } from "@familia/observability";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import pino from "pino";

import { dispatch, type NotificationJob } from "./dispatch.js";

const log = pino({ name: "notifier" });

// Read first, so that a wrong value stops the worker before it takes any job.
const REDIS_URL = redisUrl(process.env);
const FAMILY_ENABLED = familyEnabled(process.env.FAMILY_ENABLED);

// Takes all of the URL: the database number too, and TLS from rediss://.
const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null, // BullMQ requirement
  enableReadyCheck: false,
});

// Only the message of an error: the one for a wrong password holds the password. BullMQ
// prints all of it for a queue or a worker that has no listener of its own.
const logRedisError = (err: Error) => log.warn({ err: err.message }, "redis error");
connection.on("error", logRedisError);
connection.on("connect", () =>
  log.info(
    { host: connection.options.host, tls: Boolean(connection.options.tls) },
    "redis connected",
  ),
);

export const notificationsQueue = new Queue<NotificationJob>("notifications", {
  connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 60_000 }, // 1m, 2m, 4m, 8m, 16m
    removeOnComplete: { age: 24 * 3600, count: 1000 },
    removeOnFail: { age: 7 * 24 * 3600 }, // keep failures for forensics
  },
});

notificationsQueue.on("error", logRedisError);

export function startNotifierWorker() {
  const worker = new Worker<NotificationJob>(
    "notifications",
    async (job) => {
      // Sprint-0: log the dispatch with zero medical content (just channel,
      // recipient, copy key). Real APNs / FCM / SES integrations land in the
      // Phase 2 sprint per docs/10.
      const result = dispatch(job.data, {
        familyEnabled: FAMILY_ENABLED,
        send: ({ channel, recipientUserId, copyKey }) =>
          log.info(
            { jobId: job.id, channel, recipientUserId, copyKey, attempt: job.attemptsMade + 1 },
            "dispatching notification",
          ),
      });
      return { result, dispatchedAt: new Date().toISOString() };
    },
    {
      connection,
      concurrency: 10,
    },
  );

  worker.on("error", logRedisError);
  worker.on("failed", (job, err) => {
    log.warn(
      { jobId: job?.id, err: err.message, attempt: job?.attemptsMade },
      "notification failed",
    );
  });
  worker.on("completed", (job) => {
    log.info({ jobId: job.id, copyKey: job.data.copyKey }, "notification completed");
  });

  return worker;
}

// Run as a worker when invoked as a script (works for both ESM via tsx and CJS).
const isEntry = (() => {
  try {
    const argv1 = process.argv[1];
    if (!argv1) return false;
    return import.meta.url === new URL(`file://${argv1}`).href;
  } catch {
    return false;
  }
})();

if (isEntry) {
  const worker = startNotifierWorker();
  log.info("notifier worker started");
  const shutdown = async (signal: string) => {
    log.info({ signal }, "shutting down");
    await worker.close();
    await connection.quit();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
