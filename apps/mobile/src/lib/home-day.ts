// The day on Home, from morning to night: at what times something is due, and how much of it is
// marked. Never what it is, because others can see that screen.

import {
  dayOfDose,
  isSensitive,
  knownOf,
  nextVisit,
  offsetHere,
  offsetOf,
  partOf,
  visitTimeOf,
} from "@familia/domain";

import { dayOf } from "./dates";

import type { Visit } from "./my-health";
import type { DayDose } from "@familia/domain";

/** The time on the clock, such as "08:00". Null for a visit of which only the day is known. */
type At = { at: string | null };
export type DayLine = At &
  ({ is: "doses"; count: number; state: "marked" | "toMark" | "later" } | { is: "visit" });

const isMarked = ({ state }: DayDose) => state === "taken" || state === "skipped";

/** Those that have a time. What was taken as needed is not one of them. */
export const dueDoses = (doses: DayDose[]): DayDose[] => doses.filter((dose) => !dose.asNeeded);
export const countMarked = (doses: DayDose[]): number => doses.filter(isMarked).length;

/** "14:05", as the clock of the phone shows it. */
export function clockOf(now: Date): string {
  const two = (number: number) => String(number).padStart(2, "0");
  return `${two(now.getHours())}:${two(now.getMinutes())}`;
}

/** The time of a visit, by the clock where it is. */
const clockOfVisit = ({ time, precision }: { time: string; precision: string }) =>
  precision === "time" ? time.slice(11, 16) : null;

/** Whether the clock where the visit is shows the same as the one of the phone. */
const isInThisZone = (time: string) => offsetOf(time) === offsetHere(time.slice(0, 16));

/** Coming, on this day, and not sensitive. One where the clock is another one is not in the line. */
function isToday(visit: Visit, today: string): boolean {
  const start = visitTimeOf(visit, "startTime");
  if (!start || isSensitive(visit) || partOf("visits", visit) !== "current") return false;
  if (knownOf(start) !== today) return false;
  return start.precision !== "time" || isInThisZone(start.time);
}

export const visitsToday = (visits: Visit[], now: Date): Visit[] =>
  visits.filter((visit) => isToday(visit, dayOf(now)));

/** The next one that is not in the line of today. */
export const visitAfterToday = (visits: Visit[], now: Date) =>
  nextVisit(visits.filter((visit) => !isToday(visit, dayOf(now))));

/** The times of today in their order. `clock` is what it shows now. */
export function linesOfDay(doses: DayDose[], visits: Visit[], clock: string): DayLine[] {
  const times = new Map<string, DayDose[]>();
  for (const dose of dueDoses(doses)) {
    const at = dose.at.slice(-5);
    times.set(at, [...(times.get(at) ?? []), dose]);
  }
  const lines: DayLine[] = [...times].map(([at, due]) => {
    const open = due.length - countMarked(due);
    if (open === 0) return { is: "doses", at, count: due.length, state: "marked" };
    return { is: "doses", at, count: open, state: at <= clock ? "toMark" : "later" };
  });
  for (const visit of visits) {
    const start = visitTimeOf(visit, "startTime");
    const at = start && clockOfVisit(start);
    lines.push({ is: "visit", at });
  }
  // One without a time is about all of the day, so it comes first.
  return lines.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
}

/** Those before now, and those that come. One without a time is not over: it is before all others. */
export function splitAtNow(lines: DayLine[], clock: string): [DayLine[], DayLine[]] {
  const first = lines.findIndex(({ at }) => at !== null && at > clock);
  return first < 0 ? [lines, []] : [lines.slice(0, first), lines.slice(first)];
}

/** What the clock shows, on the day of these doses: the phone may be in another day than the API. */
export function clockFor(now: Date, dayNow: string | undefined): string {
  return dayNow && dayOfDose(dayNow) !== dayOf(now) ? dayNow.slice(-5) : clockOf(now);
}
