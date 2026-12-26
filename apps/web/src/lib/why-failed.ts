import { t } from "@familia/copy";
import { waitAfter } from "@familia/sdk";

/** What to say about a request that failed: when to try again if there were too many. */
export function whyFailed(err: unknown, otherwise: string): string {
  const seconds = waitAfter(err);
  return seconds === null ? otherwise : t("en", "wait.seconds", { seconds });
}
