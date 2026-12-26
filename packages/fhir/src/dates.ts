// FHIR writes a partly known date by leaving the rest out: "2019", "2019-06".
// Nothing here ever fills in a month, day or time that the user did not give.

import { isPartialDateValue } from "@familia/domain";

import { originalText, readOriginalText } from "./elements.js";

import type { PartialDate, VisitTimePrecision } from "@familia/domain";
import type { Period } from "fhir/r4";

const INSTANT = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const PRECISION_BY_LENGTH = new Map<number, "year" | "month" | "day">([
  [4, "year"],
  [7, "month"],
  [10, "day"],
]);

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

/** A stored timestamp as a FHIR dateTime. */
export function fromTimestamp(value: string): string {
  if (isInstant(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new RangeError("invalid timestamp");
  return parsed.toISOString();
}

export function toTimestamp(value: string | undefined): string | null {
  return value && isInstant(value) ? value : null;
}

const VISIT_TIME_LENGTH = { year: 4, month: 7, day: 10 };

export function fromVisitTime(
  value: string | null,
  precision: VisitTimePrecision,
): string | undefined {
  if (!value) return undefined;
  const timestamp = fromTimestamp(value);
  if (precision === "time") return timestamp;
  return new Date(timestamp).toISOString().slice(0, VISIT_TIME_LENGTH[precision]);
}

export function toVisitTime(value: string | undefined): {
  value: string | null;
  precision: VisitTimePrecision;
} {
  const timestamp = toTimestamp(value);
  if (timestamp) return { value: timestamp, precision: "time" };
  const date = toPartialDate(value);
  if (!date) return { value: null, precision: "time" };
  const firstDay = `${date.value}-01-01`.slice(0, 10);
  return { value: `${firstDay}T00:00:00.000Z`, precision: date.precision };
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
