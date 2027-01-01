// What is known about a record, in words. What nobody said is left out.

import { t } from "@familia/copy";
import { codeSystemName, type PartialDate, type RecordKind, visitTimeOf } from "@familia/domain";

import { dateInWords, visitInWords } from "./dates.js";
import { type FieldSpec, RECORD_FIELDS } from "./fields.js";
import { doseIn } from "./form.js";
import { type SavedRecord, textOf, valueOf } from "./kinds.js";

import type { CopyKey } from "@familia/copy";

/**
 * The result of a test with its unit, or null. Words such as "Negative" have none: beside "Not
 * enough blood" a unit makes no sense. What has a number anywhere keeps it, also "about 5".
 */
export function testValue(record: object): string | null {
  const [value, unit] = [textOf(record, "value").trim(), textOf(record, "unit").trim()];
  if (!value) return null;
  return /\d/.test(value) ? `${value} ${unit}`.trim() : value;
}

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
    if (name === "value") return testValue(record);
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
  results: ["value", "takenOn"],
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
      : name === "value"
        ? ["value", "unit"]
        : [name];

/** What names a record: see `nameOf`. */
const NAMES = ["name", "allergen", "type"];

/** All that is known, in the order of the form, and then what only a source gives. */
export function rowsOf(kind: RecordKind, record: SavedRecord, locale: string): Row[] {
  const originals = record.originalValues ?? {};
  const before = { ...record, ...originals };
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const rows = RECORD_FIELDS[kind].flatMap((field): Row[] => {
    // Beside the value.
    if (field.name === "unit" && testValue(before) && testValue(record)) return [];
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

/** Without a system that we have no name for: its address would tell nobody anything. */
function codeOrText(record: object, name: "genericName" | "code"): string | null {
  const text = textOf(record, name) || null;
  const system = name === "code" && text ? codeSystemName(textOf(record, "codeSystem")) : null;
  return system ? `${text} (${system})` : text;
}
