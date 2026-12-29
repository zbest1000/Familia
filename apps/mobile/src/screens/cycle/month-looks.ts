import {
  isEmptyCycleDay,
  isPeriodDay,
  isWithinDays,
  type CycleDay,
  type CycleEstimate,
} from "@familia/domain";

import type { CopyKey } from "@familia/copy";

export type Look = "period" | "estimatedPeriod" | "fertile";

/** What the calendar draws for one day. What the person entered always wins over an estimate. */
export function looksOf(
  day: string,
  entry: CycleDay | undefined,
  estimate: CycleEstimate | null,
): Look[] {
  if (entry && isPeriodDay(entry)) return ["period"];
  if (!estimate || estimate.isOver) return [];
  const isEstimated = !entry?.bleeding && isWithinDays(day, estimate.period);
  return [
    ...(isEstimated ? (["estimatedPeriod"] as const) : []),
    ...(isWithinDays(day, estimate.fertile) ? (["fertile"] as const) : []),
  ];
}

/** Whether a dot stands below the day: they wrote something, and not only what its color says. */
export const hasNote = (entry: CycleDay | undefined): boolean =>
  entry !== undefined && !(isPeriodDay(entry) && isEmptyCycleDay({ ...entry, bleeding: null }));

/** All of that in words, because nobody has to see a color to know it. */
export function marksOf(
  looks: readonly Look[],
  { isToday, hasDot, isUnsaved }: { isToday: boolean; hasDot: boolean; isUnsaved: boolean },
): CopyKey[] {
  return [
    ...(isToday ? (["cycle.mark.today"] as const) : []),
    ...looks.map((look) => `cycle.mark.${look}` as const),
    ...(hasDot ? (["phone.body.mark.entry"] as const) : []),
    ...(isUnsaved ? (["cycle.mark.unsaved"] as const) : []),
  ];
}

// Where the week does not start on Monday, by the Unicode CLDR. A browser knows it, but the
// JavaScript of a phone (Hermes) does not have `Intl.Locale`.
// prettier-ignore
const SUNDAY = [
  "AG", "AS", "BD", "BR", "BS", "BT", "BW", "BZ", "CA", "CO", "DM", "DO", "ET", "GT", "GU", "HK",
  "HN", "ID", "IL", "IN", "IS", "JM", "JP", "KE", "KH", "KR", "LA", "MH", "MM", "MO", "MT", "MX",
  "MZ", "NI", "NP", "PA", "PE", "PH", "PK", "PR", "PT", "PY", "SA", "SG", "SV", "TH", "TT", "TW",
  "UM", "US", "VE", "VI", "WS", "YE", "ZA", "ZW",
];
const SATURDAY = [
  "AF",
  "BH",
  "DJ",
  "DZ",
  "EG",
  "IQ",
  "IR",
  "JO",
  "KW",
  "LY",
  "OM",
  "QA",
  "SD",
  "SY",
];

/** The day that a week starts with in a country: 0 is Sunday, 1 is Monday. */
export function weekStartIn(country: string): number {
  if (SUNDAY.includes(country)) return 0;
  if (SATURDAY.includes(country)) return 6;
  return country === "MV" ? 5 : 1;
}

export type Place = "alone" | "first" | "middle" | "last";

/**
 * Where a day stands in the band of days beside it that look the same. A band ends with its week,
 * and with the month.
 */
export function placeOf(hasBefore: boolean, hasAfter: boolean): Place {
  if (hasBefore) return hasAfter ? "middle" : "last";
  return hasAfter ? "first" : "alone";
}
