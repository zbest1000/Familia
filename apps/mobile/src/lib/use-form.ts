import { t } from "@familia/copy";
import {
  checkupProblem,
  familyProblem,
  isNotFound,
  mayHaveWorked,
  savedAlready,
} from "@familia/sdk";
import { randomUUID } from "expo-crypto";
import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

import { useDrafts, type Draft, type FormProblem } from "./drafts";
import { notice } from "./notice";
import { whyNotSurelySaved } from "./why-failed";

type Options<V extends object> = {
  /** Its own name, such as "measurement:new" or `measurement:${id}`. It stays in memory. */
  name: string;
  /** The form before they type: empty, or what is saved already. */
  start: V;
  /** The first thing that can't be saved like this, or null. */
  check?: (values: V) => { field: (keyof V & string) | null; message: string } | null;
  /** What to call a field in a sentence. Without it, that is the label that the page shows. */
  labels?: Partial<Record<keyof V & string, string>>;
  /**
   * Sends it. Give `draftId` to the API if the request takes one: it is the same each time
   * until the form is saved, so that a repeat after a lost answer is not saved twice.
   * `draftTry` counts the tries from 1.
   */
  save: (values: V, tried: { draftId: string; draftTry: number }) => Promise<unknown>;
  /**
   * Changes the record that this form was saved as before, to what it says now. For a new record
   * whose request takes a `draftId`: see `savedAlready` below. If a change needs the `updatedAt`
   * of the saved one, load that first.
   */
  update?: (id: string, values: V) => Promise<unknown>;
  /**
   * For how many milliseconds, on the same day, other answers are a correction of what was tried,
   * and get the same `draftId`. Always, unless the API puts them in place of the saved ones, as
   * for a check-in.
   */
  correctsFor?: number;
  /**
   * In place of `correctsFor`, where the API takes a repeat for the same thing whatever it says, as
   * for an alert: only the very same answers get the same `draftId`, and only for so many
   * milliseconds. `of` is what counts of them.
   */
  onlySame?: { for: number; of: (values: V) => object };
  /** Whether nothing of theirs is in it. What they write next is then something else. */
  isEmpty?: (values: V) => boolean;
  /** Only if the screen is still there. */
  onSaved?: () => void;
  /** What to say if it can't be saved, for an error that has its own sentence. Null for others. */
  explain?: (err: unknown) => string | null | Promise<string | null>;
};

export type Form<V extends object> = {
  values: V;
  /**
   * The same, with what a field has just reported and the page doesn't show yet. For a change of a part
   * of one of them: two fields can report before the page is drawn again, and `values` would then take
   * back what the first one said.
   */
  now: () => V;
  set: (some: Partial<V>) => void;
  busy: boolean;
  /** Whether there is something that is not saved. */
  isChanged: boolean;
  /** What is wrong, for `Problem` near the button. Null if a field already says it. */
  problem: string | null;
  /** Whether nobody knows if it was saved. Then `problem` is not shown as a mistake, in red. */
  isUnsure: boolean;
  /**
   * The field that is wrong, or null. With `SaveFoot` or `SaveButton` the page goes to it, if the
   * field has the same `name`.
   */
  wrong: { name: string; label: string | null; problem: string } | null;
  /** What is wrong with one field, for its `problem`. */
  problemOf: (field: keyof V & string) => string | null;
  /**
   * Not null if this form was saved before, although no answer came, and says something else now.
   * Only the person knows if that is a change of the saved one or another one, and saving again
   * can't work until they say so. `SaveButton` asks them.
   */
  savedAlready: {
    id: string;
    /** Puts what is typed in place of what is saved. Null without `update`. */
    change: (() => Promise<boolean>) | null;
    /** Saves what is typed as one more. */
    another: () => Promise<boolean>;
  } | null;
  /**
   * True once it is saved. `quietly`: whoever calls it goes to the field that is wrong, so that is
   * not read aloud here too. Everything else always is.
   */
  submit: (how?: { quietly?: boolean }) => Promise<boolean>;
  /**
   * They go on with something else, such as looking for a country: an answer to an earlier press that
   * is about no field, "You haven't changed anything.", is not true any more.
   */
  moveOn: () => void;
  /** Back to `start`. */
  discard: () => void;
};

/**
 * Whether these answers belong to what was tried before. The very same ones always do: they may
 * be saved already. As `isSameDraft` on the website.
 */
function isSameDraft(before: NonNullable<Draft["tried"]>, next: string, correctsFor?: number) {
  if (correctsFor === undefined || before.answers.includes(next)) return true;
  const age = Date.now() - before.since;
  const isToday = new Date(before.since).toDateString() === new Date().toDateString();
  // Less than nothing if the clock was set back. Then nobody knows how long it was.
  return isToday && age >= 0 && age <= correctsFor;
}

/** Under which ID to send these answers, with all that were sent under it. */
function tryAgain(
  before: Draft["tried"],
  values: object,
  correctsFor?: number,
): NonNullable<Draft["tried"]> {
  const next = JSON.stringify(values);
  return before && isSameDraft(before, next, correctsFor)
    ? { ...before, answers: [...before.answers, next] }
    : { id: randomUUID(), since: Date.now(), answers: [next] };
}

/** The same for `onlySame`: these answers, if they were tried a short while ago, or else a new ID. */
function tryEach(before: NonNullable<Draft["triedEach"]>, answers: object, lasts: number) {
  const next = JSON.stringify(answers);
  const age = (since: number) => Date.now() - since;
  const recent = before.filter(({ since }) => age(since) >= 0 && age(since) <= lasts);
  const same = recent.find((one) => one.answers[0] === next);
  const now = same
    ? { ...same, answers: [...same.answers, next] }
    : { id: randomUUID(), since: Date.now(), answers: [next] };
  return { now, all: [...recent.filter((one) => one !== same), now] };
}

/**
 * A form that keeps what was typed while the person looks at other screens, in memory only. It
 * is forgotten once it is saved, or when they sign out. While it is saved it can't be sent
 * again, also if they leave and come back meanwhile.
 */
export function useForm<V extends object>(options: Options<V>): Form<V> {
  const { name, start } = options;
  const { all, latest, change, forget } = useDrafts();
  const { values: typed, busy = false, problem = null, savedAs = null } = all.get(name) ?? {};

  // The newest ones, for what goes on after an `await`.
  const now = useRef(options);
  now.current = options;
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const valuesNow = () => (latest(name).values as V | undefined) ?? now.current.start;

  function tell(next: FormProblem, isShown = false) {
    change(name, { problem: next, busy: false });
    // A screen reader doesn't notice it by itself, nor the same one again.
    if (isHere.current && !isShown) AccessibilityInfo.announceForAccessibility(next.message);
  }

  async function tellWhy(err: unknown): Promise<false> {
    const says = { failed: t("en", "form.failed"), unsure: t("en", "form.unsure") };
    const why = (await now.current.explain?.(err)) ?? whyNotSurelySaved(err, says);
    tell({ field: null, message: why, isUnsure: mayHaveWorked(err) });
    return false;
  }

  function finish(): true {
    // Not if they signed out meanwhile.
    const isTheirs = latest(name).busy;
    forget(name);
    if (isHere.current) now.current.onSaved?.();
    // The app was locked meanwhile, or they went on: without a word they would enter it again.
    else if (isTheirs)
      notice.show(t("en", "form.savedMeanwhile"), t("en", "form.savedMeanwhile.about"));
    return true;
  }

  async function submit({ quietly = false } = {}): Promise<boolean> {
    if (latest(name).busy) return false;
    const values = valuesNow();
    const wrong = now.current.check?.(values);
    if (wrong) {
      tell(wrong, quietly && wrong.field !== null);
      return false;
    }
    const { onlySame } = now.current;
    const each =
      onlySame && tryEach(latest(name).triedEach ?? [], onlySame.of(values), onlySame.for);
    const tried = each?.now ?? tryAgain(latest(name).tried, values, now.current.correctsFor);
    const ids = each ? { triedEach: each.all } : { tried };
    change(name, { ...ids, busy: true, problem: null, savedAs: null });
    try {
      await now.current.save(values, { draftId: tried.id, draftTry: tried.answers.length });
    } catch (err) {
      const id = await savedAlready(err);
      if (id) {
        change(name, { savedAs: id });
        tell({ field: null, message: t("en", "form.savedAlready") });
        return false;
      }
      // For a checkup it doesn't say which one. The same ID would be refused each time.
      if ((await checkupProblem(err)) === "already_saved") change(name, { tried: undefined });
      // It was made, and is over by now. The next try is about a new one.
      if ((await familyProblem(err)) === "family_ended") change(name, { tried: undefined });
      return tellWhy(err);
    }
    return finish();
  }

  async function changeSaved(id: string): Promise<boolean> {
    if (latest(name).busy) return false;
    change(name, { busy: true, problem: null });
    try {
      await now.current.update?.(id, valuesNow());
    } catch (err) {
      if (!isNotFound(err)) return tellWhy(err);
      change(name, { savedAs: null, tried: undefined });
      tell({ field: null, message: t("en", "form.savedAlready.gone") });
      return false;
    }
    return finish();
  }

  async function addAnother(): Promise<boolean> {
    if (latest(name).busy) return false;
    change(name, { savedAs: null, tried: undefined });
    return submit();
  }

  return {
    values: (typed as V | undefined) ?? start,
    now: valuesNow,
    set: (some) => {
      // The answer to what is being sent would forget it.
      if (latest(name).busy) return;
      const values = { ...valuesNow(), ...some };
      const isEmpty =
        now.current.isEmpty?.(values) ??
        JSON.stringify(values) === JSON.stringify(now.current.start);
      change(name, {
        values,
        problem: null,
        savedAs: null,
        ...(isEmpty && { tried: undefined }),
      });
    },
    busy,
    isChanged: typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start),
    problem: problem && problem.field === null ? problem.message : null,
    isUnsure: problem?.isUnsure ?? false,
    wrong:
      problem?.field == null
        ? null
        : {
            name: problem.field,
            label: options.labels?.[problem.field as keyof V & string] ?? null,
            problem: problem.message,
          },
    problemOf: (field) => (problem?.field === field ? problem.message : null),
    savedAlready: savedAs
      ? {
          id: savedAs,
          change: options.update ? () => changeSaved(savedAs) : null,
          another: addAnother,
        }
      : null,
    submit,
    moveOn: () => {
      const { busy, problem } = latest(name);
      if (!busy && problem?.field === null) change(name, { problem: null });
    },
    discard: () => {
      if (!latest(name).busy) forget(name);
    },
  };
}
