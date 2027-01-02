// What a person shows a doctor, and what a doctor wrote, in words for that person.

import { type CopyKey, t } from "@familia/copy";

import { visitInWords } from "./dates.js";
import { dayInWords, valueInWords } from "./measurements.js";
import { itemKey } from "./packet.js";

import type {
  DoctorNoteContent,
  DoctorShareItem,
  DoctorShareItemKind,
  DoctorShareSection,
} from "@familia/domain";

export const doctorSectionInWords = (section: DoctorShareSection): string => {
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

/** What a sensitive item is, in the lists to choose from: "Condition". */
export const itemKindInWords = (kind: DoctorShareItemKind): string =>
  t("en", kind === "labResult" ? "results.one" : `packet.item.${kind}`);

/** Without its part, an item isn't shown, also if it was chosen. */
export const isShownToDoctor = (
  item: DoctorShareItem,
  sections: DoctorShareSection[],
  chosen: string[],
): boolean => chosen.includes(itemKey(item)) && !(item.section && !sections.includes(item.section));

export type NoteRow = { label: CopyKey; value: string };

/** All that a doctor wrote in it. Only what was filled in. */
export function noteRowsOf(content: DoctorNoteContent, locale: string): NoteRow[] {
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
export const noteTextsOf = (content: DoctorNoteContent): string[] =>
  Object.values(content).filter((value): value is string => typeof value === "string");
