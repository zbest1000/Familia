// What is known about a record, in words, for the timeline and the lab results. What nobody said
// is left out. As lib/records on the website.

import { t, type CopyKey } from "@familia/copy";
import {
  isDenied,
  knownInWords,
  knownOf,
  recordMarks,
  type RecordKind,
  type VisitTime,
} from "@familia/domain";

/** In the first part of a list, which its heading says already. */
const UNDERSTOOD: Record<RecordKind, string[]> = {
  conditions: ["active", "unknown"],
  medications: ["active", "unknown"],
  allergies: ["active", "unknown"],
  vaccines: ["completed", "not_done", "unknown"],
  visits: ["finished", "unknown"],
  results: ["final", "unknown"],
};

/** What to know about a record before relying on it: its status, and where it is from. */
export function marksOf(
  kind: RecordKind,
  record: {
    status: string;
    source: string;
    verificationStatus?: string | undefined;
    changedByUser?: boolean | undefined;
  },
  { onItsPage = false } = {},
): string[] {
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
    if (mark === "notChecked" && record.source === "fhir_import_pending") {
      return ["connect.notChecked"];
    }
    return [mark === "statusNotStated" ? `record.notKnown.${kind}` : `record.${mark}`];
  });
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const isUnderstood = UNDERSTOOD[kind].includes(status);
  return [
    ...(isUnderstood ? [] : [t("en", `record.status.${status}` as CopyKey)]),
    ...marks.map((mark) => t("en", mark)),
    ...(changedByUser ? [t("en", "record.changedByYou")] : []),
  ];
}

/** The result of a test with its unit, or null. */
export function testValue({ value, unit }: { value: string | null; unit: string | null }) {
  const words = value?.trim();
  return words ? `${words} ${unit?.trim() ?? ""}`.trim() : null;
}

/** A visit with its time, as the clock showed it there. */
export function visitInWords(locale: string, visit: VisitTime): string {
  const date = knownInWords(locale, knownOf(visit));
  if (visit.precision !== "time") return date;
  const clock = new Date(`2000-01-01T${visit.time.slice(11, 16)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  return t("en", "date.at", { date, time: format.format(clock).replace(/\s/g, " ") });
}
