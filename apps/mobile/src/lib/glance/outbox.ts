// Sends what was pressed on the watch or said to Siri. See section 7 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// The native part keeps each of these actions as a file, and only this app sends them. An action
// goes only once the API has said what became of it, or after a week. The API remembers its ID, so
// sending it again after a lost answer changes nothing. All of it belongs to one person: `begin` of
// keep.ts drops what is of anyone else, and nobody is told.

import {
  Glance,
  GlanceSettled,
  GlanceWaiting,
  readGlanceFile,
  type GlanceAction,
  type LateDose,
  type Went,
} from "@familia/domain";
import { waitAfter } from "@familia/sdk";
import { useSyncExternalStore } from "react";

import * as phone from "../../../modules/glance";
import { api } from "../api";
import { atSignOut } from "../at-sign-out";
import { isNotRenewed } from "../not-renewed";

import { forOutbox, ownerHere, refresh, type ForOutbox } from "./keep";
import {
  emptyFor,
  isOld,
  isSame,
  markOf,
  only,
  readActions,
  tooLate,
  undoOf,
  undoTooOld,
  withOutcome,
  type Kept,
  type Outcome,
  type ToSay,
} from "./kept-actions";
import { mayHaveMarks } from "./watch";

const FIRST_PAUSE = 30_000;
const LONGEST_PAUSE = 30 * 60_000;

type Mark = Extract<GlanceAction, { is: "mark" }>;
/** Doses at one time. The IDs are in small letters, as those of the API are. */
type Doses = Pick<Mark, "at" | "medicationIds">;

// ---- What the pages show ----

export type OutboxView = {
  /** The doses that wait to be saved. */
  doses: Doses[];
  /**
   * The doses that turned out to be marked, each with what `settled` was then. A page that was
   * asked for before that still has them as open ones.
   */
  marked: (Doses & { id: string; settled: number })[];
  /** How many presses about doses wait, and how many check-ins. */
  waiting: { doses: number; checkIns: number };
  toSay: ToSay[];
  /** Goes up each time that something was settled, so that a page can load again. */
  settled: number;
};

const NOTHING: OutboxView = {
  doses: [],
  marked: [],
  waiting: { doses: 0, checkIns: 0 },
  toSay: [],
  settled: 0,
};
let view = NOTHING;
const hearing = new Set<() => void>();
export const outboxNow = (): OutboxView => view;
function onOutbox(fn: () => void): () => void {
  hearing.add(fn);
  return () => void hearing.delete(fn);
}
export const useOutbox = (): OutboxView => useSyncExternalStore(onOutbox, outboxNow);
function show(next: Partial<OutboxView>): void {
  view = { ...view, ...next };
  for (const fn of hearing) fn();
}

// ---- What is kept ----

/** Theirs, and those of nobody knows whom. */
async function readKept(owner: string): Promise<Kept[]> {
  // `begin` has dropped all others already. Whatever happens, they are never sent.
  return (await readActions()).filter((one) => !one.action || one.action.owner === owner);
}

async function readSettled(owner: string): Promise<GlanceSettled> {
  const file = readGlanceFile(GlanceSettled, await phone.read("settled"));
  return file?.owner === owner ? file : emptyFor(owner);
}

/** Tells the widgets and Siri which times wait, as long as the next dose is shown there. */
async function writeWaiting(all: Kept[]): Promise<void> {
  const glance = readGlanceFile(Glance, await phone.read("glance"));
  const times = marksOf(all).map(({ id, at }) => ({ at, actionId: id }));
  const before = await phone.read("waiting");
  if (!glance?.nextDose || times.length === 0) {
    if (before === null) return;
    await phone.remove("waiting");
  } else {
    const waiting: GlanceWaiting = { v: 1, turn: glance.turn, times };
    const json = JSON.stringify(waiting);
    // The native part writes it too, and maybe with its fields in another order.
    const there = readGlanceFile(GlanceWaiting, before);
    if (there && JSON.stringify(there) === json) return;
    await phone.write("waiting", json);
  }
  await phone.reloadWidgets();
}

/** Those that will be sent: not one that they have taken back meanwhile. */
const marksOf = (all: Kept[]): Mark[] =>
  all.flatMap((one) => (one.action?.is === "mark" && !undoOf(one, all) ? [one.action] : []));

/** An iPhone writes a UUID in capital letters, and the doses of a page have it as the API does. */
const inSmall = (ids: string[]) => ids.map((id) => id.toLowerCase());

const countOf = (all: Kept[]): OutboxView["waiting"] => {
  const count = (is: ToSay["is"]) => all.filter((one) => one.action?.is === is).length;
  return { doses: marksOf(all).length + count("undo"), checkIns: count("checkIn") };
};

async function look(
  who: ForOutbox,
  owner: string,
): Promise<{ all: Kept[]; settled: GlanceSettled }> {
  const all = await readKept(owner);
  const settled = await readSettled(owner);
  // Someone else may see the pages by now.
  if (who.isOver()) throw new Error("they are not here any more");
  show({
    doses: marksOf(all).map(({ at, medicationIds }) => ({
      at,
      medicationIds: inSmall(medicationIds),
    })),
    waiting: countOf(all),
    toSay: settled.toSay,
  });
  // It is only for the widgets. What is sent doesn't depend on it.
  await writeWaiting(all).catch(() => undefined);
  return { all, settled };
}

// ---- What becomes of an action ----

/** With the doses of a mark that turned out to be marked, by it or by something else. */
type Answer = Outcome & { marked?: string[] };

/** The first one that can't be sent now. `after`: how long the API said to wait. */
class NotNow extends Error {
  constructor(
    readonly isOffline: boolean,
    readonly after = 0,
  ) {
    super("it is tried again later");
  }
}

function whatWent(one: Kept, doses: LateDose[]): Answer {
  if (doses.length === 0) throw new NotNow(false);
  const has = (...some: LateDose["went"][]) => doses.some(({ went }) => some.includes(went));
  const canUndo = has("created");
  const marked = doses
    .filter(({ went }) => went === "created" || went === "same" || went === "other")
    .map(({ medicationId }) => medicationId);
  if (has("created", "same")) {
    const went = has("other", "removed", "gone") ? "partly" : "saved";
    return { ...only(one, went, canUndo), marked };
  }
  if (has("gone")) return { ...only(one, "refused"), marked };
  const outcome = { ...only(one, "already"), marked };
  // They took it back themselves, here or on another device. That is nothing to tell them.
  return has("other") ? outcome : { ...outcome, says: null };
}

function statusOf(err: unknown): number | null {
  return (err as { response?: { status?: number } } | null)?.response?.status ?? null;
}
async function codeOf(err: unknown): Promise<unknown> {
  try {
    const { response } = err as { response: Response };
    return ((await response.clone().json()) as { error?: unknown }).error;
  } catch {
    return null;
  }
}

/** Fails with `NotNow` unless it is a clear no. */
async function whyNot(one: Kept, err: unknown): Promise<Outcome> {
  if (err instanceof NotNow) throw err;
  const status = statusOf(err);
  if (status === null) throw new NotNow(true);
  // Then the API has not looked at the action at all.
  if (isNotRenewed(err)) throw new NotNow(false, (waitAfter(err) ?? 0) * 1000);
  // 401: the session may be over. 403: the account can't be used now. 408: that is no answer.
  if (status < 400 || status >= 500 || [401, 403, 408, 429].includes(status)) {
    throw new NotNow(false, (waitAfter(err) ?? 0) * 1000);
  }
  if (one.is === "checkIn" && status === 409) {
    const code = await codeOf(err);
    // They have corrected or deleted it since, so they know of it.
    if (code === "already_saved" || code === "was_removed") {
      return { ...only(one, "already"), says: null };
    }
  }
  return only(one, "refused");
}

async function ask(one: Kept, action: GlanceAction): Promise<Answer> {
  if (action.is === "mark") {
    const { id, at, medicationIds, state, timeZone } = action;
    const { doses } = await api.markLateDoses({ id, at, medicationIds, state, timeZone });
    return whatWent(one, doses);
  }
  if (action.is === "undo") {
    const { changed } = await api.undoLateDoses(action.of);
    return only(one, changed ? "already" : "saved");
  }
  const { pain, mental, energy } = action;
  await api.submitCheckIn({
    ...(pain !== undefined && { pain }),
    ...(mental !== undefined && { mental }),
    ...(energy !== undefined && { energy }),
    ...{ draftId: action.id, answeredAt: action.tappedAt },
  });
  return only(one, "saved");
}

/** Fails with `NotNow` if it can't be sent, or if nobody knows what became of it. */
async function sendOne(who: ForOutbox, one: Kept, action: GlanceAction): Promise<Answer> {
  // While it is locked, a session can't be renewed without ending it at the next start.
  if (!(await phone.isUnlocked())) throw new NotNow(true);
  return phone.withTime(async () => {
    // First, or it would count as never sent.
    if (one.triedAt === null) await who.inTurn(() => phone.noteTry(one.id));
    if (who.isOver()) throw new NotNow(true);
    return ask(one, action).catch((err: unknown) => whyNot(one, err));
  });
}

/** With the undo of a mark that waits too: the mark itself is not sent any more. */
async function undo(who: ForOutbox, one: Kept, mark: Kept | undefined): Promise<Outcome> {
  if (!one.action) return only(one, "refused");
  if (!isOld(one, Date.now())) {
    const outcome = await sendOne(who, one, one.action);
    if (!mark) return outcome;
    const [{ went } = { went: "unknown" as Went }] = outcome.results;
    // As the API would say of that mark from now on: there is none of it.
    const itsMark = went === "refused" ? tooLate(mark) : "already";
    return { ...outcome, results: [...outcome.results, ...only(mark, itsMark).results] };
  }
  return undoTooOld(one, mark);
}

async function outcomeOf(who: ForOutbox, one: Kept, all: Kept[]): Promise<Answer> {
  const { action } = one;
  if (!action) return only(one, "refused");
  if (action.is === "undo") return undo(who, one, markOf(one, all));
  const itsUndo = undoOf(one, all);
  if (itsUndo) return undo(who, itsUndo, one);
  if (isOld(one, Date.now())) return only(one, tooLate(one));
  return sendOne(who, one, action);
}

/** First the result, then the file goes. If the app ends in between, the next run removes it. */
async function settle(who: ForOutbox, owner: string, answer: Answer): Promise<void> {
  const { results, marked = [] } = answer;
  await who.inTurn(async () => {
    const next = withOutcome(await readSettled(owner), answer, Date.now());
    await phone.write("settled", JSON.stringify(next));
    for (const { of } of results) await phone.removeAction(of.id);
    const settled = view.settled + 1;
    const taken = results.flatMap(({ of: { action }, went }) =>
      action?.is === "undo" && went === "saved" ? [action.of] : [],
    );
    show({
      settled,
      marked: [
        ...view.marked.filter(({ id }) => !taken.some((one) => isSame(one, id))),
        ...results.flatMap(({ of: { id, action } }) =>
          action?.is === "mark" && marked.length > 0
            ? [{ id, at: action.at, medicationIds: inSmall(marked), settled }]
            : [],
        ),
      ],
    });
  });
  for (const { of, went } of results) await phone.tell(of.id, went).catch(() => undefined);
}

// ---- Sending ----

/** All that wait, one at a time. Gives what could not be sent now, or null. */
async function sendAll(who: ForOutbox): Promise<NotNow | null> {
  const owner = await who.begin();
  /** The devices with one that could not be sent. A later one must not overtake it. */
  const stuck = new Set<string>();
  let notNow = null as NotNow | null;
  let hasSettled = false;
  try {
    for (;;) {
      const { all, settled } = await who.inTurn(() => look(who, owner));
      const mayGo = all.filter(({ action }) => !action || !stuck.has(action.from));
      // What is too old isn't sent, so it needs no connection.
      const next = notNow?.isOffline
        ? mayGo.find((one) => !one.action || isOld(one, Date.now()))
        : mayGo[0];
      if (!next) return notNow;
      if (settled.settled.some(({ id }) => isSame(id, next.id))) {
        await who.inTurn(() => phone.removeAction(next.id));
        continue;
      }
      try {
        await settle(who, owner, await outcomeOf(who, next, all));
        hasSettled = true;
      } catch (err) {
        if (!(err instanceof NotNow) || !next.action) throw err;
        stuck.add(next.action.from);
        notNow = new NotNow(err.isOffline, Math.max(err.after, notNow?.after ?? 0));
      }
    }
  } finally {
    if (hasSettled && !who.isOver()) void refresh();
  }
}

let running: Promise<void> | null = null;
let isAsked = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let pause = FIRST_PAUSE;

function later(after: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void run(), Math.max(pause, after));
  pause = Math.min(pause * 2, LONGEST_PAUSE);
}

function run(): Promise<void> {
  clearTimeout(timer);
  isAsked = true;
  running ??= (async () => {
    // Or it could end before `running` has it.
    await Promise.resolve();
    while (isAsked) {
      isAsked = false;
      const who = forOutbox();
      if (!who) continue;
      const notNow = await sendAll(who).catch(() => new NotNow(false));
      if (who.isOver()) continue;
      if (notNow) later(notNow.after);
      else pause = FIRST_PAUSE;
    }
    running = null;
  })();
  return running;
}

/**
 * Sends what waits, and tries again with growing pauses. Call it when the app opens, when the phone
 * is unlocked, and when something new is there. It never fails.
 */
export function send(): Promise<void> {
  pause = FIRST_PAUSE;
  return run();
}

/** For when their pages go. What waits stays on the phone. */
export function stopSending(): void {
  clearTimeout(timer);
  isAsked = false;
  // A page compares `settled` with what it was before, so it never goes down.
  show({ ...NOTHING, settled: view.settled });
}
atSignOut(async () => stopSending());

/** They have read these. If the phone can't keep that, they come back at the next start. */
export async function closeSaid(ids: readonly string[]): Promise<void> {
  const without = (all: ToSay[]) => all.filter(({ id }) => !ids.includes(id));
  show({ toSay: without(view.toSay) });
  const who = forOutbox();
  if (!who) return;
  await who
    .begin()
    .then((owner) =>
      who.inTurn(async () => {
        const file = await readSettled(owner);
        await phone.write("settled", JSON.stringify({ ...file, toSay: without(file.toSay) }));
      }),
    )
    .catch(() => undefined);
}

/** What signing out would lose. */
export type Left = {
  /** How many are not saved yet. Null if the phone can't tell. */
  waiting: number | null;
  /** Whether something wasn't saved, or maybe not, and they haven't closed the line about it. */
  isUnread: boolean;
  /** Whether a watch that hasn't answered may have doses that this phone doesn't know of. */
  mayBeOnWatch: boolean;
};
const NONE_LEFT: Left = { waiting: 0, isUnread: false, mayBeOnWatch: false };

async function leftNow(): Promise<Left> {
  const owner = await ownerHere();
  if (owner === null) return NONE_LEFT;
  const all = await readKept(owner);
  const { doses, checkIns } = countOf(all);
  // One that can't be read is never sent, but nobody has told them so yet.
  const unreadable = all.filter(({ action }) => !action).length;
  const { toSay } = await readSettled(owner);
  return {
    waiting: doses + checkIns + unreadable,
    isUnread: toSay.length > 0,
    mayBeOnWatch: await mayHaveMarks(),
  };
}

/** Before they sign out: tries to send for at most `ms`, and gives what would be lost. */
export async function leftToSend(ms: number): Promise<Left> {
  if (!phone.canKeep) return NONE_LEFT;
  const before: Left = await leftNow().catch(() => ({ ...NONE_LEFT, waiting: null }));
  // Without anything to send there is nothing to wait for.
  if (before.waiting !== 0) {
    let wait: ReturnType<typeof setTimeout> | undefined;
    const isTime = new Promise<void>((resolve) => (wait = setTimeout(resolve, ms)));
    await Promise.race([send(), isTime]);
    clearTimeout(wait);
  }
  // If nobody can tell any more, what was there before counts.
  return leftNow().catch(() => before);
}
