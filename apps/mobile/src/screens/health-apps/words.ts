import { t } from "@familia/copy";
import { knownInWords, type DayNumber, type HealthApp, type Reading } from "@familia/domain";

import type { HealthSync } from "../../lib/health-sync";

/** The name that the person knows: "Apple Health" or "Health Connect". */
export const nameOf = ({ source }: HealthSync): string => t("en", `healthApps.${source.app}`);

type Numbers = Partial<Record<DayNumber["metric"], number>>;

/** All numbers of one day from one app together, in the order in which they come. */
export function byDay(days: DayNumber[]): { day: string; app: HealthApp; numbers: Numbers }[] {
  const all = new Map<string, { day: string; app: HealthApp; numbers: Numbers }>();
  for (const { day, source, metric, value } of days) {
    const key = `${day} ${source}`;
    const one = all.get(key) ?? { day, app: source, numbers: {} };
    all.set(key, { ...one, numbers: { ...one.numbers, [metric]: value } });
  }
  return [...all.values()];
}

/** What stands on one line: the name at the left, and what the phone has at the right. */
type Line = { name: string; value: string };

function between(
  locale: string,
  type: "heart_rate" | "oxygen",
  low: number | undefined,
  high: number | undefined,
): Line[] {
  if (low === undefined || high === undefined) return [];
  const said = (value: number) => value.toLocaleString(locale);
  const key = type === "oxygen" ? "phone.care.oxygen" : "phone.care.heartRate";
  const value =
    low === high
      ? t("en", `${key}.one`, { value: said(low) })
      : t("en", key, { low: said(low), high: said(high) });
  return [{ name: t("en", `healthApps.type.${type}`), value }];
}

export function numbersInWords(locale: string, numbers: Numbers): Line[] {
  const { steps, sleep_minutes: slept } = numbers;
  return [
    ...(steps === undefined
      ? []
      : [{ name: t("en", "healthApps.type.steps"), value: steps.toLocaleString(locale) }]),
    ...(slept === undefined
      ? []
      : [
          {
            name: t("en", "phone.care.asleep"),
            value: t("en", "phone.care.asleep.value", {
              hours: Math.floor(slept / 60),
              minutes: Math.round(slept % 60),
            }),
          },
        ]),
    ...between(locale, "heart_rate", numbers.heart_rate_low, numbers.heart_rate_high),
    ...between(locale, "oxygen", numbers.spo2_low, numbers.spo2_high),
  ];
}

export function readingInWords(locale: string, reading: Reading): string {
  if (reading.kind === "weight") {
    const { value, unit } = reading.typed;
    return t("en", `measurements.value.${unit}`, { value: value.toLocaleString(locale) });
  }
  if (reading.kind === "heart_rate") {
    return t("en", "measurements.value.heart_rate", { value: reading.perMinute });
  }
  const { systolic, diastolic } = reading;
  return t("en", "measurements.value.blood_pressure", { systolic, diastolic });
}

export const dayInWords = (locale: string, day: string): string => knownInWords(locale, day);
