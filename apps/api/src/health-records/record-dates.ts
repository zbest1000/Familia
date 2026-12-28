// Dates that can't be right together, or not yet. Only dates that are new or changed are
// looked at: what a source sent stays, and must not stop a change of something else.

import { type PartialDate, type VisitTimePrecision } from "@familia/domain";
import { ZodError } from "zod";

import { firstMoment, KNOWN_LENGTH } from "./stored-date";

type Time = { time: string; precision: VisitTimePrecision };

/** `changed` holds the names of the fields that were sent for a new record, or that changed. */
export function checkConditionDates(
  { onset, resolved }: { onset?: PartialDate; resolved?: PartialDate },
  changed: string[],
): void {
  if (changed.includes("onset") && isYetToCome(onset)) throw inFuture("onset");
  if (!changed.includes("onset") && !changed.includes("resolved")) return;
  if (isDateBefore(resolved, onset)) throw beforeStart("resolved");
}

export function checkMedicationDates(
  { startDate, stopDate }: { startDate?: PartialDate; stopDate?: PartialDate },
  changed: string[],
): void {
  if (!changed.includes("startDate") && !changed.includes("stopDate")) return;
  if (isDateBefore(stopDate, startDate)) throw beforeStart("stopDate");
}

/** One that was not given, or may not have been, can have a date that is planned. */
export function checkImmunizationDate(
  { status, administeredAt }: { status: string; administeredAt?: PartialDate },
  changed: string[],
): void {
  if (!changed.includes("status") && !changed.includes("administeredAt")) return;
  if (status === "completed" && isYetToCome(administeredAt)) throw inFuture("administeredAt");
}

/** One that is still to be taken has no result yet, and no date. */
export function checkLabResultDate(
  { takenOn }: { takenOn?: PartialDate },
  changed: string[],
): void {
  if (changed.includes("takenOn") && isYetToCome(takenOn)) throw inFuture("takenOn");
}

export function checkVisitTimes(
  visit: {
    startTime?: string | null;
    startTimePrecision?: VisitTimePrecision;
    endTime?: string | null;
    endTimePrecision?: VisitTimePrecision;
  },
  changed: string[],
): void {
  if (!changed.some((field) => /^(start|end)Time/.test(field)) || !visit.startTime) return;
  const start = { time: visit.startTime, precision: visit.startTimePrecision ?? "time" };
  const end = visit.endTime && { time: visit.endTime, precision: visit.endTimePrecision ?? "time" };
  if (end && isTimeBefore(end, start)) throw beforeStart("endTime");
}

/** Compares only what is known of both: 2020 is not before June 2020. */
function isKnownPartBefore(a: string, b: string): boolean {
  const length = Math.min(a.length, b.length);
  return a.slice(0, length) < b.slice(0, length);
}

const isDateBefore = (a: PartialDate | undefined, b: PartialDate | undefined): boolean =>
  !!a && !!b && isKnownPartBefore(a.value, b.value);

function isTimeBefore(a: Time, b: Time): boolean {
  if (a.precision === "time" && b.precision === "time") {
    return Date.parse(a.time) < Date.parse(b.time);
  }
  // As they were written, each on the day that the person knows.
  // eslint-disable-next-line security/detect-object-injection -- one of the four names
  const known = ({ time, precision }: Time) => time.slice(0, KNOWN_LENGTH[precision]);
  return isKnownPartBefore(known(a), known(b));
}

const MS_AHEAD_OF_UTC = 14 * 60 * 60_000;

/**
 * Whether it has not begun anywhere on earth. The API does not know where the person is, and
 * their day begins up to 14 hours before that of UTC.
 */
const isYetToCome = (date: PartialDate | undefined): boolean =>
  !!date && firstMoment(date.value).getTime() > Date.now() + MS_AHEAD_OF_UTC;

const beforeStart = (field: string) => refused(field, "is before the start");
const inFuture = (field: string) => refused(field, "is in the future");
const refused = (field: string, message: string) =>
  new ZodError([{ code: "custom", path: [field], message, input: undefined }]);
