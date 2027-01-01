// A measurement as the form has it: what stands in it, what is wrong, what is sent. The website
// has the same rules.

import { t } from "@familia/copy";
import {
  type DateParts,
  MEASURE_LIMITS,
  type Measurement,
  type MeasurementKind,
  partsOfDate,
  problemOfParts,
  type Reading,
  READING_LIMITS,
  todayHere,
  writtenParts,
} from "@familia/domain";

import { whyTooLong } from "../../lib/why-failed";

import { plain } from "./words";

import type { MeasurementInput } from "@familia/sdk";

export type Unit = "kg" | "lb";

export type Fields = {
  kind: MeasurementKind;
  unit: Unit;
  weight: string;
  systolic: string;
  diastolic: string;
  perMinute: string;
  date: DateParts;
  notes: string;
};

const partsOfDay = (day: string): DateParts => partsOfDate({ value: day, precision: "day" });

export const emptyFields = (unit: Unit): Fields => ({
  ...{ kind: "weight", unit, weight: "", systolic: "", diastolic: "", perMinute: "" },
  ...{ date: partsOfDay(todayHere()), notes: "" },
});

export function fieldsOf({ reading, measuredOn, notes }: Measurement): Fields {
  const empty = emptyFields("kg");
  const fields = { ...empty, kind: reading.kind, date: partsOfDay(measuredOn), notes: notes ?? "" };
  if (reading.kind === "weight") {
    return { ...fields, unit: reading.typed.unit, weight: plain(reading.typed.value) };
  }
  if (reading.kind === "heart_rate") return { ...fields, perMinute: String(reading.perMinute) };
  const { systolic, diastolic } = reading;
  return { ...fields, systolic: String(systolic), diastolic: String(diastolic) };
}

/** With at most two decimals. Null if it is no such number. People write a comma too. */
export function numberIn(text: string): number | null {
  const written = text.trim().replace(",", ".");
  const [whole = "", decimals = "0", ...more] = written.split(".");
  const isNumber = /^\d{1,5}$/.test(whole) && /^\d{1,2}$/.test(decimals) && more.length === 0;
  return isNumber ? Number(written) : null;
}

/** The two numbers of a blood pressure are the wrong way round. */
export const WRONG_ORDER = t("en", "measurements.diastolic.order");

export type FieldProblem = { field: keyof Fields; message: string };

function problemOfWhole(fields: Fields, field: keyof typeof READING_LIMITS): FieldProblem | null {
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const [value, { min, max }] = [numberIn(fields[field]), READING_LIMITS[field]];
  if (value !== null && Number.isInteger(value) && value >= min && value <= max) return null;
  return { field, message: t("en", "health.number.range", { min, max }) };
}

function problemOfReading(fields: Fields): FieldProblem | null {
  if (fields.kind === "heart_rate") return problemOfWhole(fields, "perMinute");
  if (fields.kind === "blood_pressure") {
    const wrong = problemOfWhole(fields, "systolic") ?? problemOfWhole(fields, "diastolic");
    if (wrong || Number(fields.systolic) > Number(fields.diastolic)) return wrong;
    return { field: "diastolic", message: WRONG_ORDER };
  }
  const value = numberIn(fields.weight);
  if (value === null) return { field: "weight", message: t("en", "health.measure.number") };
  const { min, max } = MEASURE_LIMITS[fields.unit];
  if (value >= min && value <= max) return null;
  return { field: "weight", message: t("en", `health.weight.${fields.unit}Range`, { min, max }) };
}

function whyWrongDay(date: DateParts): string | null {
  const wrong = problemOfParts(date);
  if (wrong) return t("en", wrong.message);
  if (!date.day) return t("en", "measurements.date.needed");
  return writtenParts(date) > todayHere() ? t("en", "date.future") : null;
}

/** The first field that the API would refuse. */
export function problemOf(fields: Fields): FieldProblem | null {
  const wrong = problemOfReading(fields);
  if (wrong) return wrong;
  const day = whyWrongDay(fields.date);
  if (day) return { field: "date", message: day };
  const long = whyTooLong(t("en", "measurements.notes"), fields.notes, "recordNote");
  return long ? { field: "notes", message: long } : null;
}

function readingOf(fields: Fields): Reading {
  const number = (text: string) => numberIn(text) ?? NaN;
  if (fields.kind === "weight") {
    return { kind: "weight", typed: { value: number(fields.weight), unit: fields.unit } };
  }
  if (fields.kind === "heart_rate") {
    return { kind: "heart_rate", perMinute: number(fields.perMinute) };
  }
  const [systolic, diastolic] = [number(fields.systolic), number(fields.diastolic)];
  return { kind: "blood_pressure", systolic, diastolic };
}

export const toSend = (fields: Fields): MeasurementInput => ({
  reading: readingOf(fields),
  measuredOn: writtenParts(fields.date),
  notes: fields.notes.trim() || null,
});

/** What can be changed on its own. The two numbers of a blood pressure go together. */
export type Part = keyof MeasurementInput;
const PARTS: Part[] = ["reading", "measuredOn", "notes"];

/** Where they differ. By what is typed, because half a number can't be sent yet. */
function partsIn(fields: Fields, before: Fields): Part[] {
  const said = ({ kind, unit, weight, systolic, diastolic, perMinute, date, notes }: Fields) => ({
    reading: JSON.stringify([kind, unit, weight, systolic, diastolic, perMinute]),
    measuredOn: writtenParts(date),
    notes: notes.trim(),
  });
  const [now, then] = [said(fields), said(before)];
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  return PARTS.filter((part) => now[part] !== then[part]);
}

export const saysTheSame = (one: Fields, other: Fields): boolean =>
  JSON.stringify(toSend(one)) === JSON.stringify(toSend(other));

/** Only what differs from the saved one. A weight with more decimals than we show stays so. */
export function changesIn(fields: Fields, saved: Fields): Partial<MeasurementInput> {
  const all = toSend(fields);
  const changed = partsIn(fields, saved);
  return {
    ...(changed.includes("reading") && { reading: all.reading }),
    ...(changed.includes("measuredOn") && { measuredOn: all.measuredOn }),
    ...(changed.includes("notes") && { notes: all.notes }),
  };
}

/** What is in the form, and what it began with, so that it is known what they changed. */
export type Edit = Fields & {
  base: Fields;
  /** `updatedAt` of the saved one that it began with. Empty for a new one. */
  since: string;
  /** What was changed here and also somewhere else. The fields have theirs. */
  both: Part[];
};

export const editOf = (fields: Fields, since: string): Edit => ({
  ...fields,
  base: fields,
  since,
  both: [],
});

/**
 * An edit together with what is saved now: what they changed stays, and the rest is as it is
 * there. `clashes` is what was changed in both and is not the same. As on the website.
 */
export function catchUp(
  { base, since, both: before, ...fields }: Edit,
  { updatedAt, ...record }: Measurement,
): { fields: Fields; both: Part[]; clashes: Part[] } {
  const saved = fieldsOf({ updatedAt, ...record });
  const withClashes = (now: Fields, both: Part[]) => {
    const differs = partsIn(now, saved);
    return { fields: now, both, clashes: both.filter((part) => differs.includes(part)) };
  };
  if (since === updatedAt) return withClashes(fields, before);
  const [here, there] = [partsIn(fields, base), partsIn(saved, base)];
  const { date, notes, ...reading } = fields;
  const merged: Fields = {
    ...saved,
    ...(here.includes("reading") && reading),
    ...(here.includes("measuredOn") && { date }),
    ...(here.includes("notes") && { notes }),
  };
  const both = PARTS.filter(
    (part) => before.includes(part) || (here.includes(part) && there.includes(part)),
  );
  return withClashes(merged, both);
}
