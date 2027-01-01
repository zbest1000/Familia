// What the emergency card says about a record, in words. The same on the card in the app and on the
// copy for the watch.

import { t, type CopyKey } from "@familia/copy";

/** Nothing for "active", which is what everyone expects. */
export const statusOf = (status: string): string | null => {
  if (status === "active") return null;
  if (status === "unknown") return t("en", "record.statusNotStated");
  return t("en", `record.status.${status}` as CopyKey);
};

/** Of a record that a doctor wrote through a visit share. The words of `recordMarks`. */
export const originOf = ({ fromClinician }: { fromClinician?: true }): string | null =>
  fromClinician ? t("en", "record.fromClinician") : null;

export const severityOf = (severity: string | null): string | null =>
  severity && severity !== "unknown" ? t("en", `field.severity.${severity}` as CopyKey) : null;

/** What stands out on the card: someone who helps looks for it first. */
export const isSevere = (severity: string | null) =>
  severity === "severe" || severity === "anaphylaxis";
