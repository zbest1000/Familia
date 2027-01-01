// How long the app may be away without asking for the PIN again.

import { useEffect } from "react";

import type { Moment } from "../../../modules/lock";

/** What people can choose, in milliseconds. 0 is "At once". */
export const GRACES = [0, 60_000, 300_000] as const;
export type Grace = (typeof GRACES)[number];
export const USUAL_GRACE: Grace = 60_000;
/** On an errand the app waits at least this long for them. */
export const ERRAND_MS = 300_000;

/** Whenever something about the time is not known, it is too long. */
export function isTooLong(
  left: Moment | null,
  now: Moment | null,
  grace: Grace,
  isErrand: boolean,
): boolean {
  if (!left || !now || left.boot !== now.boot || now.ms < left.ms) return true;
  return now.ms - left.ms >= (isErrand ? Math.max(ERRAND_MS, grace) : grace);
}

// ---- Errands: the app itself sends them away for a moment ----

let running = 0;

export const onErrand = (): boolean => running > 0;

/** Around a call that opens something and comes back with an answer, such as the camera. */
export async function errand<T>(job: () => Promise<T>): Promise<T> {
  running++;
  try {
    return await job();
  } finally {
    running--;
  }
}

/** While a page is there that people leave and come back to, such as for a code from an email. */
export function useErrand(isOn: boolean): void {
  useEffect(() => {
    if (!isOn) return undefined;
    running++;
    return () => void running--;
  }, [isOn]);
}
