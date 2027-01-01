// Whether the app is locked. There is one answer, outside of React, and only `tryPin`, `tryQuick` and
// `makePin` can make it "open". Whatever goes wrong in here, it stays locked. See section 4.1 of
// docs/superpowers/specs/2027-01-01-app-lock-design.md, and `LockGate` for what is shown.

import { randomUUID } from "expo-crypto";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Keyboard } from "react-native";

import { canCover, lift, now, setNeeded, type Moment } from "../../../modules/lock";
import { getUserId, onAuthChange } from "../api";
import { atSignOut } from "../at-sign-out";
import { oneByOne } from "../in-parts";
import { notice } from "../notice";

import { endErrands, isTooLong, onErrand, USUAL_GRACE, type Grace } from "./away";
import { isSamePin, makeHash, tuneCost } from "./hash";
import * as Kept from "./kept";
import { NO_TRIES, type KeptPin } from "./kept";
import { isPin, whyWeak } from "./pin";
import { askQuick, makeQuick, removeQuick, type QuickAnswer } from "./quick";
import { MOST_TRIES, waitLeft, type Tries } from "./waits";

export type LockView =
  /** Nobody has looked yet. */
  | { is: "reading" }
  | { is: "cantRead" }
  /** They have no PIN yet. */
  | { is: "none" }
  /** They had one, and this phone doesn't have it any more. */
  | { is: "lost" }
  /** `quickChanged`: it went off just now, because other faces or fingers are saved. */
  | { is: "locked"; quick: boolean; quickChanged: boolean; tries: Tries }
  /** There were too many wrong ones. */
  | { is: "signingOut" }
  | { is: "open" };

export type PinAnswer =
  | { is: "right" }
  | { is: "wrong"; tries: Tries }
  | { is: "wait"; ms: number }
  /** The tenth wrong one. */
  | { is: "out" }
  | { is: "cantCheck" };

const RIGHT: PinAnswer = { is: "right" };
const CANT_CHECK: PinAnswer = { is: "cantCheck" };

// ---- The one state ----

let view: LockView = { is: "reading" };
/** Who it is about. */
let owner: string | null = null;
/** What the lock page needs to know at once when the app comes back. */
let isQuick = false;
let tries = NO_TRIES;
/** Until it was read, it asks each time. */
let grace: Grace = 0;
/** When the app went to the back, if it is there, and whether it had sent them away itself. */
let left: { at: Moment | null; isErrand: boolean } | null = null;
/** The PIN or the face was right, but the app is not in front. It opens when they are back in time. */
let isRight = false;

const hearing = new Set<() => void>();
const inTurn = oneByOne();

const tell = (): void => hearing.forEach((heard) => heard());
function show(next: LockView): void {
  // Before the pages are there, so that the app can't leave without its cover.
  if (next.is === "open" || next.is === "none") setNeeded(true);
  isRight = false;
  view = next;
  tell();
}
/** No page is made while the app is at the back or on its way there: nothing may cover it by then. */
function open(): void {
  if (!left && AppState.currentState === "active") show({ is: "open" });
  else isRight = true;
}
const showLocked = (quickChanged = false): void =>
  show({ is: "locked", quick: isQuick, quickChanged, tries });

/** The next person begins anew. */
function reset(): void {
  owner = null;
  isQuick = false;
  tries = NO_TRIES;
  grace = 0;
  show({ is: "reading" });
}

const subscribe = (heard: () => void) => {
  hearing.add(heard);
  return () => void hearing.delete(heard);
};
export const useLock = (): LockView => useSyncExternalStore(subscribe, () => view);
/** What was tried wrong since the last right one. */
export const useTries = (): Tries => useSyncExternalStore(subscribe, () => tries);
/** Whether they turned the quick way on. It can still be that the phone has none now: `canQuick`. */
export const useQuickOn = (): boolean => useSyncExternalStore(subscribe, () => isQuick);
export const useGrace = (): Grace => useSyncExternalStore(subscribe, () => grace);

/** Whether the lock still belongs to this person, and they are still signed in. */
const isStill = (person: string | null): person is string =>
  person !== null && owner === person && getUserId() === person;

// ---- The time for waits ----

let thisRun: string | null = null;
/**
 * If the phone doesn't say which start it is, or this build can't ask, the time counts only until the
 * app is closed. Then a wait begins again in full at the next start of the app.
 */
function clock(): Moment {
  const at = now();
  thisRun ??= `app ${randomUUID()}`;
  return { boot: at?.boot ?? thisRun, ms: at?.ms ?? Math.floor(performance.now()) };
}

/** How long they still have to wait now, in milliseconds. */
export const waitNow = (some: Tries): number => waitLeft(some, clock()).ms;

/** What was tried wrong, with a wait that begins again if the phone was started since. */
async function readTries(): Promise<Tries> {
  const found = await Kept.readTries();
  if (found.count >= MOST_TRIES || !waitLeft(found, clock()).isAnew) return found;
  const anew = { count: found.count, last: clock() };
  await Kept.writeTries(anew);
  return anew;
}

// ---- Reading ----

/** Looks what this phone has of them, unless that is known. Never fails. */
export const readLock = (person: string): Promise<void> =>
  inTurn(async () => {
    const isKnown = owner === person && view.is !== "reading" && view.is !== "cantRead";
    if (isKnown || getUserId() !== person) return;
    const next = await found(person).catch((): LockView => ({ is: "cantRead" }));
    if (getUserId() !== person) return;
    owner = person;
    if (next === "locked") showLocked();
    else show(next);
  });

async function found(person: string): Promise<LockView | "locked"> {
  tries = await readTries();
  // Signing out didn't end the last time. It goes on, and no PIN is checked.
  if (tries.count >= MOST_TRIES) return { is: "signingOut" };
  const pin = await Kept.readPin();
  if (pin?.owner === person) {
    isQuick = pin.quick !== null;
    grace = await Kept.readGrace().catch(() => 0 as const);
    return "locked";
  }
  if ((await Kept.readHas()) === person) return { is: "lost" };
  if (pin) await Kept.removeAll();
  return { is: "none" };
}

// ---- Checking a PIN ----

type Checked = { is: "right"; pin: KeptPin } | Exclude<PinAnswer, { is: "right" }>;

function giveUp(): PinAnswer & { is: "out" } {
  show({ is: "signingOut" });
  return { is: "out" };
}

/** Whoever asks for the PIN shows it: the lock page, and the pages in Me. */
function note(next: Tries): void {
  tries = next;
  show(view.is === "locked" ? { ...view, tries } : view);
}

/** Only in turn. The try is counted before it is checked, and taken back if it was right. */
async function check(digits: string): Promise<Checked> {
  const person = owner;
  const cant = { is: "cantCheck" } as const;
  try {
    if (!isStill(person)) return cant;
    const before = await readTries();
    if (before.count >= MOST_TRIES) return giveUp();
    const ms = waitNow(before);
    if (ms > 0) {
      note(before);
      return { is: "wait", ms };
    }
    const pin = await Kept.readPin();
    if (pin?.owner !== person) return cant;
    const counted = { count: before.count + 1, last: clock() };
    await Kept.writeTries(counted);
    if (!(await isSamePin(digits, pin))) {
      if (!isStill(person)) return cant;
      if (counted.count >= MOST_TRIES) return giveUp();
      note(counted);
      return { is: "wrong", tries: counted };
    }
    await Kept.removeTries();
    if (!isStill(person)) return cant;
    note(NO_TRIES);
    return { is: "right", pin };
  } catch {
    return cant;
  }
}

/** The one that runs now: a second press of the last digit is the same try. */
let trying: Promise<PinAnswer> | null = null;

/** Unlocks if it is right. */
export function tryPin(pin: string): Promise<PinAnswer> {
  trying ??= inTurn(async (): Promise<PinAnswer> => {
    if (view.is !== "locked") return CANT_CHECK;
    const checked = await check(pin);
    if (checked.is !== "right") return checked;
    open();
    return RIGHT;
  }).finally(() => (trying = null));
  return trying;
}

/** The same count and waits, but unlocks nothing: for Me. */
export const confirmPin = (pin: string): Promise<PinAnswer> =>
  inTurn(async () => {
    const checked = await check(pin);
    return checked.is === "right" ? RIGHT : checked;
  });

// ---- Making and changing it ----

const mustBeGood = (pin: string): void => {
  if (!isPin(pin) || whyWeak(pin)) throw new Error("not a PIN to take");
};

/** Only from "none". Fails if it can't be kept, and then nothing is left of it. */
export const makePin = (person: string, pin: string): Promise<void> =>
  inTurn(async () => {
    mustBeGood(pin);
    if (view.is !== "none" || !isStill(person)) throw new Error("no PIN is made now");
    try {
      await Kept.removeAll();
      const hash = await makeHash(pin, await tuneCost());
      await Kept.writePin({ v: 1, owner: person, ...hash, quick: null });
      await Kept.writeHas(person);
      if (!isStill(person)) throw new Error("someone else is here");
    } catch (err) {
      await Kept.removeAll().catch(() => undefined);
      throw err;
    }
    isQuick = false;
    tries = NO_TRIES;
    grace = USUAL_GRACE;
    show({ is: "open" });
  });

/**
 * Checks the old one itself once more, so that no page can leave it out. Fails if the new one can't be
 * kept, and then the old one stays.
 */
export const changePin = (old: string, next: string): Promise<PinAnswer> =>
  inTurn(async () => {
    mustBeGood(next);
    const checked = await check(old);
    if (checked.is !== "right") return checked;
    const hash = await makeHash(next, await tuneCost());
    if (!isStill(checked.pin.owner)) return CANT_CHECK;
    await Kept.writePin({ ...checked.pin, ...hash });
    return RIGHT;
  });

// ---- The quick way ----

/** Keeps the hash of the secret beside the PIN, or that there is none. Only in turn. */
async function keepQuick(person: string | null, quick: string | null): Promise<void> {
  const pin = await Kept.readPin();
  if (!isStill(person) || pin?.owner !== person) throw new Error("no PIN of theirs is here");
  await Kept.writePin({ ...pin, quick });
  isQuick = quick !== null;
  tell();
}

/**
 * Asks the phone, and unlocks if it gives the right secret. Not in turn while it asks: whoever types
 * the PIN meanwhile doesn't have to wait for that.
 */
export async function tryQuick(): Promise<QuickAnswer> {
  const person = owner;
  const shaNow = async () => (view.is === "locked" && (await Kept.readPin())?.quick) || null;
  const sha = await inTurn(shaNow).catch(() => null);
  if (!sha) return "no";
  const answer = await askQuick(sha);
  if (answer === "no") return "no";
  return inTurn(async (): Promise<QuickAnswer> => {
    // Meanwhile it may have been opened or given up, or somebody else may be here.
    if ((await shaNow()) !== sha || !isStill(person)) return "no";
    if (answer === "changed") {
      await keepQuick(person, null);
      await removeQuick().catch(() => undefined);
      showLocked(true);
      return "changed";
    }
    await Kept.removeTries();
    if (!isStill(person) || view.is !== "locked") return "no";
    tries = NO_TRIES;
    open();
    return "yes";
  }).catch(() => "no");
}

/** On needs the PIN. "refused": the person or the phone didn't agree, and it is off. */
export function turnQuick(isOn: true, pin: string): Promise<PinAnswer | { is: "refused" }>;
export function turnQuick(isOn: false): Promise<void>;
export async function turnQuick(
  isOn: boolean,
  pin = "",
): Promise<PinAnswer | { is: "refused" } | void> {
  const person = owner;
  if (!isOn) {
    await inTurn(() => keepQuick(person, null));
    // It is off without that too: nothing knows any more which secret would be right.
    return removeQuick().catch(() => undefined);
  }
  const answer = await confirmPin(pin);
  if (answer.is !== "right") return answer;
  try {
    const sha = await makeQuick();
    await inTurn(() => keepQuick(person, sha));
    return RIGHT;
  } catch {
    await removeQuick().catch(() => undefined);
    return { is: "refused" };
  }
}

// ---- Being away ----

/**
 * Counts at once. A longer time needs the PIN, as it makes the lock weaker. Fails if it can't be kept,
 * and then the one from before stays.
 */
export const setGrace = (next: Grace, pin = ""): Promise<PinAnswer> =>
  inTurn(async () => {
    if (next > grace) {
      const checked = await check(pin);
      if (checked.is !== "right") return checked;
    }
    await Kept.writeGrace(next);
    grace = next;
    tell();
    return RIGHT;
  });

function lockNow(): void {
  if (view.is !== "open") return;
  // Nothing of the pages stays: no keyboard over the pad, and no notice about what was done there.
  Keyboard.dismiss();
  notice.clear();
  showLocked();
}

function leaves(): void {
  left ??= { at: now(), isErrand: onErrand() };
  // Without the module nobody knows for how long, and nothing covers the page.
  if (!canCover) lockNow();
}

const isAwayTooLong = ({ at, isErrand }: NonNullable<typeof left>): boolean =>
  isTooLong(at, now(), grace, isErrand || onErrand());

function comesBack(): void {
  // Without it, something of the phone was only drawn over the app.
  const away = left;
  left = null;
  const isLong = away !== null && isAwayTooLong(away);
  if (away) endErrands();
  if (isLong) {
    isRight = false;
    lockNow();
  } else if (isRight && view.is === "locked" && isStill(owner)) show({ is: "open" });
}

let isHearing = false;
/**
 * Once, for as long as the app runs, and not for as long as its window is there: Android can make the
 * window anew, such as for another size of the text, and the phone may say "active" in between.
 */
function hearPhone(): void {
  if (isHearing) return;
  isHearing = true;
  AppState.addEventListener("change", (state) => {
    if (state === "background") leaves();
    if (state === "active") comesBack();
  });
}

/** Hears the phone, decides, and lifts the cover. Once, in `RootNavigator`, signed in or not. */
export function useLockWatch(): void {
  const shown = useLock();
  const [fronts, setFronts] = useState(0);
  useEffect(() => {
    hearPhone();
    // A new window, and nobody has decided yet. `RootNavigator` has made no page by now.
    if (left && isAwayTooLong(left)) lockNow();
    const stopAuth = onAuthChange(() => {
      if (owner !== null && owner !== getUserId()) reset();
    });
    const phone = AppState.addEventListener("change", (state) => {
      if (state === "active") setFronts((count) => count + 1);
    });
    return () => {
      stopAuth();
      phone.remove();
    };
  }, []);
  // After whatever belongs there is drawn, also if nothing has changed.
  useEffect(lift, [shown, fronts]);
}

// ---- Signing out ----

/** Fails if something may be left. The next person begins anew in any case. */
export async function forgetLock(): Promise<void> {
  try {
    await inTurn(Kept.removeAll);
  } finally {
    reset();
  }
}
atSignOut(forgetLock);
