import { isPeriodDay, isWithinDays, type CycleDay, type CycleEstimate } from "@familia/domain";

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

/** All of that in words, because nobody has to see a color to know it. */
export function marksOf(
  looks: readonly Look[],
  { isToday, hasEntry, isUnsaved }: { isToday: boolean; hasEntry: boolean; isUnsaved: boolean },
): CopyKey[] {
  return [
    ...(isToday ? (["cycle.mark.today"] as const) : []),
    ...looks.map((look) => `cycle.mark.${look}` as const),
    ...(hasEntry && !looks.includes("period") ? (["cycle.mark.entry"] as const) : []),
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

/**
 * Whether seven days fit beside each other: each wide enough to press, and with room for its
 * number in the size of text that the person chose. A day is 2 points narrower than its column,
 * because of the gap between the days.
 */
export const fitsGrid = (width: number, fontScale: number): boolean =>
  width / 7 - 2 >= Math.max(44, 20 * fontScale + 4);
