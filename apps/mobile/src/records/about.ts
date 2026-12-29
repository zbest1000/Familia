// What a list and the page of a record say about it at a glance: one tag at most, one line, and
// what to know before relying on it. The rest is in the facts below.

import { t, type CopyKey } from "@familia/copy";
import {
  inWords,
  marksOf,
  RECORD_FIELDS,
  rowsOf,
  summaryOf,
  textOf,
  type Row,
  type SavedRecord,
} from "@familia/records";

import type { TagLook } from "../ui";
import type { RecordKind } from "@familia/domain";

type About = {
  tag: { text: string; look: TagLook } | undefined;
  /** Its status, and where it is from. That they added it themselves is true for nearly all. */
  marks: string[];
};

const SEVERE: Record<string, CopyKey> = {
  severe: "field.severity.severe",
  anaphylaxis: "phone.rec.lifeThreatening",
};
/** Then nothing else about it counts, so it has no tag. */
const DENIED: CopyKey[] = ["record.refuted", "record.enteredInError"];

export function aboutOf(kind: RecordKind, record: SavedRecord, { onItsPage = false } = {}): About {
  const marks = marksOf(kind, record, { onItsPage }).filter(
    (mark) => mark !== t("en", "record.reportedByYou"),
  );
  const planned = t("en", "record.status.planned");
  if (kind === "visits" && marks.includes(planned)) {
    return {
      tag: { text: t("en", "phone.rec.planned"), look: "quiet" },
      marks: marks.filter((mark) => mark !== planned),
    };
  }
  const isDenied = DENIED.some((denied) => marks.includes(t("en", denied)));
  const severe = kind === "allergies" && !isDenied && SEVERE[textOf(record, "severity")];
  return { tag: severe ? { text: t("en", severe), look: "severe" } : undefined, marks };
}

/** Below its name in a list. The marks have a line of their own, so that they are never cut off. */
export function noteOf(
  kind: RecordKind,
  record: SavedRecord,
  { tag, marks }: About,
  locale: string,
): string | string[] | undefined {
  const words = summaryOf(kind, record, locale);
  // How severe an allergy is comes first there, and the tag says it.
  const line = (kind === "allergies" && tag ? words.slice(1) : words).join(" · ");
  if (marks.length === 0) return line || undefined;
  return [line, marks.join(" · ")].filter(Boolean);
}

/** What stands below its name on its page. */
const LINES: Record<RecordKind, string[]> = {
  conditions: ["severity"],
  medications: ["doseText", "frequencyText"],
  // The tag says how severe it is, and "Mild" alone could be the reaction.
  allergies: [],
  vaccines: ["administeredAt"],
  visits: ["startTime"],
  results: ["takenOn"],
};

/** One line for its page, and all else that is known. Nothing that was changed is only in the line. */
export function factsOf(
  kind: RecordKind,
  record: SavedRecord,
  locale: string,
): { line: string; rows: Row[] } {
  const rows = rowsOf(kind, record, locale);
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  const [fields, names] = [RECORD_FIELDS[kind], LINES[kind]];
  const said = names.flatMap((name) => {
    const field = fields.find((one) => one.name === name);
    // "Not sure" says nothing without its question.
    const words = field && textOf(record, name) !== "unknown" && inWords(field, record, locale);
    return words ? [{ label: field.label, words }] : [];
  });
  return {
    line: said.map(({ words }) => words).join(" · "),
    rows: rows.filter(
      (row) => row.original !== undefined || !said.some(({ label }) => label === row.label),
    ),
  };
}

/** Whether a result is a number, such as "5.1", "<0.5" or "120/80", and not words. */
export const isNumber = (value: string): boolean => /^[<>≤≥~=±+\-\s]*\d[\d.,:/\s-]*$/.test(value);
