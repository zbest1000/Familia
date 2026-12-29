import { t } from "@familia/copy";
import { isDenied, measurementMarks, recordMarks, type RecordKind } from "@familia/domain";

import { label } from "./kinds.js";

import type { CopyKey } from "@familia/copy";

/** In the first part of a list, which its heading says already. */
const UNDERSTOOD = ["active", "unknown"];
const STATUSES: Record<RecordKind, string[]> = {
  conditions: UNDERSTOOD,
  medications: UNDERSTOOD,
  allergies: UNDERSTOOD,
  vaccines: ["completed", "not_done", "unknown"],
  visits: ["finished", "unknown"],
  results: ["final", "unknown"],
};

/** What the marks are made from. */
type Marked = {
  source: string;
  status: string;
  verificationStatus?: string | undefined;
  changedByUser?: boolean | undefined;
};

/** What to know about a record before relying on it: its status, and where it is from. */
export function marksOf(kind: RecordKind, record: Marked, { onItsPage = false } = {}): string[] {
  const { status, verificationStatus = "", changedByUser = false } = record;
  const denied = isDenied({ verificationStatus }) ? verificationStatus : status;
  if (denied === "refuted" || denied === "entered_in_error") {
    return [t("en", denied === "refuted" ? "record.refuted" : "record.enteredInError")];
  }
  const marks = recordMarks(record).flatMap((mark): CopyKey[] => {
    if (mark === "reportedByPatient") return ["record.reportedByYou"];
    // Most sources don't say, so in a list it would only stand in the way.
    if (mark === "confirmationNotStated") {
      return onItsPage ? ["record.confirmationNotKnown"] : [];
    }
    // Its page says so where it says where the record is from.
    if (mark === "fromClinician") return onItsPage ? [] : ["record.fromClinician"];
    if (mark === "notChecked" && record.source === "fhir_import_pending") {
      return ["connect.notChecked"];
    }
    return [mark === "statusNotStated" ? `record.notKnown.${kind}` : `record.${mark}`];
  });
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const isUnderstood = STATUSES[kind].includes(status);
  return [
    ...(isUnderstood ? [] : [t("en", `record.status.${status}` as CopyKey)]),
    ...marks.map((mark) => t("en", mark)),
    ...(changedByUser ? [t("en", "record.changedByYou")] : []),
  ];
}

/**
 * The same for a measurement: only of one that a clinician wrote. The others are what they typed
 * or brought in themselves.
 */
export function marksOfMeasurement(measurement: {
  source: string;
  changedByUser: boolean;
}): string[] {
  const marks = measurementMarks(measurement);
  if (marks.length === 0) return [];
  return [
    t("en", "record.fromClinician"),
    ...(measurement.changedByUser ? [t("en", "record.changedByYou")] : []),
  ];
}

/** What each page of a kind leads back to. */
export const allOf = (kind: RecordKind) => t("en", label(kind, "all"));
