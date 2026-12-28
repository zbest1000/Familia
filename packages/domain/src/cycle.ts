import { z } from "./zod.js";

// The period calendar: what a day can say, and the rules for the estimates. Nothing here
// knows the time or saves anything. Days are texts such as "2026-12-03", where the person is.

export const CycleBleeding = z.enum(["none", "spotting", "light", "medium", "heavy"]);
export type CycleBleeding = z.infer<typeof CycleBleeding>;

export const CycleBody = z.enum([
  "cramps",
  "headache",
  "tender_breasts",
  "bloated",
  "tired",
  "back_pain",
]);
export type CycleBody = z.infer<typeof CycleBody>;

export const CycleMood = z.enum(["calm", "happy", "sensitive", "sad", "irritable"]);
export type CycleMood = z.infer<typeof CycleMood>;

/** What a person says about one day. Null and an empty list are "not answered". */
export const CycleAnswers = z.strictObject({
  bleeding: CycleBleeding.nullable(),
  body: z.array(CycleBody).max(CycleBody.options.length),
  mood: z.array(CycleMood).max(CycleMood.options.length),
  /** From 0, no pain, to 10, the worst pain imaginable. */
  pain: z.int().min(0).max(10).nullable(),
});
export type CycleAnswers = z.infer<typeof CycleAnswers>;

/** A saved day, as the API returns it. */
export type CycleDay = CycleAnswers & { id: string; date: string; updatedAt: string };

export type CycleSettings = {
  on: boolean;
  /** Off until the person turns it on. */
  showOnHome: boolean;
};

export type CycleCalendar = CycleSettings & {
  /** Oldest first. None while it is off. */
  days: CycleDay[];
  /** Also while it is off: turning it off deletes nothing. */
  hasDays: boolean;
};

/** Nothing at all was answered, so there is nothing to save. */
export const isEmptyCycleDay = ({ bleeding, body, mood, pain }: CycleAnswers): boolean =>
  bleeding === null && body.length === 0 && mood.length === 0 && pain === null;

/** The same answers in one order and each once, so that equal days are equal. */
export const inCycleOrder = ({ bleeding, body, mood, pain }: CycleAnswers): CycleAnswers => ({
  bleeding,
  body: CycleBody.options.filter((sign) => body.includes(sign)),
  mood: CycleMood.options.filter((one) => mood.includes(one)),
  pain,
});

const MS_PER_DAY = 86_400_000;
const numberOf = (day: string): number => Date.parse(`${day}T00:00:00.000Z`) / MS_PER_DAY;

/** The day that is `days` later, or earlier for a number below 0. */
export const shiftCycleDay = (day: string, days: number): string =>
  new Date((numberOf(day) + days) * MS_PER_DAY).toISOString().slice(0, 10);

const daysFrom = (from: string, to: string): number => numberOf(to) - numberOf(from);

/**
 * Bleeding belongs to the same period until there were this many days without any. So a day that
 * someone forgot to enter does not make two periods of one.
 */
export const DAYS_BETWEEN_PERIODS = 7;
/** A longer one is listed, but not used: a period was probably not entered. */
export const LONGEST_CYCLE_USED = 90;
/**
 * A shorter one is listed, but not used: it is probably one long period, of which the days in
 * between were not entered, or bleeding between two periods. Not yet reviewed by a doctor.
 */
export const SHORTEST_CYCLE_USED = 15;
/** Without that many full cycles there are no estimates, and nothing is "usual". */
export const CYCLES_NEEDED = 2;
/** Only the newest ones say what is usual now. */
const CYCLES_USED = 6;

/** Spotting is not a period. */
export const isPeriodDay = ({ bleeding }: Pick<CycleAnswers, "bleeding">): boolean =>
  bleeding === "light" || bleeding === "medium" || bleeding === "heavy";

type DayOfBleeding = Pick<CycleDay, "date" | "bleeding">;

/** From the first to the last day with bleeding, oldest first. */
export type Period = { start: string; end: string; days: number };

export function periodsOf(days: readonly DayOfBleeding[]): Period[] {
  const periods: Period[] = [];
  const dates = days.filter(isPeriodDay).map(({ date }) => date);
  for (const date of dates.sort()) {
    const last = periods.at(-1);
    if (last && daysFrom(last.end, date) <= DAYS_BETWEEN_PERIODS) {
      last.end = date;
      last.days = daysFrom(last.start, date) + 1;
    } else {
      periods.push({ start: date, end: date, days: 1 });
    }
  }
  return periods;
}

/** From the first day of a period to the day before the next one. */
export type Cycle = {
  start: string;
  end: string;
  days: number;
  periodDays: number;
  /**
   * Why it says nothing about what is usual, or null if it is used. After one that is too short,
   * nobody knows whether this one began with a new period.
   */
  leftOut: "long" | "short" | "after_short" | null;
};

/** Only full ones: the one that goes on now has no end. */
export function cyclesOf(periods: readonly Period[]): Cycle[] {
  const cycles: Cycle[] = [];
  for (const [i, next] of periods.slice(1).entries()) {
    const period = periods.at(i);
    if (!period) continue;
    const days = daysFrom(period.start, next.start);
    cycles.push({
      start: period.start,
      end: shiftCycleDay(next.start, -1),
      days,
      periodDays: period.days,
      leftOut: whyLeftOut(days, cycles.at(-1)),
    });
  }
  return cycles;
}

function whyLeftOut(days: number, before: Cycle | undefined): Cycle["leftOut"] {
  if (days > LONGEST_CYCLE_USED) return "long";
  if (days < SHORTEST_CYCLE_USED) return "short";
  return before?.leftOut === "short" ? "after_short" : null;
}

/** The one in the middle, which one odd number hardly moves. Half a day is rounded up. */
function median(numbers: number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b);
  const [low = 0, high = 0] = [
    sorted[Math.floor((sorted.length - 1) / 2)],
    sorted[Math.ceil((sorted.length - 1) / 2)],
  ];
  return Math.round((low + high) / 2);
}

type Days = { start: string; end: string };

/**
 * The days on which someone may be able to get pregnant, by the "calendar rhythm method": 18
 * days before the end of their shortest cycle to 11 days before the end of their longest one,
 * counted from the start of the period. Source: World Health Organization and Johns Hopkins,
 * "Family Planning: A Global Handbook for Providers". Not yet reviewed by a doctor, so it is
 * shown only in the test version.
 */
export const FERTILE_DAYS_RULE = { beforeShortest: 18, beforeLongest: 11 } as const;

function fertileDays(start: string, shortest: number, longest: number): Days {
  const first = Math.max(1, shortest - FERTILE_DAYS_RULE.beforeShortest);
  const last = longest - FERTILE_DAYS_RULE.beforeLongest;
  // The start of the period is day 1. `last` is never before `first`, because a cycle that is
  // used has at least SHORTEST_CYCLE_USED days.
  return { start: shiftCycleDay(start, first - 1), end: shiftCycleDay(start, last - 1) };
}

export type CycleEstimate = {
  /** When the next period may start, and end. */
  period: Days;
  /** Null where it may not be shown. */
  fertile: Days | null;
  /** The day has passed on which the next period was estimated to end, and none was entered. */
  isOver: boolean;
};

export type CycleSummary = {
  /** The start of the newest period. */
  lastStart: string | null;
  /** All full cycles, oldest first. */
  cycles: Cycle[];
  /** Null until there are enough full cycles, as everything below. */
  usual: { cycleDays: number; shortest: number; longest: number; periodDays: number } | null;
  estimate: CycleEstimate | null;
};

/**
 * All that is worked out from the days that the person entered, and from nothing else. It never
 * compares them with other people, and never says whether a number is good.
 */
export function summarizeCycles(days: readonly DayOfBleeding[], today: string): CycleSummary {
  const periods = periodsOf(days);
  const cycles = cyclesOf(periods);
  const last = periods.at(-1);
  const used = cycles.filter(({ leftOut }) => leftOut === null).slice(-CYCLES_USED);
  if (!last || used.length < CYCLES_NEEDED) {
    return { lastStart: last?.start ?? null, cycles, usual: null, estimate: null };
  }

  const lengths = used.map((cycle) => cycle.days);
  const usual = {
    cycleDays: median(lengths),
    shortest: Math.min(...lengths),
    longest: Math.max(...lengths),
    // Not the newest period, which may still go on.
    periodDays: median(used.map(({ periodDays }) => periodDays)),
  };
  const start = shiftCycleDay(last.start, usual.cycleDays);
  const period = { start, end: shiftCycleDay(start, usual.periodDays - 1) };
  const fertile = fertileDays(last.start, usual.shortest, usual.longest);
  return {
    lastStart: last.start,
    cycles,
    usual,
    estimate: { period, fertile, isOver: period.end < today },
  };
}

/** Whether a day is one of these, with the first and the last. */
export const isWithinDays = (day: string, days: Days | null): boolean =>
  days !== null && days.start <= day && day <= days.end;

/**
 * The days of a month such as "2026-12" in weeks of seven, with null before the first and after
 * the last. `weekStart` is 0 for Sunday, 1 for Monday, up to 6.
 */
export function weeksOfMonth(month: string, weekStart: number): (string | null)[][] {
  const first = `${month}-01`;
  const before = (new Date(`${first}T00:00:00.000Z`).getUTCDay() - weekStart + 7) % 7;
  const count = daysFrom(first, `${shiftMonth(month, 1)}-01`);
  const cells = Array.from({ length: Math.ceil((before + count) / 7) * 7 }, (_, i) =>
    i < before || i >= before + count ? null : shiftCycleDay(first, i - before),
  );
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/** The month that is `months` later, or earlier for a number below 0. */
export function shiftMonth(month: string, months: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + months, 1)).toISOString().slice(0, 7);
}
