// What is known about a record, in words, for the timeline, the lab results and the measurements.
// What nobody said is left out. As lib/records on the website.

import { t } from "@familia/copy";
import {
  knownInWords,
  knownOf,
  quantityOf,
  trendOf,
  type LabResult,
  type Measurement,
  type VisitTime,
} from "@familia/domain";
import { marksOf, marksOfMeasurement } from "@familia/records";

export { marksOf };

/** What to know before relying on a measurement, and that nobody typed it. */
export const measurementMarks = (from: Pick<Measurement, "source" | "changedByUser">): string[] => [
  ...(from.source === "wearable" ? [t("en", "phone.num.fromApp")] : []),
  ...marksOfMeasurement(from),
];

/** The result of a test with its unit, or null. */
export function testValue({ value, unit }: { value: string | null; unit: string | null }) {
  const words = value?.trim();
  return words ? `${words} ${unit?.trim() ?? ""}`.trim() : null;
}

/** A mark such as "H" or "LL". Alone on a line it would look like a part of the unit. */
const SHORT = 3;

/**
 * A result for a row of a list, exactly as the report has it. `value` is a number with its unit and
 * the lab's own mark after it: on the next line, unless it is short, so that both have room beside
 * the name. A result in words is no number, and stands in the `notes`.
 */
export function resultInRow(one: LabResult): {
  value: string | undefined;
  notes: string[];
  /** `value` for who hears it: a mark such as "H" alone says nothing. */
  said: string | undefined;
} {
  const words = testValue(one);
  const mark = one.flag?.trim() ?? "";
  const named = mark && `${t("en", "field.testFlag")}: ${mark}`;
  // What a list says of nearly every one would only stand in the way.
  const marks = marksOf("results", one).filter((says) => says !== t("en", "record.reportedByYou"));
  const others = marks.length > 0 ? [marks.join(" · ")] : [];
  if (!words || !quantityOf(one.value, one.source)) {
    const says = [words, named].filter(Boolean).join(" · ");
    return { value: undefined, said: undefined, notes: [...(says ? [says] : []), ...others] };
  }
  return {
    value: [words, mark].filter(Boolean).join(mark.length > SHORT ? "\n" : " · "),
    said: [words, named].filter(Boolean).join(", "),
    notes: others,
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
  return t("en", "date.at", { date, time: format.format(clock).replace(/\s/g, " ") });
}
