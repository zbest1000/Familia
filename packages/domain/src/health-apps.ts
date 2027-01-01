// What the phone app brings in from Apple Health or Health Connect, if the person lets it. No
// text or limit here says what a number means.

import { Uuid } from "./common.js";
import { Measurement, MeasuringDay, TypedReading } from "./measurement.js";
import { z } from "./zod.js";

export const HealthApp = z.enum(["apple_health", "google_health_connect"]);
export type HealthApp = z.infer<typeof HealthApp>;

/** One number for a whole day. The lowest and the highest are of what was measured on it. */
export const DayMetric = z.enum([
  "steps",
  "sleep_minutes",
  "heart_rate_low",
  "heart_rate_high",
  "spo2_low",
  "spo2_high",
]);
export type DayMetric = z.infer<typeof DayMetric>;

export const DayNumber = z.object({
  source: HealthApp,
  metric: DayMetric,
  value: z.number(),
  /** "2026-05-14", where the person was. A night belongs to the day on which they woke up. */
  day: z.string(),
});
export type DayNumber = z.infer<typeof DayNumber>;

/** `id` is the one that the health app gave it. With it, the same one is never saved twice. */
export const ImportedMeasurement = z.object({
  id: Uuid,
  reading: TypedReading,
  measuredOn: MeasuringDay,
});
export type ImportedMeasurement = z.infer<typeof ImportedMeasurement>;

export const BroughtIn = z.object({
  /** Of the last 31 days that have any, the newest first. */
  days: z.array(DayNumber),
  /** The newest ones. All of them are among the measurements. */
  measurements: z.array(Measurement),
});
export type BroughtIn = z.infer<typeof BroughtIn>;
