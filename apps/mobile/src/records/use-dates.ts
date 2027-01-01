import { useMemo } from "react";

import { keepTime } from "../lib/one-line";
import { useLocale } from "../lib/signed-in";

/** Dates in words, as in the person's country. */
export function useDates() {
  const locale = useLocale();
  return useMemo(() => {
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
    const moment = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
    const hour = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" });
    return {
      locale,
      /** Whether the clock there has AM and PM. Asked by example: not every phone says it. */
      hasHalves: !hour.format(new Date("2000-01-01T13:00:00.000Z")).includes("13"),
      /** The day of a moment, where the phone is. */
      day: (time: string) => day.format(new Date(time)),
      /** The day and the time of it. */
      moment: (time: string) => keepTime(moment.format(new Date(time))),
    };
  }, [locale]);
}
