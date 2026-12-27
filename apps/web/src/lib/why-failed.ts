import { t } from "@familia/copy";
import { waitAfter } from "@familia/sdk";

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
