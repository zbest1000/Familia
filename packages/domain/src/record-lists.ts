// The six kinds of health record, and where each record belongs in its list. The website and the
// phone app both use these rules, so that they never count differently.

import { isCurrent, type VisitTimePrecision } from "./health.js";
import { isVisitOver, knownOf, type VisitTime } from "./record-dates.js";

export const RECORD_KINDS = [
  "conditions",
  "medications",
  "allergies",
  "vaccines",
  "visits",
  "results",
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

function textIn(record: object, field: string): string {
  const value: unknown = Reflect.get(record, field);
  return typeof value === "string" ? value : "";
}

export function visitTimeOf(record: object, field: "startTime" | "endTime"): VisitTime | null {
  const time = textIn(record, field);
  if (!time) return null;
  const precision = (textIn(record, `${field}Precision`) || "time") as VisitTimePrecision;
  return { time, precision };
}

/**
 * Which part of its list it belongs to. Something that a person has or takes counts as current
 * if nobody knows, with a mark, so that it isn't overlooked. But nobody can say of a vaccine
 * that they had it, or of a visit that it is coming, if neither its status nor its day tells.
 */
export function partOf(
  kind: RecordKind,
  record: { status: string },
): "current" | "unsure" | "past" {
  const { status } = record;
  switch (kind) {
    case "vaccines":
      return status === "unknown" ? "unsure" : status === "completed" ? "current" : "past";
    case "visits": {
      const start = visitTimeOf(record, "startTime");
      if (status === "unknown" && !start) return "unsure";
      if (["planned", "unknown"].includes(status)) return isVisitOver(start) ? "past" : "current";
      const isOn = ["arrived", "triaged", "in_progress", "on_leave"].includes(status);
      return isOn ? "current" : "past";
    }
    case "results":
      return ["cancelled", "entered_in_error"].includes(status) ? "past" : "current";
    default:
      return isCurrent(record) ? "current" : "past";
  }
}

/** One of which the time is known comes before one of the same day that says only the day. */
function byStart(a: VisitTime, b: VisitTime): number {
  const [one, other] = [knownOf(a), knownOf(b)];
  if (one !== other) return one.localeCompare(other);
  if (a.precision !== "time" || b.precision !== "time") {
    return Number(b.precision === "time") - Number(a.precision === "time");
  }
  return Date.parse(a.time) - Date.parse(b.time);
}

/**
 * For a list of visits that are coming: the first one first, also within a day. Those without any
 * date come last. For the ones that are over, turn it around.
 */
export function bySoonest(a: object, b: object): number {
  const [one, other] = [visitTimeOf(a, "startTime"), visitTimeOf(b, "startTime")];
  if (!one || !other) return Number(!one) - Number(!other);
  return byStart(one, other);
}

/** The first of the visits that are coming, or on now, with the time that is known of it. */
export function nextVisit<T extends { status: string }>(visits: T[]) {
  const coming = visits.flatMap((record) => {
    const start = visitTimeOf(record, "startTime");
    return start && partOf("visits", record) === "current" ? [{ record, start }] : [];
  });
  // One that says only the year or the month can be before or after the others.
  return coming.sort((a, b) => bySoonest(a.record, b.record))[0] ?? null;
}
