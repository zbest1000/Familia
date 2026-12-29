// The dates of records in words. How the API and a form have them is in @familia/domain.

import { t } from "@familia/copy";
import {
  knownInWords,
  knownOf,
  offsetHere,
  offsetOf,
  type PartialDate,
  type VisitTime,
} from "@familia/domain";

export {
  type DatePart,
  type DateParts,
  isBefore,
  isVisitOver,
  knownOf,
  NO_DATE,
  partsOfDate,
  partsOfTime,
  partsOnClock,
  problemOfParts,
  saidIn,
  timeOf,
  todayHere,
  toPartialDate,
  toVisitTime,
  type VisitTime,
  writtenParts,
} from "@familia/domain";

/** Only what is known: "2019", "March 2019" or "4 March 2019". */
export const dateInWords = (locale: string, date: NonNullable<PartialDate>) =>
  knownInWords(locale, date.value);

/** The same for a visit, with the time as the clock showed it there. */
export function visitInWords(locale: string, visit: VisitTime): string {
  const date = knownInWords(locale, knownOf(visit));
  if (visit.precision !== "time") return date;
  const clock = new Date(`2000-01-01T${visit.time.slice(11, 16)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  // Some browsers put a narrow space before AM and PM, which some fonts lack.
  const time = format.format(clock).replace(/\s/g, " ");
  const said = t("en", "date.at", { date, time });
  const offset = offsetOf(visit.time);
  const isHere = offset === offsetHere(visit.time.slice(0, 16));
  return isHere ? said : t("en", "date.localThere", { date: said });
}
