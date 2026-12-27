// What is known about a record, in words. What nobody said is left out.

import { t } from "@familia/copy";

import { dateInWords, visitInWords } from "@/lib/records/dates";
import { type FieldSpec, RECORD_FIELDS } from "@/lib/records/fields";
import { doseIn } from "@/lib/records/form";
import {
  type RecordKind,
  type SavedRecord,
  textOf,
  valueOf,
  visitTimeOf,
} from "@/lib/records/kinds";

import type { CopyKey } from "@familia/copy";
import type { PartialDate } from "@familia/domain";

/** Null if nothing is known. */
export function inWords(field: FieldSpec, record: object, locale: string): string | null {
  const { type, name } = field;
  if (type === "date") {
    const date = valueOf(record, name) as PartialDate | undefined;
    return date ? dateInWords(locale, date) : null;
  }
  if (type === "time") {
    const visit = visitTimeOf(record, name);
    return visit && visitInWords(locale, visit);
  }
  if (type === "text") {
    return (name === "doseText" ? doseIn(record) : textOf(record, name)).trim() || null;
  }
  const value = textOf(record, name);
  // Of a status, a mark says it: see `marksOf`.
  if (type === "status" && value === "unknown") return null;
  const choice = field.choices.find((one) => one.value === value);
  return choice ? t("en", choice.label) : null;
}

/** What names it: a visit has only its type. */
export function nameOf(kind: RecordKind, record: SavedRecord): string {
  if (kind === "allergies") return textOf(record, "allergen");
  if (kind !== "visits") return textOf(record, "name");
  return t("en", `field.visitType.${textOf(record, "type")}` as CopyKey);
}

/** The most useful of the rest, for the line below its name in a list. */
const IN_LISTS: Record<RecordKind, string[]> = {
  conditions: ["severity"],
  medications: ["doseText", "route", "frequencyText"],
  allergies: ["severity", "reaction"],
  vaccines: ["administeredAt"],
  visits: ["startTime", "reason"],
};

export function summaryOf(kind: RecordKind, record: SavedRecord, locale: string): string[] {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const [fields, names] = [RECORD_FIELDS[kind], IN_LISTS[kind]];
  return names.flatMap((name) => {
    const field = fields.find((one) => one.name === name);
    // "Not sure" about how severe it is says nothing without its question.
    if (!field || textOf(record, name) === "unknown") return [];
    const words = inWords(field, record, locale);
    if (words === null) return [];
    return name === "reason" ? t("en", "record.visitReason", { reason: words }) : words;
  });
}

export type Row = {
  label: CopyKey;
  /** Null: it is empty now. Only if it was not before. */
  value: string | null;
  /** What the source said before the person changed it. Null: nothing. */
  original?: string | null;
};

/** The names under which the API keeps what one field said before. */
const partsOf = ({ type, name }: FieldSpec): string[] =>
  type === "time"
    ? [name, `${name}Precision`]
    : name === "doseText"
      ? ["doseText", "doseValue", "doseUnit"]
      : [name];

/** What names a record: see `nameOf`. */
const NAMES = ["name", "allergen", "type"];

/** All that is known, in the order of the form, and then what only a source gives. */
export function rowsOf(kind: RecordKind, record: SavedRecord, locale: string): Row[] {
  const originals = record.originalValues ?? {};
  const before = { ...record, ...originals };
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const rows = RECORD_FIELDS[kind].flatMap((field): Row[] => {
    const value = inWords(field, record, locale);
    const row = { label: field.label, value };
    const original = inWords(field, before, locale);
    const isChanged = partsOf(field).some((name) => name in originals);
    // Changed and back again, or in a part that nobody sees.
    if (isChanged && original !== value) return [{ ...row, original }];
    // The title of the page says it already.
    return value === null || NAMES.includes(field.name) ? [] : [row];
  });
  const more = (["genericName", "code"] as const).flatMap((name): Row[] => {
    const value = codeOrText(record, name);
    const original = codeOrText(before, name);
    if (value === null && original === null) return [];
    return [{ label: `record.${name}`, value, ...(original !== value && { original }) }];
  });
  return [...rows, ...more];
}

/** What people call the systems that codes come from. A source gives them as addresses. */
const SYSTEMS: [address: RegExp, name: string][] = [
  [/snomed\.info\/sct|2\.16\.840\.1\.113883\.6\.96$/, "SNOMED CT"],
  [/icd-10|2\.16\.840\.1\.113883\.6\.(3|4|90)$/, "ICD-10"],
  [/icd-9|2\.16\.840\.1\.113883\.6\.(103|104)$/, "ICD-9"],
  [/icd\/release\/11|icd-11/, "ICD-11"],
  [/rxnorm|2\.16\.840\.1\.113883\.6\.88$/, "RxNorm"],
  [/loinc|2\.16\.840\.1\.113883\.6\.1$/, "LOINC"],
  [/sid\/cvx|2\.16\.840\.1\.113883\.12\.292$/, "CVX"],
  [/sid\/ndc|2\.16\.840\.1\.113883\.6\.69$/, "NDC"],
  [/whocc\.no\/atc/, "ATC"],
  [/ama-assn\.org\/go\/cpt/, "CPT"],
];

/** Null for an address that we have no name for: it would tell nobody anything. */
function systemOf(address: string): string | null {
  const known = SYSTEMS.find(([pattern]) => pattern.test(address.toLowerCase()));
  if (known) return known[1];
  return /[/:]/.test(address) ? null : address || null;
}

function codeOrText(record: object, name: "genericName" | "code"): string | null {
  const text = textOf(record, name) || null;
  const system = name === "code" && text ? systemOf(textOf(record, "codeSystem")) : null;
  return system ? `${text} (${system})` : text;
}
