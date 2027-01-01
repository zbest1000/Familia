// The small native module of the lock, on a pretend phone. By name it is the same as the real one: see
// `Native` in modules/lock/index.ts.

import type { Native } from "../modules/lock";

const fresh = () => ({
  /** The start of the phone, and the time since. */
  boot: "boot-1" as string | null,
  ms: 1_000_000,
  isNeeded: true,
  /** What was called, in order: "needed", "not needed" and "lift". */
  calls: [] as string[],
});
export const cover = fresh();
export const newCover = (): void => void Object.assign(cover, fresh());

/** Time goes by, whatever the clock on the wall says. */
export const wait = (ms: number): void => void (cover.ms += ms);
/** The phone is started anew. */
export const startPhone = (boot: string | null = "boot-2"): void =>
  void Object.assign(cover, { boot, ms: 5_000 });

/**
 * What an Android phone really gives back for a call without an answer: null, and not undefined. React
 * takes that for something to call when an effect ends, and the app stops as it starts.
 */
const nothing = null as unknown as void;

export const native: Native = {
  now: () => ({ boot: cover.boot, ms: cover.ms }),
  setNeeded: (isNeeded) => {
    cover.isNeeded = isNeeded;
    cover.calls.push(isNeeded ? "needed" : "not needed");
    return nothing;
  },
  lift: () => {
    cover.calls.push("lift");
    return nothing;
  },
};
