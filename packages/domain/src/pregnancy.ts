import { z } from "./zod.js";

// A pregnancy that a person tracks: its dates, the daily check-ins, and the list of what is
// commonly offered. All days are calendar days, "2026-12-28", without a time or a time zone.

/** What the due date is worked out from. */
export const PregnancyBasis = z.enum(["due_date", "last_period"]);
export type PregnancyBasis = z.infer<typeof PregnancyBasis>;

/** Why the tracking ended. Null if the person did not say. */
export const PregnancyEndReason = z.enum(["birth", "loss", "stopped"]);
export type PregnancyEndReason = z.infer<typeof PregnancyEndReason>;

export const PregnancyFeeling = z.enum(["very_good", "good", "okay", "not_good", "bad"]);
export type PregnancyFeeling = z.infer<typeof PregnancyFeeling>;

export const PregnancyPain = z.enum(["head", "chest", "belly", "back", "pelvis", "legs", "other"]);
export type PregnancyPain = z.infer<typeof PregnancyPain>;

export const PregnancyMovement = z.enum(["usual", "more", "less", "none", "not_yet", "unsure"]);
export type PregnancyMovement = z.infer<typeof PregnancyMovement>;

export type Pregnancy = {
  id: string;
  basis: PregnancyBasis;
  /** The due date or the first day of the last period, as the person gave it. */
  basisDate: string;
  /** Always an estimate. */
  dueDate: string;
  showOnHome: boolean;
  endedAt: string | null;
  endReason: PregnancyEndReason | null;
  updatedAt: string;
};

export type PregnancyCheckIn = {
  id: string;
  day: string;
  feeling: PregnancyFeeling | null;
  pains: PregnancyPain[];
  /** 0 to 10 */
  pain: number | null;
  movement: PregnancyMovement | null;
  note: string | null;
  /** The person wants to tell their doctor about it. Nothing is sent. */
  tellDoctor: boolean;
  updatedAt: string;
};

export type PregnancyCheckInInput = Omit<PregnancyCheckIn, "id" | "updatedAt"> & {
  /** The `updatedAt` of the check-in of that day that the form began with, or null for none. */
  ifUpdatedAt: string | null;
};

const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;

/** From the first day of the last period to the due date: 40 weeks (ACOG). */
export const PREGNANCY_DAYS = 280;
/** After this many weeks nothing is counted any more. The tracking was then left running. */
export const LAST_WEEK_COUNTED = 44;
/** The check-in asks about the baby's movement from this week on. Not yet reviewed by a doctor. */
export const MOVEMENT_FROM_WEEK = 20;

/** The day where the person is. */
export function calendarDay(moment: Date): string {
  const twoDigits = (n: number) => String(n).padStart(2, "0");
  const year = String(moment.getFullYear()).padStart(4, "0");
  return `${year}-${twoDigits(moment.getMonth() + 1)}-${twoDigits(moment.getDate())}`;
}

/** Whether there is such a day. "2027-02-29" is none. */
export function isCalendarDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** In UTC, where every day has 24 hours. */
const timeOf = (day: string): number => {
  if (!isCalendarDay(day)) throw new RangeError("not a calendar day");
  return Date.parse(`${day}T00:00:00.000Z`);
};

export const addDays = (day: string, days: number): string =>
  new Date(timeOf(day) + days * MS_PER_DAY).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string): number =>
  (timeOf(to) - timeOf(from)) / MS_PER_DAY;

export const dueDateFrom = (basis: PregnancyBasis, date: string): string =>
  basis === "last_period" ? addDays(date, PREGNANCY_DAYS) : addDays(date, 0);

/** The day from which the weeks are counted: the first day of the last period. */
export const countedFrom = (dueDate: string): string => addDays(dueDate, -PREGNANCY_DAYS);

export type Trimester = 1 | 2 | 3;

/** Up to 13 weeks and 6 days, 14 to 27 weeks and 6 days, and from 28 weeks (ACOG). */
export function trimesterOf(week: number): Trimester {
  if (week < 14) return 1;
  return week < 28 ? 2 : 3;
}

export type PregnancyProgress = {
  /** Whole weeks, and the days on top of them. */
  weeks: number;
  days: number;
  trimester: Trimester;
  /** Until the due date. Less than 0 after it. */
  daysLeft: number;
};

/** How far it is on a day. Null before the first day, and long after the due date. */
export function progressOn(dueDate: string, day: string): PregnancyProgress | null {
  const passed = daysBetween(countedFrom(dueDate), day);
  const weeks = Math.floor(passed / DAYS_PER_WEEK);
  if (passed < 0 || weeks > LAST_WEEK_COUNTED) return null;
  return {
    weeks,
    days: passed % DAYS_PER_WEEK,
    trimester: trimesterOf(weeks),
    daysLeft: PREGNANCY_DAYS - passed,
  };
}

export type PregnancyDateProblem = "not_a_day" | "period_in_future" | "too_far" | "too_long_ago";

/**
 * Why a date can't be the start of a tracking, or null. `slack` is in days: the server does not
 * know which day it is where the person is.
 */
export function pregnancyDateProblem(
  basis: PregnancyBasis,
  date: string,
  today: string,
  slack = 0,
): PregnancyDateProblem | null {
  if (!isCalendarDay(date)) return "not_a_day";
  // Without another date in between: next to the year 0 or 9999 there may be none.
  const passed =
    basis === "last_period" ? daysBetween(date, today) : PREGNANCY_DAYS - daysBetween(today, date);
  if (passed < -slack) return basis === "last_period" ? "period_in_future" : "too_far";
  return passed - slack >= (LAST_WEEK_COUNTED + 1) * DAYS_PER_WEEK ? "too_long_ago" : null;
}

/**
 * The first day that a check-in can be for. Long before the first day of the pregnancy, because
 * the due date can be corrected later, and what was saved before stays.
 */
export const firstCheckInDay = (dueDate: string): string =>
  addDays(countedFrom(dueDate), -PREGNANCY_DAYS);

/** Whether the check-in of a day asks about the baby's movement. */
export function asksAboutMovement(dueDate: string, day: string): boolean {
  const progress = progressOn(dueDate, day);
  return progress !== null && progress.weeks >= MOVEMENT_FROM_WEEK;
}

// ─── What is commonly offered ─────────────────────────────────────────────
// Not yet reviewed by a doctor, so it is only for the test version. The texts are in
// packages/copy/src/features/pregnancy.ts, with the name of each source.

export type CommonlyOffered = {
  id: string;
  source: "acog" | "cdc";
  /** Whole weeks, both included: up to the last day of `toWeek`. */
  fromWeek: number;
  toWeek: number;
  /** Where it is listed. Null for what can be at any time. */
  trimester: Trimester | null;
};

export const COMMONLY_OFFERED = [
  { id: "visits", source: "acog", trimester: null, fromWeek: 0, toWeek: 40 },
  { id: "flu", source: "cdc", trimester: null, fromWeek: 0, toWeek: 40 },
  { id: "firstVisit", source: "acog", trimester: 1, fromWeek: 0, toWeek: 13 },
  { id: "bloodTests", source: "acog", trimester: 1, fromWeek: 0, toWeek: 13 },
  { id: "urineTests", source: "acog", trimester: 1, fromWeek: 0, toWeek: 13 },
  { id: "geneticScreening", source: "acog", trimester: 1, fromWeek: 10, toWeek: 13 },
  { id: "detailedUltrasound", source: "acog", trimester: 2, fromWeek: 18, toWeek: 22 },
  { id: "glucose", source: "acog", trimester: 2, fromWeek: 24, toWeek: 28 },
  { id: "whoopingCough", source: "cdc", trimester: 3, fromWeek: 27, toWeek: 36 },
  { id: "rsv", source: "cdc", trimester: 3, fromWeek: 32, toWeek: 36 },
  { id: "groupB", source: "acog", trimester: 3, fromWeek: 36, toWeek: 38 },
] as const satisfies readonly CommonlyOffered[];
export type CommonlyOfferedId = (typeof COMMONLY_OFFERED)[number]["id"];

export const isAround = (
  { fromWeek, toWeek }: Pick<CommonlyOffered, "fromWeek" | "toWeek">,
  week: number,
): boolean => week >= fromWeek && week <= toWeek;

/** The CDC's urgent maternal warning signs, in its order. `after`: only once it is over. */
export const PREGNANCY_WARNING_SIGNS = [
  { id: "headache", when: "always" },
  { id: "dizzy", when: "always" },
  { id: "harm", when: "always" },
  { id: "vision", when: "always" },
  { id: "fever", when: "always" },
  { id: "swelling", when: "always" },
  { id: "breathing", when: "always" },
  { id: "chest", when: "always" },
  { id: "vomiting", when: "always" },
  { id: "belly", when: "always" },
  { id: "movement", when: "during" },
  { id: "bleeding", when: "during" },
  { id: "bleedingAfter", when: "after" },
  { id: "leg", when: "always" },
  { id: "tired", when: "always" },
] as const;
export type PregnancyWarningSignId = (typeof PREGNANCY_WARNING_SIGNS)[number]["id"];
