// Wires a BullMQ Queue to Redis (Upstash via TLS or local) so other modules
// can enqueue jobs that the standalone services/notifier worker drains.
//
// Resilience: if Redis is unavailable at startup, ioredis retries in the
// background and queue.add throws. Callers should treat enqueue as
// best-effort (we always also write the equivalent record to Postgres
// for durability — see AlertsService writes to alert_recipients).

import { Module, type OnModuleDestroy, type OnModuleInit, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue, type RedisOptions } from "bullmq";
import IORedis from "ioredis";

import { ALERT_QUEUE, NOTIFIER_QUEUE_TOKEN, OCR_QUEUE, OCR_QUEUE_TOKEN } from "./notifier.tokens";

function buildRedisOptions(url: string): RedisOptions {
  const u = new URL(url);
  const opts: RedisOptions = {
    host: u.hostname,
    port: Number.parseInt(u.port || "6379", 10),
    username: u.username || undefined,
    password: u.password || undefined,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
  if (u.protocol === "rediss:") opts.tls = {};
  return opts;
}

// Both queues share one Redis connection (BullMQ best-practice).
let connection: IORedis | null = null;
let notifierQueue: Queue | null = null;
let ocrQueue: Queue | null = null;

@Module({
  providers: [
    {
      provide: NOTIFIER_QUEUE_TOKEN,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string>("REDIS_URL", "redis://localhost:6379");
        const log = new Logger("NotifierQueue");
        if (!connection) {
          connection = new IORedis(buildRedisOptions(url));
          connection.on("connect", () => log.log(`redis connected (${new URL(url).hostname})`));
          connection.on("error", (e) => log.warn(`redis error: ${e.message}`));
        }
        notifierQueue = new Queue(ALERT_QUEUE, {
          connection,
          defaultJobOptions: {
            attempts: 5,
            backoff: { type: "exponential", delay: 60_000 },
            removeOnComplete: { age: 24 * 3600, count: 1000 },
            removeOnFail: { age: 7 * 24 * 3600 },
          },
        });
        return notifierQueue;
      },
    },
    {
      provide: OCR_QUEUE_TOKEN,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string>("REDIS_URL", "redis://localhost:6379");
        const log = new Logger("OcrQueue");
        if (!connection) {
          connection = new IORedis(buildRedisOptions(url));
          connection.on("error", (e) => log.warn(`redis error: ${e.message}`));
        }
        // The worker reads the same variable: they must agree on the name.
        ocrQueue = new Queue(config.get<string>("OCR_QUEUE_NAME", OCR_QUEUE), {
          connection,
          defaultJobOptions: {
            attempts: 3, // OCR is expensive; cap retries
            backoff: { type: "exponential", delay: 30_000 },
            removeOnComplete: { age: 24 * 3600, count: 500 },
            removeOnFail: { age: 7 * 24 * 3600 },
          },
        });
        return ocrQueue;
      },
    },
  ],
  exports: [NOTIFIER_QUEUE_TOKEN, OCR_QUEUE_TOKEN],
})
export class NotifierModule implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    /* connection initialized in factory */
  }

  async onModuleDestroy(): Promise<void> {
    await notifierQueue?.close();
    await ocrQueue?.close();
    await connection?.quit();
    notifierQueue = null;
    ocrQueue = null;
    connection = null;
  }
}
