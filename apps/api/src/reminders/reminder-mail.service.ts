// Emails the reminders that are due. The sweep adds a job for each person when it is time
// (src/sweep/reminder-clock.service.ts), and any API server takes it.
//
// The database is the source of truth: `lookedUntil` moves on in the same transaction that says
// what is due, before the email goes out. So a job that runs twice, or on two servers at once,
// sends nothing twice. An email that fails after that is not tried again: later it would be
// late, and nobody knows whether the first one arrived.
//
// Logs counts only: no ID, no address, and not what it was about.

import { LATEST_MINUTES, REMINDER_LOOK_AHEAD_DAYS, type ReminderKind } from "@familia/domain";
import { redisUrl } from "@familia/observability";
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { Worker } from "bullmq";
import IORedis from "ioredis";

import { UserDbService } from "../common/user-db.service";
import { EmailService } from "../email/email.service";
import { reminderQueueName } from "../notifier/notifier.tokens";

import { ReminderTimesService } from "./reminder-times.service";

const MINUTE = 60_000;
const AT_ONCE = 5;
const CLOSE_TIMEOUT_MS = 5_000;

/**
 * How soon to look again although nothing is due before that. What is recorded can change at
 * any time, and the records don't know of the reminders.
 */
const LOOK_AGAIN: Partial<Record<ReminderKind, number>> = {
  dose: 5 * MINUTE,
  checkup: 60 * MINUTE,
  visit: 60 * MINUTE,
};
const LONGEST_MS = REMINDER_LOOK_AHEAD_DAYS * 24 * 60 * MINUTE;

@Injectable()
export class ReminderMailService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger("ReminderMail");
  private connection: IORedis | undefined;
  private worker: Worker<{ userId: string }> | undefined;

  constructor(
    private readonly db: UserDbService,
    private readonly times: ReminderTimesService,
    private readonly email: EmailService,
  ) {}

  onApplicationBootstrap(): void {
    // One of its own: a worker keeps it waiting for jobs.
    this.connection = new IORedis(redisUrl(process.env), {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    // Only the message: the error for a wrong password holds the password.
    const onError = (err: Error) => this.log.warn(`redis error: ${err.message}`);
    this.connection.on("error", onError);
    this.worker = new Worker(reminderQueueName(), ({ data }) => this.look(data.userId), {
      connection: this.connection,
      concurrency: AT_ONCE,
    });
    this.worker.on("error", onError);
    // Not the message, which can quote a query. The next look tries again.
    this.worker.on("failed", (_, err) => this.log.warn(`a look failed: ${err.constructor.name}`));
  }

  async onModuleDestroy(): Promise<void> {
    // While Redis is down, closing would wait for it.
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, CLOSE_TIMEOUT_MS);
    });
    await Promise.race([this.closeWorker().catch(() => undefined), timeout]);
    clearTimeout(timer);
    this.connection?.disconnect();
  }

  /** Not before it has started: what it still asks Redis then would fail with nobody to hear. */
  private async closeWorker(): Promise<void> {
    await this.worker?.waitUntilReady();
    await this.worker?.close();
  }

  /** Emails one person what is due now, in one message. */
  async look(userId: string): Promise<"sent" | "not_sent" | "nothing"> {
    // Refuses an account that isn't ready any more.
    const due = await this.db.run(userId, (tx) => this.#take(tx, userId));
    if (!due) return "nothing";
    const isSent = await this.email.sendReminder(due);
    this.log.log(isSent ? "reminders emailed: 1" : "reminders not emailed: 1");
    return isSent ? "sent" : "not_sent";
  }

  /** What is due and not too late. From then on it counts as sent. */
  async #take(
    tx: Parameters<Parameters<UserDbService["run"]>[1]>[0],
    userId: string,
  ): Promise<{ to: string; kinds: ReminderKind[] } | null> {
    await tx.$queryRaw`SELECT 1 FROM "ReminderSettings" WHERE "userId" = ${userId} FOR UPDATE`;
    const settings = await tx.reminderSettings.findUnique({ where: { userId } });
    const now = new Date();
    // Another job was first, or the person turned it off.
    if (!settings?.lookAt || settings.lookAt > now) return null;

    const rows = await tx.reminder.findMany({
      where: { userId, isOn: true, byEmail: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const kinds = new Set<ReminderKind>();
    let lookAt = now.getTime() + LONGEST_MS;
    for (const row of rows) {
      const kind = row.kind as ReminderKind;
      const times = await this.times.timesOf(tx, row, {
        ...{ timeZone: settings.timeZone, now, upTo: new Date(now.getTime() + LONGEST_MS) },
        saveIn: tx,
      });
      // eslint-disable-next-line security/detect-object-injection -- one of our own names
      const earliest = now.getTime() - LATEST_MINUTES[kind] * MINUTE;
      const after = new Date(
        Math.max(settings.lookedUntil.getTime(), row.updatedAt.getTime(), earliest),
      );
      // However many it missed, it is one line.
      if (after < now && times({ after, upTo: now }).length > 0) kinds.add(kind);
      // eslint-disable-next-line security/detect-object-injection -- one of our own names
      const again = now.getTime() + (LOOK_AGAIN[kind] ?? LONGEST_MS);
      const [next] = times({ after: now, upTo: new Date(Math.min(again, lookAt)) });
      lookAt = Math.min(lookAt, again, next ? Date.parse(next.at) : Infinity);
    }
    await tx.reminderSettings.update({
      where: { userId },
      data: { lookedUntil: now, lookAt: rows.length > 0 ? new Date(lookAt) : null },
    });
    if (kinds.size === 0) return null;
    const { email } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    return email ? { to: email, kinds: [...kinds] } : null;
  }
}
