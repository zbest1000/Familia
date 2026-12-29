// The kinds of health record, and what differs between them outside of their forms.

import { nextVisit as nextOf, type RecordKind } from "@familia/domain";

import type { SavedRecord } from "@familia/records";
import type { Route } from "next";

export { partOf, RECORD_KINDS, type RecordKind, visitTimeOf } from "@familia/domain";
export { draftKey, isRecordKind, label, type SavedRecord, textOf, valueOf } from "@familia/records";

/** Whether it can be the ID of a record or a document. */
export const isId = (id: string): boolean =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export const listPage = (kind: RecordKind): Route => `/records/${kind}`;
export const newPage = (kind: RecordKind): Route => `/records/${kind}/new`;
export const recordPage = (kind: RecordKind, id: string): Route => `/records/${kind}/${id}`;
export const editPage = (kind: RecordKind, id: string): Route => `/records/${kind}/${id}/edit`;

/** The first of the visits that are coming, or on now, with the time that is known of it. */
export const nextVisit = (visits: SavedRecord[]) => nextOf(visits);
