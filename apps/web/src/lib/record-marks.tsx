import { t } from "@familia/copy";
import { recordMarks } from "@familia/domain";

/** What to know about a record before relying on it, in grey after its name. */
export function RecordMarks({ record }: { record: Parameters<typeof recordMarks>[0] }) {
  return recordMarks(record).map((mark) => (
    <span key={mark} className="text-zinc-500">
      {" · "}
      {t("en", mark === "reportedByPatient" ? "record.reportedByYou" : `record.${mark}`)}
    </span>
  ));
}
