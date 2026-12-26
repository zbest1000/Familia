import type { RecordSource } from "@familia/domain";

/** Fields the app or the importer sets, which a FHIR resource does not decide. */
type ServerFields =
  | "id"
  | "userId"
  | "profileId"
  | "source"
  | "sourceSystem"
  | "sourceRecordId"
  | "sourceUpdatedAt"
  | "fhirOriginal"
  | "createdAt"
  | "updatedAt";

export type RecordInput<T> = Omit<T, ServerFields>;

/** True when the user gave us this record, or checked it against their document. */
export function isUserReported(source: RecordSource): boolean {
  return source === "manual" || source === "ocr_extracted_reviewed";
}
