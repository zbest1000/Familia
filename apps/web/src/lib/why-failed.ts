import { t } from "@familia/copy";
import { mayHaveWorked, waitAfter } from "@familia/sdk";

/** What to say about a request that failed: when to try again if there were too many. */
export function whyFailed(err: unknown, otherwise: string): string {
  const seconds = waitAfter(err);
  return seconds === null ? otherwise : t("en", "wait.seconds", { seconds });
}

/** The same for a form that keeps what was typed. Without a connection it says that. */
export function whyNotSaved(err: unknown, otherwise: string): string {
  if (waitAfter(err) === null && !navigator.onLine) return t("en", "form.offline");
  return whyFailed(err, otherwise);
}

/**
 * The same for something that can be saved again without harm. If the answer was lost, nobody
 * knows whether it was saved, and it says `unsure`. `wasOnline` is from before the request:
 * without a connection it was never sent.
 */
export function whyNotSurelySaved(
  err: unknown,
  { wasOnline, failed, unsure }: { wasOnline: boolean; failed: string; unsure: string },
): string {
  const wasSent = wasOnline || navigator.onLine;
  return wasSent && mayHaveWorked(err) ? unsure : whyNotSaved(err, failed);
}
