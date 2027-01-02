// Measurements in words. Nothing says what a value means.

import { t } from "@familia/copy";

import { dateInWords } from "./dates.js";
import { plain } from "./sharing.js";

import type { Reading } from "@familia/domain";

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

export const dayInWords = (locale: string, day: string): string =>
  dateInWords(locale, { value: day, precision: "day" });
