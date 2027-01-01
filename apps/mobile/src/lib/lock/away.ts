// How long the app may be away without asking for the PIN again.

import { useEffect } from "react";

import { now, type Moment } from "../../../modules/lock";

/** What people can choose, in milliseconds. 0 is "At once". */
export const GRACES = [0, 60_000, 300_000] as const;
export type Grace = (typeof GRACES)[number];
export const USUAL_GRACE: Grace = 60_000;
/** On an errand the app waits at least this long for them. */
export const ERRAND_MS = 300_000;

/** Whenever something about the time is not known, it is too long. */
export function isTooLong(
  left: Moment | null,
  back: Moment | null,
  grace: Grace,
  isErrand: boolean,
): boolean {
  if (!left || !back || left.boot !== back.boot || back.ms < left.ms) return true;
  return back.ms - left.ms >= (isErrand ? Math.max(ERRAND_MS, grace) : grace);
}

// ---- Errands: the app itself sends them away for a moment ----

/** Each that runs, with when it began. */
const running = new Set<{ since: Moment | null }>();
/** How many pages are there that people leave and come back to. */
let pages = 0;

/** An answer may never come, such as when Android ends the window that waits for it. So not for ever. */
export const onErrand = (): boolean =>
  pages > 0 || [...running].some(({ since }) => !isTooLong(since, now(), 0, true));

/** They are back: what sent them away excuses no other absence, also if its answer never comes. */
export const endErrands = (): void => running.clear();

/** Around a call that opens something and comes back with an answer, such as the camera. */
export async function errand<T>(job: () => Promise<T>): Promise<T> {
  const mine = { since: now() };
  running.add(mine);
  try {
    return await job();
  } finally {
    running.delete(mine);
  }
}

/** While a page is there that people leave and come back to, such as for a code from an email. */
export function useErrand(isOn: boolean): void {
  useEffect(() => {
    if (!isOn) return undefined;
    pages++;
    return () => void pages--;
  }, [isOn]);
}
