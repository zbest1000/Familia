// How long someone waits after wrong PINs. By the time since the phone was started, so neither the
// clock, nor closing the app, nor a restart makes it shorter.

import type { Moment } from "../../../modules/lock";

/** The last of these signs out. */
export const MOST_TRIES = 10;

/** How many wrong ones there were in a row, and when the last one was. */
export type Tries = { count: number; last: Moment | null };

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const LONGEST = 60 * MINUTE;
/** By the count of wrong tries. */
const WAITS = new Map(
  [0, 0, 0, 30 * SECOND, MINUTE, 5 * MINUTE, 15 * MINUTE, 30 * MINUTE, LONGEST, LONGEST].entries(),
);

/** In milliseconds. Anything that isn't a count from 0 to 9 waits for the longest time. */
export const waitAfter = (count: number): number => WAITS.get(count) ?? LONGEST;

/** `isAnew`: the phone was started since, so the wait begins again, and `last` must be kept anew. */
export function waitLeft(
  { count, last }: Tries,
  now: Moment | null,
): { ms: number; isAnew: boolean } {
  const all = waitAfter(count);
  if (all === 0) return { ms: 0, isAnew: false };
  const isSameStart = last && now && last.boot !== null && last.boot === now.boot;
  if (!isSameStart || now.ms < last.ms) return { ms: all, isAnew: true };
  return { ms: Math.max(0, last.ms + all - now.ms), isAnew: false };
}
