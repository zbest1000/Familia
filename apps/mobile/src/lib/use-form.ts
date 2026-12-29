import { t } from "@familia/copy";
import { randomUUID } from "expo-crypto";
import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

import { useDrafts, type Draft, type FormProblem } from "./drafts";
import { whyFailed } from "./why-failed";

type Options<V extends object> = {
  /** Its own name, such as "measurement:new" or `measurement:${id}`. It stays in memory. */
  name: string;
  /** The form before they type: empty, or what is saved already. */
  start: V;
  /** The first thing that can't be saved like this, or null. */
  check?: (values: V) => { field: (keyof V & string) | null; message: string } | null;
  /**
   * Sends it. Give `draftId` to the API if the request takes one: it is the same each time
   * until the form is saved, so that a repeat after a lost answer is not saved twice.
   * `draftTry` counts the tries from 1.
   */
  save: (values: V, tried: { draftId: string; draftTry: number }) => Promise<unknown>;
  /**
   * For how many milliseconds other answers are a correction of what was tried, and get the same
   * `draftId`. Always, unless the API puts them in place of the saved ones, as for a check-in.
   */
  correctsFor?: number;
  /** Only if the screen is still there. */
  onSaved?: () => void;
  /** What to say if it can't be saved, for an error that has its own sentence. Null for others. */
  explain?: (err: unknown) => string | null | Promise<string | null>;
};

export type Form<V extends object> = {
  values: V;
  set: (some: Partial<V>) => void;
  busy: boolean;
  /** Whether there is something that is not saved. */
  isChanged: boolean;
  /** What is wrong, for `Problem` near the button. Null if a field already says it. */
  problem: string | null;
  /** What is wrong with one field, for its `problem`. */
  problemOf: (field: keyof V & string) => string | null;
  /** True once it is saved. */
  submit: () => Promise<boolean>;
  /** Back to `start`. */
  discard: () => void;
};

/** Under which ID to send these answers, and which try with it that is. */
function tryAgain(
  before: Draft["tried"],
  answers: object,
  correctsFor = Infinity,
): NonNullable<Draft["tried"]> {
  const values = JSON.stringify(answers);
  if (before) {
    const age = Date.now() - before.since;
    // Less than nothing if the clock was set back. Then nobody knows how long it was.
    const isRecent = correctsFor === Infinity || (age >= 0 && age <= correctsFor);
    if (isRecent || values === before.values) return { ...before, values, count: before.count + 1 };
  }
  return { id: randomUUID(), count: 1, since: Date.now(), values };
}

/**
 * A form that keeps what was typed while the person looks at other screens, in memory only. It
 * is forgotten once it is saved, or when they sign out. While it is saved it can't be sent
 * again, also if they leave and come back meanwhile.
 */
export function useForm<V extends object>(options: Options<V>): Form<V> {
  const { name, start } = options;
  const { all, latest, change, forget } = useDrafts();
  const { values: typed, busy = false, problem = null } = all.get(name) ?? {};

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

  function tell(next: FormProblem) {
    change(name, { problem: next, busy: false });
    // A screen reader doesn't notice it by itself, nor the same one again.
    if (isHere.current) AccessibilityInfo.announceForAccessibility(next.message);
  }

  async function submit(): Promise<boolean> {
    if (latest(name).busy) return false;
    const values = valuesNow();
    const wrong = now.current.check?.(values);
    if (wrong) {
      tell(wrong);
      return false;
    }
    const tried = tryAgain(latest(name).tried, values, now.current.correctsFor);
    change(name, { tried, busy: true, problem: null });
    try {
      await now.current.save(values, { draftId: tried.id, draftTry: tried.count });
    } catch (err) {
      const why = (await now.current.explain?.(err)) ?? whyFailed(err, t("en", "form.failed"));
      tell({ field: null, message: why });
      return false;
    }
    forget(name);
    if (isHere.current) now.current.onSaved?.();
    return true;
  }

  return {
    values: (typed as V | undefined) ?? start,
    set: (some) => {
      // The answer to what is being sent would forget it.
      if (latest(name).busy) return;
      change(name, { values: { ...valuesNow(), ...some }, problem: null });
    },
    busy,
    isChanged: typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start),
    problem: problem && problem.field === null ? problem.message : null,
    problemOf: (field) => (problem?.field === field ? problem.message : null),
    submit,
    discard: () => {
      if (!latest(name).busy) forget(name);
    },
  };
}
