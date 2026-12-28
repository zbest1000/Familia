import { t } from "@familia/copy";
import { isDenied, recordMarks } from "@familia/domain";

import { label, type RecordKind, type SavedRecord } from "@/lib/records/kinds";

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

/** What to know about a record before relying on it: its status, and where it is from. */
export function marksOf(
  kind: RecordKind,
  record: SavedRecord,
  { onItsPage = false } = {},
): string[] {
  const { status, verificationStatus = "", changedByUser } = record;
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

export function Marks({ kind, record }: { kind: RecordKind; record: SavedRecord }) {
  const marks = marksOf(kind, record);
  return marks.length > 0 ? <span className="text-ink-600">{marks.join(" · ")}</span> : null;
}

/** What each page of a kind leads back to. */
export const allOf = (kind: RecordKind) => t("en", label(kind, "all"));
