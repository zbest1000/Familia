import type { Logger } from "@nestjs/common";
import type { Queue } from "bullmq";

const ENQUEUE_TIMEOUT_MS = 3_000;

/**
 * Adds a job for a change that is already saved. Never throws: by now the user's
 * data is safe, and an error would invite them to send it a second time.
 *
 * Stops waiting after a few seconds, because the client waits for ever while
 * Redis is down. The job is then still added if Redis comes back before this
 * process ends.
 */
export async function enqueueSaved(
  queue: Queue,
  job: { name: string; data: Record<string, unknown>; jobId: string },
  log: Logger,
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("no answer from Redis yet")), ENQUEUE_TIMEOUT_MS);
  });
  try {
    await Promise.race([queue.add(job.name, job.data, { jobId: job.jobId }), timeout]);
  } catch (err) {
    log.warn(`could not add job ${job.jobId}: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}
