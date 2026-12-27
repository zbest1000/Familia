// The dates of records: as the API has them, as a form has them, and in words.

import { type CopyKey, t } from "@familia/copy";
import { isPartialDateValue, type PartialDate, type VisitTimePrecision } from "@familia/domain";

/** What stands in the fields of a date. `month` is "1" to "12". */
export type DateParts = {
  year: string;
  month: string;
  day: string;
  /** "23:30". Only a visit has one. */
  time: string;
  /** They said that they don't know. Then the rest is empty. */
  unknown: boolean;
};

export const NO_DATE: DateParts = { year: "", month: "", day: "", time: "", unknown: false };

/** A date with a time has its offset, and is not only a moment: see `offsetFor`. */
export type VisitTime = { time: string; precision: VisitTimePrecision };

/** How much of a written date each precision says. */
const LENGTH = { year: 4, month: 7, day: 10, time: 10 } as const;

const two = (number: string | number) => String(number).padStart(2, "0");

/** "2019", "2019-03" or "2019-03-04", as far as it is known. */
const knownOf = ({ time, precision }: VisitTime) =>
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  time.slice(0, LENGTH[precision]);

function partsOf(known: string): DateParts {
  const [year = "", month = "", day = ""] = known.split("-");
  // Without the zero in front, as the fields have them.
  const plain = (text: string) => (text ? String(Number(text)) : "");
  return { ...NO_DATE, year, month: plain(month), day: plain(day) };
}

export const partsOfDate = (date: PartialDate | undefined): DateParts =>
  date ? partsOf(date.value) : NO_DATE;

export const partsOfTime = (visit: VisitTime | null): DateParts =>
  visit
    ? {
        ...partsOf(knownOf(visit)),
        // As the clock showed it there.
        time: visit.precision === "time" ? visit.time.slice(11, 16) : "",
      }
    : NO_DATE;

export type DatePart = "year" | "month" | "day" | "time";

/** What can't be right in the fields of one date, and in which of them. */
export function problemOfParts(parts: DateParts): { part: DatePart; message: CopyKey } | null {
  const { year, month, day, time } = parts;
  if (!year && (month || day || time)) return { part: "year", message: "date.yearNeeded" };
  if (year && !/^(19|20|21)\d\d$/.test(year)) return { part: "year", message: "date.yearWrong" };
  if (!month && (day || time)) return { part: "month", message: "date.monthNeeded" };
  if (!day && time) return { part: "day", message: "date.dayNeeded" };
  const known = writtenParts(parts);
  if (day && !isPartialDateValue(known, "day")) return { part: "day", message: "date.noSuchDay" };
  return null;
}

/** "2019-03", as far as it is filled in. */
export const writtenParts = ({ year, month, day }: DateParts): string =>
  [year, month && two(month), day && two(day)].filter(Boolean).join("-");

export function toPartialDate(parts: DateParts): PartialDate {
  const { year, month, day } = parts;
  if (!year) return null;
  return { value: writtenParts(parts), precision: day ? "day" : month ? "month" : "year" };
}

/** "-05:00", for minutes ahead of UTC. */
const offsetText = (minutes: number) => {
  const ahead = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${two(Math.floor(ahead / 60))}:${two(ahead % 60)}`;
};

/** How far a written time is ahead of UTC, in minutes. */
function offsetOf(time: string): number {
  const [, sign, hours, minutes] = /([+-])(\d\d):?(\d\d)$/.exec(time) ?? [];
  if (!sign) return 0;
  return (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
}

/** The offset where this browser is, when the clock there shows this time. */
const offsetHere = (written: string) => -new Date(written).getTimezoneOffset();

/**
 * The offset of a time that was filled in. A corrected one was given somewhere, maybe not
 * here, and stays there. A new one is where the person is.
 */
function offsetFor(written: string, before: VisitTime | null): number {
  if (before?.precision !== "time") return offsetHere(written);
  const there = offsetOf(before.time);
  // Here, then: so it follows the clock change if the new day is on the other side of it.
  return there === offsetHere(before.time.slice(0, 16)) ? offsetHere(written) : there;
}

/** As the API takes it. `before` is what was saved, if anything was. */
export function toVisitTime(parts: DateParts, before: VisitTime | null): VisitTime | null {
  const { year, month, day, time } = parts;
  if (!year) return null;
  if (!time) {
    const known = `${writtenParts(parts)}-01-01`.slice(0, 10);
    const precision = day ? "day" : month ? "month" : "year";
    return { time: `${known}T00:00:00.000Z`, precision };
  }
  const written = `${writtenParts(parts)}T${time}`;
  const offset = offsetText(offsetFor(written, before));
  return { time: `${written}:00.000${offset}`, precision: "time" };
}

/** Compares only what is known of both: 2020 is not before June 2020. */
export function isBefore(a: string, b: string): boolean {
  const length = Math.min(a.length, b.length);
  return a.slice(0, length) < b.slice(0, length);
}

/** Today where the browser is, as YYYY-MM-DD. */
export function todayHere(): string {
  const now = new Date();
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const isVisitOver = (visit: VisitTime | null): boolean =>
  visit !== null && isBefore(knownOf(visit), todayHere());

function words(locale: string, known: string): string {
  const [year, month = 1, day = 1] = known.split("-").map(Number);
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    ...(known.length > 4 && { month: "long" }),
    ...(known.length > 7 && { day: "numeric" }),
    timeZone: "UTC",
  };
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year ?? 0, month - 1, day);
  return new Intl.DateTimeFormat(locale, options).format(date);
}

/** Only what is known: "2019", "March 2019" or "4 March 2019". */
export const dateInWords = (locale: string, date: NonNullable<PartialDate>) =>
  words(locale, date.value);

/** The same for a visit, with the time as the clock showed it there. */
export function visitInWords(locale: string, visit: VisitTime): string {
  const date = words(locale, knownOf(visit));
  if (visit.precision !== "time") return date;
  const clock = new Date(`2000-01-01T${visit.time.slice(11, 16)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  // Some browsers put a narrow space before AM and PM, which some fonts lack.
  const time = format.format(clock).replace(/\s/g, " ");
  const said = t("en", "date.at", { date, time });
  const offset = offsetOf(visit.time);
  if (offset === offsetHere(visit.time.slice(0, 16))) return said;
  const text = offsetText(offset).replace("-", "\u2212");
  return t("en", "date.withOffset", { date: said, offset: text });
}
