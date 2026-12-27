// Puts right what is left when the API or Redis stops between two steps of an upload:
// a document that waits to be read but has no job, and a file without a document.
// Also deletes old sign-in codes, which hold addresses of people who may have no account.
//
// Every API server does this, at any time. The database decides which of them requeues a
// document, and how often, and which codes are old: see the migrations document_sweep and
// delete_old_codes.
//
// Logs counts only. A file's name has the ID of its owner.

import { countingVersions } from "@familia/copy";
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";

import { SystemDbService } from "../common/system-db.service";
import { OCR_QUEUE_TOKEN } from "../notifier/notifier.tokens";
import { StorageService } from "../storage/storage.service";
import { extractionJob } from "../vault/extraction-job";

import type { Queue } from "bullmq";

const FIRST_AFTER_MS = 60_000;
const EVERY_MS = 10 * 60_000;
const PAGE = 100;
const CODES_AT_ONCE = 500;
/** The client waits for ever while Redis is down. */
const REDIS_TIMEOUT_MS = 5_000;

/** Documents of people whose account is not ready keep waiting. See the migrations. */
const { terms, health_data } = countingVersions();

type Waiting = { id: string; userId: string };
type Counts = {
  codesDeleted: number;
  requeued: number;
  gaveUp: number;
  /** Documents that the sweep could do nothing for. They have their turn next time. */
  failed: number;
  filesDeleted: number;
  filesLeft: number;
};

@Injectable()
export class DocumentSweepService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger("DocumentSweep");
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly db: SystemDbService,
    private readonly storage: StorageService,
    @Inject(OCR_QUEUE_TOKEN) private readonly queue: Queue,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule(FIRST_AFTER_MS);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      // The next one is planned when this one ends, so they never overlap.
      this.running = this.run().finally(() => this.schedule(EVERY_MS));
    }, delayMs);
    this.timer.unref();
  }

  /** Never throws: whatever failed has its turn again next time. */
  async run(): Promise<Counts> {
    const counts: Counts = {
      codesDeleted: 0,
      requeued: 0,
      gaveUp: 0,
      failed: 0,
      filesDeleted: 0,
      filesLeft: 0,
    };
    await this.attempt("codes", () => this.sweepCodes(counts));
    await this.attempt("documents", () => this.sweepDocuments(counts));
    await this.attempt("files", () => this.sweepFiles(counts));
    if (Object.values(counts).some((count) => count > 0)) {
      this.log.log(
        `codes_deleted=${counts.codesDeleted} requeued=${counts.requeued} ` +
          `gave_up=${counts.gaveUp} failed=${counts.failed} ` +
          `files_deleted=${counts.filesDeleted} files_left=${counts.filesLeft}`,
      );
    }
    return counts;
  }

  private async attempt(what: string, sweep: () => Promise<void>): Promise<void> {
    try {
      await sweep();
    } catch (err) {
      // Not the message, which can quote a query or name a file.
      const name = err instanceof Error ? err.constructor.name : "unknown";
      this.log.warn(`sweep of ${what} stopped early: ${name}`);
    }
  }

  private async sweepCodes(counts: Counts): Promise<void> {
    while (!this.stopped) {
      const [row] = await this.db.$queryRaw<{ count: number }[]>`
        SELECT app.delete_old_codes(${CODES_AT_ONCE}::int) AS count`;
      const count = row?.count ?? 0;
      counts.codesDeleted += count;
      if (count < CODES_AT_ONCE) return;
    }
  }

  private async sweepDocuments(counts: Counts): Promise<void> {
    let after = "";
    for (;;) {
      const page = await this.db.$queryRaw<Waiting[]>`
        SELECT * FROM app.waiting_documents(
          ${after}, ${PAGE}::int, ${terms}::text[], ${health_data}::text[])`;
      for (const document of page) {
        if (this.stopped) return;
        try {
          await this.sweepDocument(document, counts);
        } catch (err) {
          // The next ones would each wait for it too. Any other error is about this one.
          if (err instanceof NoAnswerFromRedis) throw err;
          counts.failed += 1;
        }
      }
      const last = page.at(-1);
      if (!last || page.length < PAGE) return;
      after = last.id;
    }
  }

  private async sweepDocument(document: Waiting, counts: Counts): Promise<void> {
    const { name, data, jobId } = extractionJob(document);
    // First, so that a Redis that is down costs a document none of its turns.
    const job = await inTime(this.queue.getJob(jobId));
    const isOver = !job || /^(completed|failed|unknown)$/.test(await inTime(job.getState()));

    if (isOver) {
      const [row] = await this.db.$queryRaw<{ mine: boolean }[]>`
        SELECT app.requeue_document(${document.id}) AS mine`;
      if (row?.mine) {
        // The queue would take the new job for this one, which is still there.
        if (job) await inTime(job.remove());
        await inTime(this.queue.add(name, data, { jobId }));
        counts.requeued += 1;
        return;
      }
    }
    // It has had all its turns, or its job has waited too long. The database decides.
    const jobAddedAt = isOver ? null : job.timestamp;
    const [row] = await this.db.$queryRaw<{ done: boolean }[]>`
      SELECT app.give_up_on_document(${document.id}, ${jobAddedAt}::double precision,
        ${terms}::text[], ${health_data}::text[]) AS done`;
    if (row?.done) counts.gaveUp += 1;
  }

  private async sweepFiles(counts: Counts): Promise<void> {
    const keys = await this.db.$queryRaw<{ key: string }[]>`
      SELECT app.abandoned_uploads(${PAGE}::int) AS key`;
    for (const { key } of keys) {
      if (this.stopped) return;
      try {
        await this.storage.delete(key);
        await this.db.$executeRaw`SELECT app.forget_upload(${key})`;
        counts.filesDeleted += 1;
      } catch {
        counts.filesLeft += 1;
      }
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
