// A measurement as the form has it: what stands in it, what is wrong, what is sent.

import { t } from "@familia/copy";
import {
  isMeasuringDay,
  MEASURE_LIMITS,
  type Measurement,
  type MeasurementKind,
  type Reading,
  READING_LIMITS,
  TEXT_LIMITS,
} from "@familia/domain";

import { type FieldProblem, findProblem } from "@/lib/field";
import { numberIn } from "@/lib/health/form";
import { plain } from "@/lib/measurements/words";
import { todayHere } from "@/lib/records/dates";

import type { MeasurementInput } from "@familia/sdk";

export type Form = {
  kind: MeasurementKind;
  unit: "kg" | "lb";
  weight: string;
  systolic: string;
  diastolic: string;
  perMinute: string;
  /** "2026-05-14", or empty. */
  date: string;
  notes: string;
};

export const emptyForm = (unit: "kg" | "lb"): Form => ({
  ...{ kind: "weight", unit, weight: "", systolic: "", diastolic: "", perMinute: "" },
  ...{ date: todayHere(), notes: "" },
});

export function formOf({ reading, measuredOn, notes }: Measurement): Form {
  const form = { ...emptyForm("kg"), kind: reading.kind, date: measuredOn, notes: notes ?? "" };
  if (reading.kind === "weight") {
    return { ...form, unit: reading.typed.unit, weight: plain(reading.typed.value) };
  }
  if (reading.kind === "heart_rate") return { ...form, perMinute: String(reading.perMinute) };
  const { systolic, diastolic } = reading;
  return { ...form, systolic: String(systolic), diastolic: String(diastolic) };
}

/** For what `problemOfWhole` has let through. */
const whole = (typed: string): number => numberIn(typed) ?? NaN;

function problemOfWhole(form: Form, id: keyof typeof READING_LIMITS): FieldProblem | null {
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const [value, { min, max }] = [numberIn(form[id]), READING_LIMITS[id]];
  if (value !== null && Number.isInteger(value) && value >= min && value <= max) return null;
  return { id, message: t("en", "health.number.range", { min, max }) };
}

function problemOfReading(form: Form): FieldProblem | null {
  if (form.kind === "heart_rate") return problemOfWhole(form, "perMinute");
  if (form.kind === "blood_pressure") {
    const wrong = problemOfWhole(form, "systolic") ?? problemOfWhole(form, "diastolic");
    if (wrong || whole(form.systolic) > whole(form.diastolic)) return wrong;
    return { id: "diastolic", message: t("en", "measurements.diastolic.order") };
  }
  const value = numberIn(form.weight);
  if (value === null) return { id: "weight", message: t("en", "health.measure.number") };
  const { min, max } = MEASURE_LIMITS[form.unit];
  if (value >= min && value <= max) return null;
  return { id: "weight", message: t("en", `health.weight.${form.unit}Range`, { min, max }) };
}

function problemOfDate({ date }: Form): FieldProblem | null {
  if (!date) return { id: "date", message: t("en", "measurements.date.needed") };
  if (date > todayHere()) return { id: "date", message: t("en", "date.future") };
  if (isMeasuringDay(date)) return null;
  return { id: "date", message: t("en", "measurements.date.early") };
}

/** The first field that the API would refuse. */
export const problemOf = (form: Form): FieldProblem | null =>
  problemOfReading(form) ??
  problemOfDate(form) ??
  findProblem([
    {
      id: "notes",
      label: t("en", "measurements.notes"),
      value: form.notes,
      limit: TEXT_LIMITS.recordNote,
    },
  ]);

function readingOf(form: Form): Reading {
  if (form.kind === "weight") {
    return { kind: "weight", typed: { value: numberIn(form.weight) ?? NaN, unit: form.unit } };
  }
  if (form.kind === "heart_rate") return { kind: "heart_rate", perMinute: whole(form.perMinute) };
  const [systolic, diastolic] = [whole(form.systolic), whole(form.diastolic)];
  return { kind: "blood_pressure", systolic, diastolic };
}

export const toSend = (form: Form): MeasurementInput => ({
  reading: readingOf(form),
  measuredOn: form.date,
  notes: form.notes.trim() || null,
});

/** Whether both would save the same. */
export const saysTheSame = (one: Form, other: Form): boolean =>
  JSON.stringify(toSend(one)) === JSON.stringify(toSend(other));

/** Only what differs from the saved one. A weight with more decimals than we show stays so. */
export function changesIn(form: Form, saved: Form): Partial<MeasurementInput> {
  const [all, before] = [toSend(form), toSend(saved)];
  const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return {
    ...(!isSame(all.reading, before.reading) && { reading: all.reading }),
    ...(all.measuredOn !== before.measuredOn && { measuredOn: all.measuredOn }),
    ...(all.notes !== before.notes && { notes: all.notes }),
  };
}

/** What can be changed on its own. The two numbers of a blood pressure go together. */
export type Part = "reading" | "measuredOn" | "notes";
const PARTS: Part[] = ["reading", "measuredOn", "notes"];

const partsIn = (form: Form, before: Form): Part[] => {
  const changed = changesIn(form, before);
  return PARTS.filter((part) => part in changed);
};

/** What was typed, and into what. */
export type Draft = {
  form: Form;
  /** The form as it was before, so that it is known what they changed. */
  base: Form;
  /** `updatedAt` of the saved one that it began with. Null for a new one. */
  since: string | null;
  /** What was changed here and also somewhere else. `form` has theirs. */
  both?: Part[];
};

/**
 * A draft together with what is saved now: what they changed stays, and the rest is as it is
 * there. `updatedAt` and `saved` are of the saved one. `clashes` is what of `both` is not the
 * same now. It can be again with the next letter they type, so a draft keeps `both`.
 */
export function catchUp(draft: Draft, updatedAt: string, saved: Form) {
  const { form, base, since, both: before = [] } = draft;
  const withClashes = (now: Form, both: Part[]) => {
    const differs = partsIn(now, saved);
    return { form: now, both, clashes: both.filter((part) => differs.includes(part)) };
  };
  if (since === updatedAt) return withClashes(form, before);
  const [here, there] = [partsIn(form, base), partsIn(saved, base)];
  const { date, notes, ...reading } = form;
  const merged: Form = {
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
