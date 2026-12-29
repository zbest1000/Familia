// Measurements in words, as on the website. Nothing says what a value means.

import { t } from "@familia/copy";

import type { MeasurementKind, Reading, TypedHeight } from "@familia/domain";

export const KINDS: MeasurementKind[] = ["weight", "blood_pressure", "heart_rate"];

/** As it was typed, or with two decimals if it came from elsewhere with more. */
export const plain = (value: number): string => String(Number(value.toFixed(2)));

/** "70 kg", "121 over 79 mmHg" or "61 beats a minute". */
export function valueInWords(reading: Reading): string {
  if (reading.kind === "weight") {
    const { value, unit } = reading.typed;
    return t("en", `measurements.value.${unit}`, { value: plain(value) });
  }
  if (reading.kind === "heart_rate") {
    return t("en", "measurements.value.heart_rate", { value: reading.perMinute });
  }
  const { systolic, diastolic } = reading;
  return t("en", "measurements.value.blood_pressure", { systolic, diastolic });
}

/** "180 cm" or "5 ft 11 in", as it was typed. */
export function heightInWords({ value, unit }: TypedHeight): string {
  // With one decimal if it came from elsewhere with more than anyone types.
  const short = Number(value.toFixed(2)) === value ? value : Number(value.toFixed(1));
  if (unit === "cm") return t("en", "health.height.cmValue", { value: short });
  const feet = Math.floor(short / 12);
  return t("en", "health.height.inValue", { feet, inches: plain(short - feet * 12) });
}
