import { mayHaveWorked } from "@familia/sdk";

/**
 * What a request that failed tells us. `refused`: the API said no. `unsure`: some server answered, but
 * not with a clear no. `offline`: no answer came at all.
 */
export type Failure = "refused" | "unsure" | "offline";

export function failureOf(err: unknown): Failure {
  if (!mayHaveWorked(err)) return "refused";
  return err instanceof Error && "response" in err ? "unsure" : "offline";
}

/** How `Problem` shows it: only a clear no is red. */
export const looksLike = (is: Failure) => ({
  isUnsure: is === "unsure",
  isOffline: is === "offline",
});
