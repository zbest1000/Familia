// The kinds of health record, and what differs between them outside of their forms.

import { isCurrent, type VisitTimePrecision } from "@familia/domain";

import { isVisitOver, knownOf, type VisitTime } from "@/lib/records/dates";

import type { CopyKey } from "@familia/copy";
import type { Listed } from "@familia/sdk";
import type { Route } from "next";

export const RECORD_KINDS = [
  "conditions",
  "medications",
  "allergies",
  "vaccines",
  "visits",
  "results",
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export const isRecordKind = (name: string): name is RecordKind =>
  (RECORD_KINDS as readonly string[]).includes(name);

/** A record of any kind, as the API returns it. Read the rest of its fields with `valueOf`. */
export type SavedRecord = Listed<{
  id: string;
  source: string;
  status: string;
  sensitivity: string;
  createdAt: string;
  updatedAt: string;
}> & {
  verificationStatus?: string;
  sourceUpdatedAt?: string | null | undefined;
  /** Only for one that was opened. Its keys are names of fields, and "sensitivity". */
  originalValues?: object | null;
};

/** Whether it can be the ID of a record or a document. */
export const isId = (id: string): boolean =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export const valueOf = (record: object, field: string): unknown => Reflect.get(record, field);
export const textOf = (record: object, field: string): string => {
  const value = valueOf(record, field);
  return typeof value === "string" ? value : "";
};

export const listPage = (kind: RecordKind): Route => `/records/${kind}`;
export const newPage = (kind: RecordKind): Route => `/records/${kind}/new`;
export const recordPage = (kind: RecordKind, id: string): Route => `/records/${kind}/${id}`;
export const editPage = (kind: RecordKind, id: string): Route => `/records/${kind}/${id}/edit`;

/** Under which the form of one record keeps what was typed. */
export const draftKey = (kind: RecordKind, id: string) => `record:${kind}:${id}`;

export function visitTimeOf(record: object, field: "startTime" | "endTime"): VisitTime | null {
  const time = textOf(record, field);
  if (!time) return null;
  const precision = (textOf(record, `${field}Precision`) || "time") as VisitTimePrecision;
  return { time, precision };
}

/**
 * Which part of its list it belongs to. Something that a person has or takes counts as current
 * if nobody knows, with a mark, so that it isn't overlooked. But nobody can say of a vaccine
 * that they had it, or of a visit that it is coming, if neither its status nor its day tells.
 */
export function partOf(kind: RecordKind, record: SavedRecord): "current" | "unsure" | "past" {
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

/** What each kind is called on its pages: `conditions.title` and so on. */
export const label = (
  kind: RecordKind,
  name:
    | "title"
    | "one"
    | "add"
    | "edit"
    | "current"
    | "past"
    | "none"
    | "noCurrent"
    | "sensitive"
    | "all",
): CopyKey => `${kind}.${name}`;

/** The first of the visits that are coming, or on now, with the time that is known of it. */
export function nextVisit(visits: SavedRecord[]) {
  const coming = visits.flatMap((record) => {
    const start = visitTimeOf(record, "startTime");
    return start && partOf("visits", record) === "current" ? [{ record, start }] : [];
  });
  // One that says only the year or the month can be before or after the others.
  return coming.sort((a, b) => knownOf(a.start).localeCompare(knownOf(b.start)))[0] ?? null;
}
