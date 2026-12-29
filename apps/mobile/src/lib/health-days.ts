// Which days to read from a health app, and how its numbers become ours. Nothing here needs a
// phone. A day is one where the person is now, also when the clocks change on it.

import type { DayValue, Last, NewNumbers } from "./health-source";

export type DaySpan = { day: string; start: Date; end: Date };

/** How many days come in when a kind is turned on. Health Connect gives no older ones. */
export const FIRST_DAYS = 30;
/** A watch may send its numbers days later, so the days just before are read again. */
const AGAIN = 3;
/** For someone who did not open the app for long. */
const MOST_DAYS = 90;
/** A night belongs to the day after it, and a nap to its own day. */
const EVENING = 18;

const two = (n: number) => String(n).padStart(2, "0");

/** "2026-05-14", where the person is. */
export const dayOf = (time: Date): string =>
  `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;

const daysBefore = (time: Date, days: number, hour = 0) =>
  new Date(time.getFullYear(), time.getMonth(), time.getDate() - days, hour);

function countDays(last: Last | null, now: Date): number {
  if (!last) return FIRST_DAYS;
  const since = daysBefore(new Date(last.at), 0);
  const days = Math.round((daysBefore(now, 0).getTime() - since.getTime()) / 86_400_000);
  return Math.min(Math.max(days, 0) + 1 + AGAIN, MOST_DAYS);
}

/** The oldest first, and today only until now. For sleep they go from evening to evening. */
export function daysToRead(last: Last | null, now: Date, isSleep = false): DaySpan[] {
  const hour = isSleep ? EVENING : 0;
  return Array.from({ length: countDays(last, now) }, (_, at) => at)
    .reverse()
    .map((ago) => {
      const end = daysBefore(now, isSleep ? ago : ago - 1, hour);
      return {
        day: dayOf(daysBefore(now, ago)),
        start: daysBefore(now, isSleep ? ago + 1 : ago, hour),
        end: end < now ? end : now,
      };
    })
    .filter(({ start, end }) => start < end);
}

/** For what has a time of its own. It may come to the health app long after it was measured. */
export const measuredSince = (last: Last | null, now: Date): Date =>
  daysBefore(last ? new Date(last.at) : now, FIRST_DAYS);

const rounded = (value: number, decimals: number) => Number(value.toFixed(decimals));

/** A day without any is left out: nobody knows that they took no step. */
export const stepsOf = (day: string, count: number | undefined): DayValue[] =>
  count && count > 0 ? [{ day, metric: "steps", value: Math.round(count) }] : [];

export const sleepOf = (day: string, minutes: number): DayValue[] =>
  minutes >= 1 ? [{ day, metric: "sleep_minutes", value: Math.round(minutes) }] : [];

export function lowAndHigh(
  kind: "heart_rate" | "spo2",
  day: string,
  low: number | undefined,
  high: number | undefined,
): DayValue[] {
  if (!low || !high) return [];
  const decimals = kind === "spo2" ? 1 : 0;
  return [
    { day, metric: `${kind}_low`, value: rounded(low, decimals) },
    { day, metric: `${kind}_high`, value: rounded(high, decimals) },
  ];
}

type Interval = { start: Date; end: Date };

/** How long someone slept within `span`. A phone and a watch may both have seen the same hour. */
export function minutesWithin(span: Interval, asleep: Interval[]): number {
  let until = span.start.getTime();
  let total = 0;
  for (const { start, end } of [...asleep].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const from = Math.max(start.getTime(), until);
    const to = Math.min(end.getTime(), span.end.getTime());
    if (to <= from) continue;
    total += to - from;
    until = to;
  }
  return total / 60_000;
}

type Measured = NewNumbers["measurements"][number];

export const weightOf = (
  id: string,
  time: Date,
  unit: "kg" | "lb",
  weight: Record<"kg" | "lb", number>,
): Measured => ({
  id: id.toLowerCase(),
  measuredOn: dayOf(time),
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  reading: { kind: "weight", typed: { unit, value: rounded(weight[unit], 2) } },
});

/** Both in mmHg. */
export const pressureOf = (
  id: string,
  time: Date,
  systolic: number,
  diastolic: number,
): Measured => ({
  id: id.toLowerCase(),
  measuredOn: dayOf(time),
  reading: {
    kind: "blood_pressure",
    systolic: Math.round(systolic),
    diastolic: Math.round(diastolic),
  },
});
