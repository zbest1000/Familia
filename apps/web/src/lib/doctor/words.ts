// Visit shares in words, for their person.

import { type CopyKey, t } from "@familia/copy";

import { dayInWords, valueInWords } from "@/lib/measurements/words";
import { visitInWords } from "@/lib/records/dates";

import type { DoctorNote, DoctorNoteContent, DoctorShareSection } from "@familia/domain";

export const sectionInWords = (section: DoctorShareSection): string => {
  switch (section) {
    case "labResults":
    case "measurements":
    case "checkIns":
    case "pregnancy":
    case "notes":
      return t("en", `doctor.section.${section}`);
    default:
      return t("en", `packet.section.${section}`);
  }
};

export type NoteRow = { label: CopyKey; value: string };

/** All that a doctor wrote in it. Only what was filled in. */
export function rowsOf(content: DoctorNoteContent, locale: string): NoteRow[] {
  const all: [CopyKey, string | null][] = [];
  switch (content.kind) {
    case "note":
      return [{ label: "doctor.note.note", value: content.text }];
    case "condition":
      all.push(["doctor.note.name", content.name]);
      break;
    case "medication":
      all.push(
        ["doctor.note.name", content.name],
        ["field.dose", content.doseText],
        ["field.frequency", content.frequencyText],
        ["field.reason", content.reason],
      );
      break;
    case "allergy":
      all.push(
        ["field.allergen", content.allergen],
        ["field.allergyType", t("en", `field.allergyType.${content.allergyType}`)],
        ["field.reaction", content.reaction],
        [
          "field.severity",
          content.severity &&
            t(
              "en",
              content.severity === "unknown"
                ? "form.notSure"
                : `field.severity.${content.severity}`,
            ),
        ],
      );
      break;
    case "measurement":
      all.push(
        [`measurements.kind.${content.reading.kind}`, valueInWords(content.reading)],
        ["doctor.note.when", dayInWords(locale, content.measuredOn)],
      );
      break;
    case "appointment": {
      const { startTime: time, startTimePrecision: precision } = content;
      all.push(
        ["field.visitType", t("en", `field.visitType.${content.visitType}` as CopyKey)],
        ["doctor.note.when", visitInWords(locale, { time, precision })],
        ["field.facilityName", content.facilityName],
        ["doctor.write.visitReason", content.reason],
      );
    }
  }
  all.push(["field.notes", content.notes]);
  return all.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

/** What the word list for sensitive records looks at. */
export const textsOf = (content: DoctorNoteContent): string[] =>
  Object.values(content).filter((value): value is string => typeof value === "string");

/** The page of the record that it became. */
export function recordOf({ kind, recordId }: DoctorNote) {
  if (!recordId) return null;
  switch (kind) {
    case "condition":
      return `/records/conditions/${recordId}` as const;
    case "medication":
      return `/records/medications/${recordId}` as const;
    case "allergy":
      return `/records/allergies/${recordId}` as const;
    case "appointment":
      return `/records/visits/${recordId}` as const;
    default:
      return "/records/measurements" as const;
  }
}
