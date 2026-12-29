// What is known about a record, in words, for the timeline and the lab results. What nobody said
// is left out. As lib/records on the website.

import { t } from "@familia/copy";
import { knownInWords, knownOf, type VisitTime } from "@familia/domain";

export { marksOf, marksOfMeasurement } from "@familia/records";

/** The result of a test with its unit, or null. */
export function testValue({ value, unit }: { value: string | null; unit: string | null }) {
  const words = value?.trim();
  return words ? `${words} ${unit?.trim() ?? ""}`.trim() : null;
}

/** A visit with its time, as the clock showed it there. */
export function visitInWords(locale: string, visit: VisitTime): string {
  const date = knownInWords(locale, knownOf(visit));
  if (visit.precision !== "time") return date;
  const clock = new Date(`2000-01-01T${visit.time.slice(11, 16)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  return t("en", "date.at", { date, time: format.format(clock).replace(/\s/g, " ") });
}
