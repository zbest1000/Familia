// What came from the watch or Siri and is kept on this phone, and for how long. See sections 4.7 and
// 7.2 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// The answers of a check-in, the medicines and the dose times stay for at most 7 days, and what
// became of an action for at most 8. outbox.ts sees to that while it can send, and `dropOld` while
// nobody is here who could.

import {
  ACTION_DAYS,
  GlanceAction,
  GlanceSettled,
  readGlanceFile,
  SETTLED_DAYS,
  type Went,
} from "@familia/domain";

import * as phone from "../../../modules/glance";

const DAY = 24 * 60 * 60 * 1000;
/** How far the clock of a watch may be ahead of the one of the phone. */
const MOST_AHEAD = 5 * 60 * 1000;

export type ToSay = GlanceSettled["toSay"][number];

/** `action` is null if this version can't read it. */
export type Kept = {
  id: string;
  triedAt: string | null;
  action: GlanceAction | null;
  is: ToSay["is"];
  /** Also of one that can't be read otherwise. Null if nobody can tell. */
  owner: string | null;
  /** When it was pressed, in milliseconds. Null if nobody can tell. */
  tappedAt: number | null;
};

/** The results of an action, and of the mark that it took back. */
export type Outcome = {
  results: { of: Kept; went: Went; canUndo: boolean }[];
  /** The one that they are told of, if any. */
  says: Kept | null;
};

/** An iPhone writes a UUID in capital letters, and the API doesn't. */
export const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whatever can be made out, also of an action that this version can't read. */
function fieldsIn(json: string): { is?: unknown; owner?: unknown; tappedAt?: unknown } {
  try {
    return Object(JSON.parse(json)) as object;
  } catch {
    return {};
  }
}
/**
 * Also of an action that this version can't read otherwise: it is still theirs, and the outbox has
 * to say what became of it. Null if nobody can tell whose it is.
 */
export function ownerIn(json: string): string | null {
  const { owner } = fieldsIn(json);
  return typeof owner === "string" ? owner : null;
}

/** Of everyone, in the order of the device that made them. One that can't be read is first. */
export async function readActions(): Promise<Kept[]> {
  const kept = (await phone.actions()).map(({ id, json, triedAt }): Kept => {
    const action = readGlanceFile(GlanceAction, json);
    const { is, tappedAt } = fieldsIn(json);
    const at = typeof tappedAt === "string" ? Date.parse(tappedAt) : NaN;
    return {
      ...{ id, triedAt, action, owner: ownerIn(json) },
      is: is === "undo" || is === "checkIn" ? is : "mark",
      tappedAt: Number.isNaN(at) ? null : at,
    };
  });
  return kept.sort((a, b) => (a.action?.n ?? -1) - (b.action?.n ?? -1));
}

export const undoOf = ({ id }: Kept, all: Kept[]) =>
  all.find(({ action }) => action?.is === "undo" && isSame(action.of, id));
export const markOf = ({ action }: Kept, all: Kept[]) =>
  action?.is === "undo"
    ? all.find((other) => other.action?.is === "mark" && isSame(other.id, action.of))
    : undefined;

export const only = (of: Kept, went: Went, canUndo = false): Outcome => ({
  results: [{ of, went, canUndo }],
  says: went === "saved" ? null : of,
});

// ---- Too old ----

/**
 * One that doesn't say when it was pressed counts from when `dropOld` first saw it. So does one from
 * a clock that was ahead: it can't have been pressed after that.
 */
export function isOld({ tappedAt, triedAt }: Kept, now: number): boolean {
  const known = [tappedAt, triedAt === null ? null : Date.parse(triedAt)].filter(
    (one) => one !== null,
  );
  return known.length > 0 && now - Math.min(...known) > ACTION_DAYS * DAY;
}

/** Without a try it was surely not saved. */
export const tooLate = (one: Kept): Went => (one.triedAt === null ? "refused" : "unknown");

/** One that was never sent is not saved, and that is what they wanted. */
const saysOfUndone = (mark: Kept) => (mark.triedAt === null ? null : mark);

/** What becomes of an undo that isn't sent any more, and of its mark if that waits too. */
export function undoTooOld(one: Kept, mark: Kept | undefined): Outcome {
  const outcome = only(one, tooLate(one));
  if (!mark) return outcome;
  return {
    results: [...outcome.results, ...only(mark, tooLate(mark)).results],
    says: saysOfUndone(mark),
  };
}

function tooOld(one: Kept, all: Kept[], now: number): Outcome {
  if (!one.action) return only(one, "refused");
  if (one.action.is === "undo") return undoTooOld(one, markOf(one, all));
  const outcome = only(one, tooLate(one));
  const undo = undoOf(one, all);
  if (!undo) return outcome;
  // Its undo may still be sent. The API knows the mark by its ID alone.
  return isOld(undo, now) ? undoTooOld(undo, one) : { ...outcome, says: saysOfUndone(one) };
}

// ---- What became of them ----

/** Without the results that are too old, and without the dose times of what is still to say. */
function withoutOld(file: GlanceSettled, now: number): GlanceSettled {
  const settled = file.settled.filter(({ at }) => now - Date.parse(at) <= SETTLED_DAYS * DAY);
  const isThere = (id: string) => settled.some((one) => isSame(one.id, id));
  const toSay = file.toSay.map((one) => (isThere(one.id) ? one : { ...one, at: null }));
  return { ...file, settled, toSay };
}

/** `before` with what became of an action. */
export function withOutcome(
  before: GlanceSettled,
  { results, says }: Outcome,
  now: number,
): GlanceSettled {
  const isIn = (id: string) => results.some(({ of }) => isSame(of.id, id));
  const marksOfUndos = (...some: Went[]) =>
    results.flatMap(({ of: { action }, went }) =>
      action?.is === "undo" && some.includes(went) ? [action.of] : [],
    );
  /** The marks of which nothing can be taken back any more. */
  const done = marksOfUndos("saved", "already");
  /** Nothing of these is saved now, as they wanted. So what was said about them isn't true. */
  const undone = marksOfUndos("saved");
  const said = says && results.find(({ of }) => of === says);
  const next: GlanceSettled = {
    ...before,
    settled: [
      ...before.settled
        .filter(({ id }) => !isIn(id))
        .map((one) => (done.some((id) => isSame(id, one.id)) ? { ...one, canUndo: false } : one)),
      // One that can't be read may have any name, and then no device asks for it.
      ...results
        .map(({ of, went, canUndo }) => ({
          ...{ id: of.id, went, canUndo },
          at: new Date(now).toISOString(),
        }))
        .filter((one) => GlanceSettled.shape.settled.element.safeParse(one).success),
    ],
    toSay: [
      ...before.toSay.filter(({ id }) => !isIn(id) && !undone.some((one) => isSame(one, id))),
      ...(says && said && said.went !== "saved"
        ? [{ id: says.id, is: says.is, went: said.went, at: timeOf(says) }]
        : []),
    ],
  };
  return withoutOld(next, now);
}
const timeOf = ({ action }: Kept) => (action?.is === "mark" ? action.at : null);

/**
 * For while nobody can send: they are signed out, or their account can't be used. Of what is too
 * old, only what the same person is told later stays, without answers, medicines or times. Never
 * beside anything else that writes these files. Fails if something may still be there.
 */
export async function dropOld(): Promise<void> {
  const now = Date.now();
  const all = await readActions();
  for (const { id, tappedAt, triedAt } of all) {
    const saysWhen = tappedAt !== null && tappedAt <= now + MOST_AHEAD;
    if (!saysWhen && triedAt === null) await phone.noteTry(id);
  }
  const old = all.filter((one) => isOld(one, now));

  const json = await phone.read("settled");
  const before = readGlanceFile(GlanceSettled, json);
  const owner = before?.owner ?? old.find((one) => one.owner !== null)?.owner;
  const gone = new Set(old.map(({ id }) => id));
  let next = owner === undefined || owner === null ? null : (before ?? emptyFor(owner));
  // Nobody is told of one of somebody else, or of nobody knows whom.
  for (const one of old.filter((some) => next && some.owner === next.owner)) {
    if (!next || next.settled.some(({ id }) => isSame(id, one.id))) continue;
    const outcome = tooOld(one, all, now);
    for (const { of } of outcome.results) gone.add(of.id);
    next = withOutcome(next, outcome, now);
  }
  next = next && withoutOld(next, now);
  if (!next || next.settled.length + next.toSay.length === 0) {
    if (json !== null) await phone.remove("settled");
  } else if (JSON.stringify(next) !== JSON.stringify(before)) {
    await phone.write("settled", JSON.stringify(next));
  }
  // Only now: if the app ends in between, the next time finds their results.
  for (const id of gone) await phone.removeAction(id);
}
export const emptyFor = (owner: string): GlanceSettled => ({
  ...{ v: 1, owner, settled: [], toSay: [] },
});
