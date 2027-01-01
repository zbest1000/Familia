// What JavaScript can do with the part of the lock that is written in Swift and Kotlin: the cover over
// the app in the list of recent apps, and the time since the phone was started. It handles no secret.
// See section 3.10 of docs/superpowers/specs/2027-01-01-app-lock-design.md. A test has it as
// tests/lock-module.ts.

import { requireOptionalNativeModule } from "expo";

/** A moment that nobody can change by setting the clock. */
export type Moment = {
  /** Another one after each start of the phone. Null if the phone doesn't say. */
  boot: string | null;
  /** Milliseconds since that start, also while the phone sleeps. */
  ms: number;
};

/** The same by name in Swift and Kotlin. */
export type Native = {
  now(): Moment;
  setNeeded(isNeeded: boolean): void;
  lift(): void;
};

const native = requireOptionalNativeModule<Native>("FamiliaLock");

/** False in a build without the module. */
export const canCover: boolean = native !== null;

/** Null if the phone can't say. */
export function now(): Moment | null {
  try {
    return native?.now() ?? null;
  } catch {
    return null;
  }
}

/** Whether the cover comes when the app leaves. It does until this is called with false. */
export function setNeeded(isNeeded: boolean): void {
  native?.setNeeded(isNeeded);
}

/**
 * Takes the cover away. Does nothing if none is there. Like `setNeeded` it gives nothing back itself:
 * Android answers with null, which React would call when an effect ends.
 */
export function lift(): void {
  native?.lift();
}
