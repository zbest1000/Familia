// What a person measured at some time: their weight, their blood pressure or their resting heart
// rate. The weight in the health questions is another thing, one answer without a history.
//
// Nothing here says what a value means. The limits only stop a slip of the finger.

import { Iso8601, RecordSource, Uuid, isPartialDateValue } from "./common.js";
import { AnyWeight, TypedWeight, bmiOf, inUnit } from "./health-profile.js";
import { TEXT_LIMITS } from "./limits.js";
import { z } from "./zod.js";

import type { TypedHeight } from "./health-profile.js";

export const MeasurementKind = z.enum(["weight", "blood_pressure", "heart_rate"]);
export type MeasurementKind = z.infer<typeof MeasurementKind>;

/** What can be typed. The first two are in mmHg, the last is beats a minute. */
export const READING_LIMITS = {
  systolic: { min: 40, max: 300 },
  diastolic: { min: 10, max: 250 },
  perMinute: { min: 20, max: 300 },
} as const;

const within = ({ min, max }: { min: number; max: number }) => z.int().min(min).max(max);

const pressure = z
  .strictObject({
    kind: z.literal("blood_pressure"),
    /** The upper number. */
    systolic: within(READING_LIMITS.systolic),
    /** The lower number. */
    diastolic: within(READING_LIMITS.diastolic),
  })
  .refine(({ systolic, diastolic }) => systolic > diastolic, {
    message: "the first number is the higher one",
    path: ["diastolic"],
  });
const heartRate = z.strictObject({
  kind: z.literal("heart_rate"),
  perMinute: within(READING_LIMITS.perMinute),
});
const weightOf = <T extends typeof AnyWeight | typeof TypedWeight>(typed: T) =>
  z.strictObject({ kind: z.literal("weight"), typed });

/** As a person types it: a weight has at most two decimals. */
export const TypedReading = z.discriminatedUnion("kind", [
  weightOf(TypedWeight),
  pressure,
  heartRate,
]);
/** Typed or from elsewhere, where a weight can have more decimals. */
export const Reading = z.discriminatedUnion("kind", [weightOf(AnyWeight), pressure, heartRate]);
export type Reading = z.infer<typeof Reading>;

/**
 * The day it was measured. Not after today anywhere on earth: it is tomorrow already in places
 * 14 hours ahead.
 */
export const isMeasuringDay = (day: string): boolean =>
  isPartialDateValue(day, "day") &&
  day >= "1900" &&
  day <= new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);

export const MeasuringDay = z
  .string()
  .max(10)
  .refine(isMeasuringDay, "a day since 1900 that is not in the future");

export const Measurement = z.object({
  id: Uuid,
  profileId: Uuid,
  reading: Reading,
  /** "2026-05-14" */
  measuredOn: z.string(),
  notes: z.string().max(TEXT_LIMITS.recordNote).nullable(),
  source: RecordSource,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type Measurement = z.infer<typeof Measurement>;

/** Newest day first. On one day, the one that was added last. */
export const newestFirst = (
  a: Pick<Measurement, "measuredOn" | "createdAt">,
  b: Pick<Measurement, "measuredOn" | "createdAt">,
): number =>
  compare(b.measuredOn, a.measuredOn) || Date.parse(b.createdAt) - Date.parse(a.createdAt);

const compare = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1);

/** The BMI of a weight with this height, to one decimal. Null for anything but a weight. */
export const bmiOfReading = (reading: Reading, height: TypedHeight | null): number | null =>
  height && reading.kind === "weight" ? bmiOf(height, reading.typed) : null;

/**
 * The numbers that a reading has in a drawing, the higher line first. A weight is turned into
 * `unit`, so that a list with pounds and kilograms in it makes one line.
 */
export function numbersOf(reading: Reading, unit: "kg" | "lb"): number[] {
  if (reading.kind === "weight") return [inUnit(reading.typed, unit)];
  if (reading.kind === "heart_rate") return [reading.perMinute];
  return [reading.systolic, reading.diastolic];
}
