// The kinds of health record, and what differs between them outside of their forms.

import { nextVisit as nextOf, RECORD_KINDS, type RecordKind } from "@familia/domain";

import type { CopyKey } from "@familia/copy";
import type { Listed } from "@familia/sdk";
import type { Route } from "next";

export { partOf, RECORD_KINDS, type RecordKind, visitTimeOf } from "@familia/domain";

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
export const nextVisit = (visits: SavedRecord[]) => nextOf(visits);
