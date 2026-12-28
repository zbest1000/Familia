// Wires a BullMQ Queue to Redis (Upstash via TLS or local) so other modules
// can enqueue jobs that the standalone services/notifier worker drains.
//
// Resilience: if Redis is unavailable at startup, ioredis retries in the
// background and queue.add throws. Callers should treat enqueue as
// best-effort (we always also write the equivalent record to Postgres
// for durability — see AlertsService writes to alert_recipients).

import { redisUrl } from "@familia/observability";
import { Inject, Logger, Module, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue } from "bullmq";
import IORedis from "ioredis";

import {
  ALERT_QUEUE,
  NOTIFIER_QUEUE_TOKEN,
  OCR_QUEUE,
  OCR_QUEUE_TOKEN,
  REMINDER_QUEUE_TOKEN,
  reminderQueueName,
} from "./notifier.tokens";

const CONNECTION = "QUEUE_REDIS_CONNECTION";

/**
 * Without a listener of its own, BullMQ prints all of a queue's error, and the one for
 * a wrong password holds the password. The queue also reports the connection's errors.
 */
function logErrors(queue: Queue, name: string): Queue {
  const log = new Logger(name);
  return queue.on("error", (err) => log.warn(`redis error: ${err.message}`));
}

@Module({
  providers: [
    {
      // All queues share one Redis connection (BullMQ best-practice).
      provide: CONNECTION,
      useFactory: () => {
        // Takes all of the URL: the database number too, and TLS from rediss://.
        const url = redisUrl(process.env);
        const log = new Logger("Redis");
        const connection = new IORedis(url, {
          maxRetriesPerRequest: null,
          enableReadyCheck: false,
        });
        connection.on("connect", () => log.log(`redis connected (${new URL(url).hostname})`));
        return connection;
      },
    },
    {
      provide: NOTIFIER_QUEUE_TOKEN,
      inject: [CONNECTION],
      useFactory: (connection: IORedis) =>
        logErrors(
          new Queue(ALERT_QUEUE, {
            connection,
            defaultJobOptions: {
              attempts: 5,
              backoff: { type: "exponential", delay: 60_000 },
              removeOnComplete: { age: 24 * 3600, count: 1000 },
              removeOnFail: { age: 7 * 24 * 3600 },
            },
          }),
          "NotifierQueue",
        ),
    },
    {
      provide: OCR_QUEUE_TOKEN,
      inject: [CONNECTION, ConfigService],
      useFactory: (connection: IORedis, config: ConfigService) =>
        logErrors(
          // The worker reads the same variable: they must agree on the name.
          new Queue(config.get<string>("OCR_QUEUE_NAME", OCR_QUEUE), {
            connection,
            defaultJobOptions: {
              attempts: 3, // OCR is expensive; cap retries
              backoff: { type: "exponential", delay: 30_000 },
              removeOnComplete: { age: 24 * 3600, count: 500 },
              removeOnFail: { age: 7 * 24 * 3600 },
            },
          }),
          "OcrQueue",
        ),
    },
    {
      provide: REMINDER_QUEUE_TOKEN,
      inject: [CONNECTION],
      useFactory: (connection: IORedis) =>
        logErrors(
          new Queue(reminderQueueName(), {
            connection,
            // The database says what is due. If a job fails, the next look adds another one.
            defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
          }),
          "ReminderQueue",
        ),
    },
  ],
  exports: [NOTIFIER_QUEUE_TOKEN, OCR_QUEUE_TOKEN, REMINDER_QUEUE_TOKEN],
})
export class NotifierModule implements OnModuleDestroy {
  constructor(
    @Inject(CONNECTION) private readonly connection: IORedis,
    @Inject(NOTIFIER_QUEUE_TOKEN) private readonly notifierQueue: Queue,
    @Inject(OCR_QUEUE_TOKEN) private readonly ocrQueue: Queue,
    @Inject(REMINDER_QUEUE_TOKEN) private readonly reminderQueue: Queue,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await this.notifierQueue.close();
    await this.ocrQueue.close();
    await this.reminderQueue.close();
    await this.connection.quit();
  }
}
