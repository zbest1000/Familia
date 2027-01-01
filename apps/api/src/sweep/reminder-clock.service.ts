// Every minute, asks the database whose reminders are to be looked at, and adds a job for each.
// src/reminders/reminder-mail.service.ts does them.
//
// Every API server does this. A person has at most one job at a time, and a job that finds
// nothing due does nothing, so any number of servers do no harm. While Redis is down nothing is
// added. What is too late by the time it is back is not sent any more.

import { countingVersions } from "@familia/copy";
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";

import { SystemDbService } from "../common/system-db.service";
import { REMINDER_QUEUE_TOKEN } from "../notifier/notifier.tokens";

import type { Queue } from "bullmq";

const MINUTE = 60_000;
/** A moment after the full minute, at which most reminders are due. */
const AFTER_THE_MINUTE_MS = 500;
/** Not while the server is still starting. */
const FIRST_AFTER_MS = 30_000;
const PAGE = 500;
/** The client waits for ever while Redis is down. */
const REDIS_TIMEOUT_MS = 5_000;

const { terms, health_data } = countingVersions();

@Injectable()
export class ReminderClockService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger("ReminderClock");
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly db: SystemDbService,
    @Inject(REMINDER_QUEUE_TOKEN) private readonly queue: Queue,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule(FIRST_AFTER_MS);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  /** At the first full minute that is at least `leastMs` away. */
  private schedule(leastMs: number): void {
    if (this.stopped) return;
    const from = Date.now() + leastMs;
    const at = Math.ceil(from / MINUTE) * MINUTE + AFTER_THE_MINUTE_MS;
    this.timer = setTimeout(() => {
      // The next one is planned when this one ends, so they never overlap.
      this.running = this.run().finally(() => this.schedule(0));
    }, at - Date.now());
    this.timer.unref();
  }

  /** Never throws. How many people it added a job for. */
  async run(): Promise<number> {
    let count = 0;
    try {
      let after = "";
      for (;;) {
        const page = await this.db.$queryRaw<{ userId: string }[]>`
          SELECT * FROM app.reminders_to_look_at(
            ${after}, ${PAGE}::int, ${terms}::text[], ${health_data}::text[])`;
        if (this.stopped || page.length === 0) return count;
        await inTime(
          this.queue.addBulk(
            page.map(({ userId }) => ({
              name: "look",
              data: { userId },
              // The queue takes no second one while this one waits or runs.
              opts: { jobId: `look-${userId}` },
            })),
          ),
        );
        count += page.length;
        after = page.at(-1)?.userId ?? after;
        if (page.length < PAGE) return count;
      }
    } catch (err) {
      // Not the message, which can quote a query.
      this.log.warn(`stopped early: ${err instanceof Error ? err.constructor.name : "unknown"}`);
      return count;
    }
  }
}

class NoAnswerFromRedis extends Error {}

async function inTime<T>(answer: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NoAnswerFromRedis()), REDIS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([answer, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
