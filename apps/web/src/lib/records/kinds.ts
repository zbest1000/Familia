// The five kinds of health record, and what differs between them outside of their forms.

import { isCurrent, type VisitTimePrecision } from "@familia/domain";

import { isVisitOver, type VisitTime } from "@/lib/records/dates";

import type { CopyKey } from "@familia/copy";
import type { Listed } from "@familia/sdk";
import type { Route } from "next";

export const RECORD_KINDS = [
  "conditions",
  "medications",
  "allergies",
  "vaccines",
  "visits",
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

/** Highly sensitive ones, which only come from elsewhere, are hidden in the same way. */
export const isSensitive = ({ sensitivity }: { sensitivity: string }) => sensitivity !== "standard";

/**
 * Whether it belongs to the first part of its list. One whose status nobody knows does, with
 * a mark, so that it isn't overlooked. A visit is only "coming up" if its day can still come.
 */
export function isAmongCurrent(kind: RecordKind, record: SavedRecord): boolean {
  switch (kind) {
    case "vaccines":
      return ["completed", "unknown"].includes(record.status);
    case "visits":
      if (["planned", "unknown"].includes(record.status)) {
        return !isVisitOver(visitTimeOf(record, "startTime"));
      }
      return ["arrived", "triaged", "in_progress", "on_leave"].includes(record.status);
    default:
      return isCurrent(record);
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
