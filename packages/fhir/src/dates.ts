// FHIR writes a partly known date by leaving the rest out: "2019", "2019-06".
// Nothing here ever fills in a month, day or time that the user did not give.

import { isPartialDateValue } from "@familia/domain";

import { originalText, readOriginalText } from "./elements.js";

import type { PartialDate, VisitTimePrecision } from "@familia/domain";
import type { Period } from "fhir/r4";

// eslint-disable-next-line security/detect-unsafe-regex -- anchored, and no part can match in two ways
const INSTANT = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const PRECISION_BY_LENGTH = new Map<number, "year" | "month" | "day">([
  [4, "year"],
  [7, "month"],
  [10, "day"],
]);

const LENGTH_BY_PRECISION = new Map<VisitTimePrecision, number>(
  [...PRECISION_BY_LENGTH].map(([length, precision]) => [precision, length]),
);

function isInstant(value: string): boolean {
  return (
    INSTANT.test(value) &&
    isPartialDateValue(value.slice(0, 10), "day") &&
    !Number.isNaN(Date.parse(value))
  );
}

export function fromPartialDate(date: PartialDate): string | undefined {
  if (!date) return undefined;
  if (!isPartialDateValue(date.value, date.precision)) {
    throw new RangeError("date does not match its precision");
  }
  return date.value;
}

/** Reads a FHIR date or dateTime. A time of day is dropped; the date stays as written. */
export function toPartialDate(value: string | undefined): PartialDate {
  if (!value) return null;
  const date = isInstant(value) ? value.slice(0, 10) : value;
  const precision = PRECISION_BY_LENGTH.get(date.length);
  return precision && isPartialDateValue(date, precision) ? { value: date, precision } : null;
}

/** A stored timestamp as a FHIR dateTime, exactly as written. */
export function fromTimestamp(value: string): string {
  if (!isInstant(value)) throw new RangeError("not a full timestamp with a time zone");
  return value;
}

export function toTimestamp(value: string | undefined): string | null {
  return value && isInstant(value) ? value : null;
}

/** When an answer was given, exactly as written. From elsewhere it can be only a day. */
export function fromAnswerDate(value: string): string {
  if (toAnswerDate(value) !== value) throw new RangeError("neither a timestamp nor a day");
  return value;
}

/** Null for a month or year: a height or weight in US Core needs at least a day. */
export function toAnswerDate(value: string | undefined): string | null {
  if (toTimestamp(value)) return toTimestamp(value);
  return value && isPartialDateValue(value, "day") ? value : null;
}

/**
 * A visit time known only to the year, month or day is stored as midnight UTC
 * on the first day of it. Anything else is refused: reading it in another time
 * zone could move the visit to a different day or year.
 */
export function fromVisitTime(
  value: string | null,
  precision: VisitTimePrecision,
): string | undefined {
  if (!value) return undefined;
  if (precision === "time") return fromTimestamp(value);
  const date = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/.exec(value)?.[1] ?? "";
  const known = date.slice(0, LENGTH_BY_PRECISION.get(precision));
  if (!isPartialDateValue(known, precision) || firstDayOf(known) !== date) {
    throw new RangeError("visit time does not match its precision");
  }
  return known;
}

function firstDayOf(partialDate: string): string {
  return `${partialDate}-01-01`.slice(0, 10);
}

export function toVisitTime(value: string | undefined): {
  value: string | null;
  precision: VisitTimePrecision;
} {
  const timestamp = toTimestamp(value);
  if (timestamp) return { value: timestamp, precision: "time" };
  const date = toPartialDate(value);
  if (!date) return { value: null, precision: "time" };
  return { value: `${firstDayOf(date.value)}T00:00:00.000Z`, precision: date.precision };
}

// FHIR rejects a period unless its start is certainly not after its end, and
// "2019" to "2019-05" does not count as certain.
function isCertainlyOrdered(start: string, end: string): boolean {
  if (start === end) return true;
  if (isInstant(start) && isInstant(end)) return Date.parse(start) <= Date.parse(end);
  const shared = Math.min(start.length, end.length);
  const spellings = (value: string) =>
    isInstant(value) ? [value, new Date(value).toISOString()] : [value];
  return spellings(start).every((s) =>
    spellings(end).every((e) => s.slice(0, shared) < e.slice(0, shared)),
  );
}

/**
 * An end date that FHIR would reject next to this start date is kept as the
 * text the user entered instead of being dropped or changed.
 */
export function buildPeriod(start: string | undefined, end: string | undefined): Period {
  if (start && end && !isCertainlyOrdered(start, end)) {
    return { start, _end: { extension: [originalText(end)] } };
  }
  return { start, end };
}

export function periodEnd(period: Period | undefined): string | undefined {
  return period?.end ?? readOriginalText(period?._end);
}
