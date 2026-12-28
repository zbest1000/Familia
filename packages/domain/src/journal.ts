// What the daily journal says about a period. It counts and quotes, and never interprets: no
// averages, no trends, and no word on whether an answer is good or bad.

import type { CheckIn } from "./health.js";

/** The questions with a number for an answer. Pain first: it is the one people are asked about. */
export const CHECK_IN_QUESTIONS = ["pain", "mental", "energy", "physical"] as const;
export type CheckInQuestion = (typeof CHECK_IN_QUESTIONS)[number];

type Answered = Pick<CheckIn, "scoredAt" | "symptoms" | "freeText"> &
  Record<CheckInQuestion, number | null>;

export type JournalSummary = {
  /** On how many days there is a check-in. */
  checkInDays: number;
  /** On how many days there is a note. */
  noteDays: number;
  /** Only the questions that were answered. */
  questions: { question: CheckInQuestion; days: number; lowest: number; highest: number }[];
  /** The ones on most days first, and otherwise by their names. */
  symptoms: { name: string; days: number }[];
};

/**
 * `dayOf` gives the calendar day of a moment where the person is, as "2026-12-28". Two
 * check-ins on one day count as one day, and all their answers count.
 */
export function summarizeCheckIns(
  checkIns: Answered[],
  dayOf: (moment: string) => string,
): JournalSummary {
  const daysOf = (some: Answered[]) => new Set(some.map((one) => dayOf(one.scoredAt))).size;
  const questions = CHECK_IN_QUESTIONS.flatMap((question) => {
    // 0 is an answer. Null is none, and never counts as 0.
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const answered = checkIns.filter((one) => one[question] !== null);
    if (answered.length === 0) return [];
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const answers = answered.map((one) => one[question] ?? 0);
    const [lowest, highest] = [Math.min(...answers), Math.max(...answers)];
    return [{ question, days: daysOf(answered), lowest, highest }];
  });
  const names = [...new Set(checkIns.flatMap(({ symptoms }) => symptoms))];
  return {
    checkInDays: daysOf(checkIns),
    noteDays: daysOf(checkIns.filter(({ freeText }) => freeText?.trim())),
    questions,
    symptoms: names
      .map((name) => ({ name, days: daysOf(checkIns.filter((c) => c.symptoms.includes(name))) }))
      .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
// In UTC, where every day has 24 hours.
const midnight = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

/** How many calendar days there are from one to the other, with both. Less than 1 if they are swapped. */
export const countDays = (first: string, last: string): number =>
  Math.round((midnight(last) - midnight(first)) / DAY_MS) + 1;

/** The calendar day that is `count` days before this one. */
export const daysBefore = (day: string, count: number): string =>
  new Date(midnight(day) - count * DAY_MS).toISOString().slice(0, 10);
