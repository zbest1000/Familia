import { inCycleOrder, isEmptyCycleDay, type CycleAnswers, type CycleDay } from "@familia/domain";

import { useDrafts, type Draft } from "../../lib/drafts";

/**
 * With the version that the person saw, so that they never replace one that they didn't, and with
 * what was saved somewhere else meanwhile. That is kept here until they say which one is right, so
 * that they are still asked if they leave the day and come back.
 */
export type DayDraft = CycleAnswers & { seen: string | null; theirs: CycleDay | null };

const START = "cycle-day:";
export const draftName = (date: string): string => `${START}${date}`;

export const answersOf = ({ bleeding, body, mood, pain }: CycleAnswers): CycleAnswers =>
  inCycleOrder({ bleeding, body, mood, pain });

const NOTHING: CycleAnswers = { bleeding: null, body: [], mood: [], pain: null };

export const draftOf = (day: CycleDay | undefined): DayDraft => ({
  ...answersOf(day ?? NOTHING),
  seen: day?.updatedAt ?? null,
  theirs: null,
});

const isSame = (a: CycleAnswers, b: CycleAnswers) =>
  JSON.stringify(answersOf(a)) === JSON.stringify(answersOf(b));

/** Whether these answers say something else than what is saved for the day. */
export const isUnsaved = (answers: CycleAnswers, saved: CycleDay | undefined): boolean =>
  saved ? !isSame(answers, saved) : !isEmptyCycleDay(answers);

/** The dates with something that is not saved, oldest first. */
export function unsavedDays(all: ReadonlyMap<string, Draft>, days: readonly CycleDay[]): string[] {
  return [...all]
    .flatMap(([name, { values }]) => {
      if (!name.startsWith(START) || !values) return [];
      const date = name.slice(START.length);
      const saved = days.find((day) => day.date === date);
      return isUnsaved(values as DayDraft, saved) ? [date] : [];
    })
    .sort();
}

/** What is typed for some day is being saved now. */
export const isSavingDay = (all: ReadonlyMap<string, Draft>): boolean =>
  [...all].some(([name, { busy }]) => name.startsWith(START) && busy === true);

/** Forgets what was typed for every day. They asked for all of it to be gone. */
export function useForgetDays(): () => void {
  const { all, forget } = useDrafts();
  return () => {
    for (const name of all.keys()) if (name.startsWith(START)) forget(name);
  };
}
