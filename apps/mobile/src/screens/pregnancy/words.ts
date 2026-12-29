import { t } from "@familia/copy";
import { calendarDay, knownInWords, type PregnancyProgress } from "@familia/domain";

import { useLocale } from "../../lib/signed-in";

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

/** A calendar day in words, or the day of a moment where the person is. */
export function useDateInWords(): { day: (day: string) => string; dayOf: (at: string) => string } {
  const locale = useLocale();
  const day = (text: string) => knownInWords(locale, text);
  return { day, dayOf: (at) => day(calendarDay(new Date(at))) };
}
