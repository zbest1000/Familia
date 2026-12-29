// The dates of records, as the API has them and as a form has them. The website and the phone
// app both use these rules.

import { isPartialDateValue, type PartialDate } from "./common.js";

import type { VisitTimePrecision } from "./health.js";

/** What stands in the fields of a date. `month` is "1" to "12". */
export type DateParts = {
  year: string;
  month: string;
  day: string;
  /** The time as it is typed, also half of it. Only a visit has one. */
  hour: string;
  minute: string;
  /** "24" where the clock has 24 hours. Empty: not chosen yet. */
  clock: "" | "am" | "pm" | "24";
  /** They said that they don't know. Then the rest is empty. */
  unknown: boolean;
};

const NO_TIME = { hour: "", minute: "", clock: "" } as const;
export const NO_DATE: DateParts = { year: "", month: "", day: "", ...NO_TIME, unknown: false };

/** A date with a time has its offset, and is not only a moment: see `offsetFor`. */
export type VisitTime = { time: string; precision: VisitTimePrecision };

/** How much of a written date each precision says. */
const LENGTH = { year: 4, month: 7, day: 10, time: 10 } as const;

const two = (number: string | number) => String(number).padStart(2, "0");

/** "2019", "2019-03" or "2019-03-04", as far as it is known. */
export const knownOf = ({ time, precision }: VisitTime) =>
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

/** "23:30" as 11, 30 and PM. */
function partsOfClock(time: string): Pick<DateParts, "hour" | "minute" | "clock"> {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return {
    hour: String(hour % 12 || 12),
    minute: two(minute),
    clock: hour < 12 ? "am" : "pm",
  };
}

/** One or two digits as a number. NaN for anything else, also for nothing. */
const typedNumber = (text: string) => (/^\d{1,2}$/.test(text) ? Number(text) : NaN);

/** What was typed as a whole number up to `most`, or null. */
function numberIn(text: string, least: number, most: number): number | null {
  const number = typedNumber(text);
  return number >= least && number <= most ? number : null;
}

/** The hour on a clock with 24 hours. Null if it is not known, or can't be one. */
function hourOf24({ hour, clock }: DateParts): number | null {
  if (clock === "24") return numberIn(hour, 0, 23);
  const number = clock && numberIn(hour, 1, 12);
  return number ? (number % 12) + (clock === "pm" ? 12 : 0) : null;
}

/** "23:30", once all of it is filled in and right. */
export function timeOf(parts: DateParts): string | null {
  const [hour, minute] = [hourOf24(parts), numberIn(parts.minute, 0, 59)];
  return hour === null || minute === null ? null : `${two(hour)}:${two(minute)}`;
}

/**
 * The same time as another clock says it: they can move to another country while a form is open.
 * What only the other clock made clear is left empty, so that the form asks for it.
 */
export function partsOnClock(parts: DateParts, hasHalves: boolean): DateParts {
  const { hour, minute, clock } = parts;
  if (!hour && !minute) return hasHalves && clock !== "24" ? parts : { ...parts, clock: "" };
  if (hasHalves === (clock !== "24")) return parts;
  const known = hourOf24(parts);
  if (hasHalves) {
    if (known === null) return { ...parts, clock: "" };
    return { ...parts, ...partsOfClock(`${two(known)}:00`), minute };
  }
  // 10 without AM or PM can be two times.
  return { ...parts, hour: known === null ? "" : two(known), clock: "24" };
}

/** What can't be right in the fields of a time that has something in it. */
function problemOfTime(parts: DateParts): { part: DatePart; message: DateProblem } | null {
  // First what is there and can't be right: whoever wrote 25 has not only forgotten the rest.
  const { hour, minute, clock } = parts;
  const isHalf = clock !== "" && clock !== "24";
  if (hour && numberIn(hour, isHalf ? 1 : 0, isHalf ? 12 : 23) === null)
    return { part: "hour", message: "date.timeWrong" };
  if (minute && numberIn(minute, 0, 59) === null)
    return { part: "minute", message: "date.timeWrong" };
  const missing = (["hour", "minute", "clock"] as const).find(
    (part) => Reflect.get(parts, part) === "",
  );
  if (missing) return { part: missing, message: "date.notWhole" };
  if (timeOf(parts)) return null;
  return { part: hourOf24(parts) === null ? "hour" : "minute", message: "date.timeWrong" };
}

/**
 * The same text for two dates that say the same: 11:30 PM is 23:30. "I don't know" is the same
 * as no date to the API.
 */
export function saidIn(parts: DateParts): string {
  const { year, month, day, hour, minute, clock } = parts;
  return JSON.stringify([year, month, day, timeOf(parts) ?? [hour, minute, clock]]);
}

export const partsOfTime = (visit: VisitTime | null): DateParts =>
  visit
    ? {
        ...partsOf(knownOf(visit)),
        // As the clock showed it there.
        ...(visit.precision === "time" && partsOfClock(visit.time.slice(11, 16))),
      }
    : NO_DATE;

/** The names of the sentences in @familia/copy. */
export type DateProblem = `date.${
  | "notWhole"
  | "timeWrong"
  | "yearNeeded"
  | "yearWrong"
  | "yearCantBe"
  | "monthNeeded"
  | "monthWrong"
  | "dayNeeded"
  | "noSuchDay"}`;

export type DatePart = "year" | "month" | "day" | "hour" | "minute" | "clock";

/** What can't be right in the fields of one date, and in which of them. */
export function problemOfParts(parts: DateParts): { part: DatePart; message: DateProblem } | null {
  const { year, month, day, hour, minute, clock } = parts;
  const time = hour || minute || clock;
  if (!year && (month || day || time)) return { part: "year", message: "date.yearNeeded" };
  if (year && !/^\d{4}$/.test(year)) return { part: "year", message: "date.yearWrong" };
  if (year && !/^(19|20|21)/.test(year)) return { part: "year", message: "date.yearCantBe" };
  // The website has a list of the months. On a phone the number is typed.
  if (month && numberIn(month, 1, 12) === null)
    return { part: "month", message: "date.monthWrong" };
  if (!month && (day || time)) return { part: "month", message: "date.monthNeeded" };
  if (!day && time) return { part: "day", message: "date.dayNeeded" };
  const known = writtenParts(parts);
  if (day && !isPartialDateValue(known, "day")) return { part: "day", message: "date.noSuchDay" };
  return time ? problemOfTime(parts) : null;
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
export function offsetOf(time: string): number {
  const [, sign, hours, minutes] = /([+-])(\d\d):?(\d\d)$/.exec(time) ?? [];
  if (!sign) return 0;
  return (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
}

/** The offset where this browser is, when the clock there shows this time. */
export const offsetHere = (written: string) => -new Date(written).getTimezoneOffset();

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
  const { year, month, day } = parts;
  const time = timeOf(parts);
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

/** Only what is known: "2019", "March 2019" or "4 March 2019", for `knownOf` or `writtenParts`. */
export function knownInWords(locale: string, known: string): string {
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
