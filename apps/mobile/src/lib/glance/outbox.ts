// Sends what was pressed on the watch or said to Siri. See section 7 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// The native part keeps each of these actions as a file, and only this app sends them. An action
// goes only once the API has said what became of it, or after a week. The API remembers its ID, so
// sending it again after a lost answer changes nothing. All of it belongs to one person: `begin` of
// keep.ts drops what is of anyone else, and nobody is told.

import {
  ACTION_DAYS,
  Glance,
  GlanceAction,
  GlanceSettled,
  GlanceWaiting,
  readGlanceFile,
  SETTLED_DAYS,
  type LateDose,
  type Went,
} from "@familia/domain";
import { waitAfter } from "@familia/sdk";
import { useSyncExternalStore } from "react";

import * as phone from "../../../modules/glance";
import { api } from "../api";
import { atSignOut } from "../at-sign-out";

import { forOutbox, ownerHere, refresh, type ForOutbox } from "./keep";

const DAY = 24 * 60 * 60 * 1000;
const FIRST_PAUSE = 30_000;
const LONGEST_PAUSE = 30 * 60_000;

type Mark = Extract<GlanceAction, { is: "mark" }>;
type ToSay = GlanceSettled["toSay"][number];
type Result = Omit<GlanceSettled["settled"][number], "at">;

// ---- What the pages show ----

export type OutboxView = {
  /** The doses that wait to be saved. */
  doses: Pick<Mark, "at" | "medicationIds">[];
  /** How many presses about doses wait, and how many check-ins. */
  waiting: { doses: number; checkIns: number };
  toSay: ToSay[];
  /** Goes up each time that something was settled, so that a page can load again. */
  settled: number;
};

const NOTHING: OutboxView = {
  doses: [],
  waiting: { doses: 0, checkIns: 0 },
  toSay: [],
  settled: 0,
};
let view = NOTHING;
const hearing = new Set<() => void>();
const outboxNow = (): OutboxView => view;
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

/** `action` is null if this version can't read it. */
type Kept = { id: string; triedAt: string | null; action: GlanceAction | null; is: ToSay["is"] };

/** An iPhone writes a UUID in capital letters. */
const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const undoOf = ({ id }: Kept, all: Kept[]) =>
  all.find(({ action }) => action?.is === "undo" && isSame(action.of, id));

function kindIn(json: string): ToSay["is"] {
  try {
    const { is } = JSON.parse(json) as { is?: unknown };
    return is === "undo" || is === "checkIn" ? is : "mark";
  } catch {
    return "mark";
  }
}

/** In the order of the device that made them. One that can't be read is first. */
async function readKept(owner: string): Promise<Kept[]> {
  const kept = (await phone.actions()).map(({ id, json, triedAt }): Kept => {
    const action = readGlanceFile(GlanceAction, json);
    return { id, triedAt, action, is: action?.is ?? kindIn(json) };
  });
  return (
    kept
      // `begin` has dropped these already. Whatever happens, they are never sent.
      .filter(({ action }) => !action || action.owner === owner)
      .sort((a, b) => (a.action?.n ?? -1) - (b.action?.n ?? -1))
  );
}

async function readSettled(owner: string): Promise<GlanceSettled> {
  const file = readGlanceFile(GlanceSettled, await phone.read("settled"));
  return file?.owner === owner ? file : { v: 1, owner, settled: [], toSay: [] };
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
    doses: marksOf(all).map(({ at, medicationIds }) => ({ at, medicationIds })),
    waiting: countOf(all),
    toSay: settled.toSay,
  });
  // It is only for the widgets. What is sent doesn't depend on it.
  await writeWaiting(all).catch(() => undefined);
  return { all, settled };
}

// ---- What becomes of an action ----

/** The results of an action, and of the mark that it took back. */
type Outcome = { results: (Omit<Result, "id"> & { of: Kept })[]; says: Kept | null };

const only = (of: Kept, went: Went, canUndo = false): Outcome => ({
  results: [{ of, went, canUndo }],
  says: went === "saved" ? null : of,
});

/** The first one that can't be sent now. `after`: how long the API said to wait. */
class NotNow extends Error {
  constructor(
    readonly isOffline: boolean,
    readonly after = 0,
  ) {
    super("it is tried again later");
  }
}

const isOld = ({ action }: Kept, now: number) =>
  action !== null && now - Date.parse(action.tappedAt) > ACTION_DAYS * DAY;

/** Without a try it was surely not saved. */
const tooLate = (one: Kept): Went => (one.triedAt === null ? "refused" : "unknown");

function whatWent(one: Kept, doses: LateDose[]): Outcome {
  if (doses.length === 0) throw new NotNow(false);
  const has = (...some: LateDose["went"][]) => doses.some(({ went }) => some.includes(went));
  const canUndo = has("created");
  if (has("created", "same")) {
    return only(one, has("other", "removed", "gone") ? "partly" : "saved", canUndo);
  }
  if (has("gone")) return only(one, "refused");
  const outcome = only(one, "already");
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

async function ask(one: Kept, action: GlanceAction): Promise<Outcome> {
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
async function sendOne(who: ForOutbox, one: Kept, action: GlanceAction): Promise<Outcome> {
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
  const outcome = only(one, tooLate(one));
  if (!mark) return outcome;
  const itsMark = only(mark, tooLate(mark));
  // One that was never sent is not saved, and that is what they wanted.
  return {
    results: [...outcome.results, ...itsMark.results],
    says: mark.triedAt === null ? null : mark,
  };
}

async function outcomeOf(who: ForOutbox, one: Kept, all: Kept[]): Promise<Outcome> {
  const { action } = one;
  if (!action) return only(one, "refused");
  if (action.is === "undo") {
    return undo(
      who,
      one,
      all.find((other) => other.action?.is === "mark" && isSame(other.id, action.of)),
    );
  }
  const itsUndo = undoOf(one, all);
  if (itsUndo) return undo(who, itsUndo, one);
  if (isOld(one, Date.now())) return only(one, tooLate(one));
  return sendOne(who, one, action);
}

/** First the result, then the file goes. If the app ends in between, the next run removes it. */
async function settle(who: ForOutbox, owner: string, { results, says }: Outcome): Promise<void> {
  const ids = results.map(({ of }) => of.id);
  const isIn = (id: string) => ids.some((one) => isSame(one, id));
  /** The marks of which nothing can be taken back any more. */
  const undone = results.flatMap(({ of: { action }, went }) =>
    action?.is === "undo" && (went === "saved" || went === "already") ? [action.of] : [],
  );
  await who.inTurn(async () => {
    const before = await readSettled(owner);
    const now = Date.now();
    const said = says && results.find(({ of }) => of === says);
    const next: GlanceSettled = {
      ...before,
      settled: [
        ...before.settled
          .filter(({ id, at }) => !isIn(id) && now - Date.parse(at) <= SETTLED_DAYS * DAY)
          .map((one) =>
            undone.some((id) => isSame(id, one.id)) ? { ...one, canUndo: false } : one,
          ),
        // One that can't be read may have any name, and then no device asks for it.
        ...results
          .map(({ of, went, canUndo }) => ({
            id: of.id,
            went,
            canUndo,
            at: new Date(now).toISOString(),
          }))
          .filter((one) => GlanceSettled.shape.settled.element.safeParse(one).success),
      ],
      toSay: [
        ...before.toSay.filter(({ id }) => !isIn(id)),
        ...(says && said && said.went !== "saved"
          ? [{ id: says.id, is: says.is, went: said.went, at: timeOf(says) }]
          : []),
      ],
    };
    await phone.write("settled", JSON.stringify(next));
    for (const id of ids) await phone.removeAction(id);
    show({ settled: view.settled + 1 });
  });
  for (const { of, went } of results) await phone.tell(of.id, went).catch(() => undefined);
}
const timeOf = ({ action }: Kept) => (action?.is === "mark" ? action.at : null);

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
  show(NOTHING);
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

/** Before they sign out: tries for at most `ms`, and gives how many would be lost. */
export async function leftToSend(ms: number): Promise<number> {
  if (!phone.canKeep) return 0;
  let wait: ReturnType<typeof setTimeout> | undefined;
  const isTime = new Promise<void>((resolve) => (wait = setTimeout(resolve, ms)));
  const count = async () => {
    const owner = await ownerHere();
    const { doses, checkIns } = countOf(owner === null ? [] : await readKept(owner));
    return doses + checkIns;
  };
  try {
    // Without anything to send there is nothing to wait for.
    if ((await count()) > 0) await Promise.race([send(), isTime]);
    return await count();
  } catch {
    // Nobody can tell, and signing out must work all the same.
    return 0;
  } finally {
    clearTimeout(wait);
  }
}
