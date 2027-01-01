// What is known about a record, in words, for the timeline, the lab results and the measurements.
// What nobody said is left out. As lib/records on the website.

import { t } from "@familia/copy";
import {
  knownInWords,
  knownOf,
  trendOf,
  type LabResult,
  type Measurement,
  type VisitTime,
} from "@familia/domain";
import { marksOf, marksOfMeasurement, testValue } from "@familia/records";

import { inOneLine, keepTime } from "../one-line";

export { marksOf, testValue };

/** What to know before relying on a measurement, and that nobody typed it. */
export const measurementMarks = (from: Pick<Measurement, "source" | "changedByUser">): string[] => [
  ...(from.source === "wearable" ? [t("en", "phone.num.fromApp")] : []),
  ...marksOfMeasurement(from),
];

/** The marks of a record, which are written small, on a line of their own. */
export function marksInLine(marks: readonly string[]): string {
  const line = inOneLine(marks);
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** For a list, where what is so for nearly every one would only stand in the way. */
export const marksInList = (...of: Parameters<typeof marksOf>): string[] =>
  marksOf(...of).filter((mark) => mark !== t("en", "record.reportedByYou"));

/**
 * A result for a row of a list, exactly as the report has it. `value` is what is seen: the result,
 * and below it the lab's own mark. The mark never stands beside the unit, where "L" for low would
 * look like liters. `said` is the same for a screen reader, with the name of the mark.
 */
export function resultInRow(one: LabResult): {
  value: string | undefined;
  said: string[];
  notes: string[];
} {
  const result = testValue(one);
  const mark = one.flag?.trim();
  const named = mark && `${t("en", "field.testFlag")}: ${mark}`;
  const marks = marksInList("results", one);
  return {
    // Without a result, nothing near the mark would say what it is.
    value: (result ? [result, mark] : [named]).filter(Boolean).join("\n") || undefined,
    said: [result, named].filter((says): says is string => Boolean(says)),
    notes: marks.length > 0 ? [marksInLine(marks)] : [],
  };
}

/**
 * The results of one test in the same unit together, by the rule of the chart: those that are the
 * points of the same chart. All others are alone, and so is each sensitive one. `all` has the newest
 * first, and so has each group.
 */
export function groupsOf<T extends LabResult>(all: readonly T[]): T[][] {
  const open = all.filter(({ sensitivity }) => sensitivity === "standard");
  const groups = new Map<string, T[]>();
  for (const one of all) {
    const ids = open.includes(one) ? (trendOf(one, open)?.points ?? []).map(({ id }) => id) : [];
    // Two that see each other's points differently, as with a code and without one, stay apart.
    const key = ids.includes(one.id) ? ids.join(" ") : one.id;
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return [...groups].map(([key, group]) => {
    // A chart has the newest last.
    const order = key.split(" ").reverse();
    return group.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  });
}

/** A visit with its time, as the clock showed it there. */
export function visitInWords(locale: string, visit: VisitTime): string {
  const date = knownInWords(locale, knownOf(visit));
  if (visit.precision !== "time") return date;
  const clock = new Date(`2000-01-01T${visit.time.slice(11, 16)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  return t("en", "date.at", { date, time: keepTime(format.format(clock)) });
}
