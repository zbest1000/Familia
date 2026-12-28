import { t } from "@familia/copy";

import { dateInWords } from "@/lib/records/dates";

import type { MeasurementKind, Reading } from "@familia/domain";

export const KINDS: MeasurementKind[] = ["weight", "blood_pressure", "heart_rate"];

export const LIST = "/records/measurements" as const;
export const NEW = "/records/measurements/new" as const;
export const editPage = (id: string) => `/records/measurements/${id}/edit` as const;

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

export const dayInWords = (locale: string, day: string): string =>
  dateInWords(locale, { value: day, precision: "day" });
