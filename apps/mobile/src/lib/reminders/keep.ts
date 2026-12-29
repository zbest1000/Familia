// Keeps the notifications of this phone the same as the reminders of the person who is signed in.

import { MOST_ONCE_PLAN_DAYS, MOST_PLAN_DAYS } from "@familia/domain";

import { api } from "../api";
import { atSignOut } from "../at-sign-out";

import * as phone from "./phone";
import { changesFrom, inZone, notesOf, type Note } from "./planning";

/**
 * `set`: the phone has the next ones. `off`: it may not show any. `failed`: it has those of the
 * last time, by the clock of where it is now. Null while nobody knows.
 */
export type Kept = "set" | "off" | "failed" | null;

let kept: Kept = null;
let hearing: Array<() => void> = [];
export const keptNow = (): Kept => kept;
export function onKept(fn: () => void): () => void {
  hearing.push(fn);
  return () => {
    hearing = hearing.filter((one) => one !== fn);
  };
}
function say(now: Kept): void {
  kept = now;
  for (const fn of hearing) fn();
}

/** Goes up when someone signs out. What was begun for them then sets nothing any more. */
let turn = 0;
/** One after the other: two at once would each add what the other one removes. */
let last: Promise<unknown> = Promise.resolve();
let waiting: Promise<void> | null = null;

function inOrder(job: () => Promise<void>): Promise<void> {
  const done = last.then(job);
  last = done.catch(() => undefined);
  return done;
}

async function change(had: readonly Note[], wanted: readonly Note[], isOver: () => boolean) {
  const { remove, add } = changesFrom(had, wanted);
  if (isOver()) return;
  await phone.remove(remove);
  await phone.add(add, isOver);
}

/** Without a new plan: moves what there is to the time zone where the phone is now. */
async function follow(isOver: () => boolean): Promise<void> {
  const had = await phone.planned();
  const zone = phone.zoneHere();
  if (had.every((note) => note.zone === zone)) return;
  // One without a time can't be moved.
  const known = had.filter(({ local }) => local !== "");
  await change(had, inZone(known, zone, new Date()), isOver);
}

async function plan(isOver: () => boolean): Promise<void> {
  if ((await phone.permission()) !== "allowed") {
    if (!isOver()) say("off");
    return;
  }
  try {
    const ahead = { days: MOST_PLAN_DAYS, onceDays: MOST_ONCE_PLAN_DAYS };
    const next = await api.getReminderPlan({ timeZone: phone.zoneHere(), ...ahead });
    if (isOver()) return;
    await change(await phone.planned(), notesOf(next, new Date()), isOver);
    if (!isOver()) say("set");
  } catch {
    if (isOver()) return;
    await follow(isOver).catch(() => undefined);
    if (!isOver()) say("failed");
  }
}

/**
 * Asks what comes next, and plans it on the phone. Call it when the app opens and after a change
 * of anything that a reminder goes by. It never fails: `keptNow` says how it went.
 */
export function refresh(): Promise<void> {
  if (waiting) return waiting;
  const mine = turn;
  const isOver = () => mine !== turn;
  const job = inOrder(async () => {
    // From here on a change can come too late for this one.
    if (waiting === job) waiting = null;
    if (!isOver()) await plan(isOver);
  }).catch(() => {
    if (!isOver()) say("failed");
  });
  waiting = job;
  return job;
}

/**
 * Only moves what there is to the time zone where the phone is now. It asks the API nothing, so
 * it works for someone who lands without a connection, when not even their account is known.
 */
export function followZone(): Promise<void> {
  const mine = turn;
  // What can't be moved now is planned anew with the next `refresh`.
  return inOrder(() => follow(() => mine !== turn)).catch(() => undefined);
}

/** Nothing of it stays on the phone. For when they sign out. */
export function forget(): Promise<void> {
  turn++;
  waiting = null;
  say(null);
  // At once, as what still runs may wait for the API. And again, for the one it was adding, but
  // before anything of the next person.
  const first = phone.clear().catch(() => undefined);
  return inOrder(async () => {
    await first;
    await phone.clear();
  }).catch(() => undefined);
}

// It doesn't wait for a plan that is on its way, which may take as long as the API does.
atSignOut(async () => {
  void forget();
  await phone.clear();
});

/**
 * They turned a reminder on. If the phone may not show any yet, it asks them. It stops doing so
 * by itself: an iPhone after the first no, and Android after the second one.
 */
export async function turnedOn(): Promise<void> {
  try {
    if ((await phone.permission()) === "can_ask") await phone.ask();
  } catch {
    // The screen says that the phone doesn't show any.
  }
  await refresh();
}
