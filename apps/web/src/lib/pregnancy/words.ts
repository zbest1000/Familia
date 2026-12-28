import { t } from "@familia/copy";

import type { PregnancyProgress } from "@familia/domain";

/** "12 weeks and 3 days" */
export function progressInWords({ weeks, days }: PregnancyProgress): string {
  if (weeks === 0) return t("en", "pregnancy.weeks.none");
  const whole =
    weeks === 1
      ? t("en", "pregnancy.weeks.one")
      : t("en", "pregnancy.weeks.many", { count: weeks });
  if (days === 0) return whole;
  return days === 1
    ? t("en", "pregnancy.weeks.andOneDay", { weeks: whole })
    : t("en", "pregnancy.weeks.andDays", { weeks: whole, count: days });
}

/** A calendar day as a moment for `useDates`: at noon, where the browser is. */
export const noonOf = (day: string): string => `${day}T12:00:00`;
