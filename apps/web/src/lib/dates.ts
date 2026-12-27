"use client";

import { localeOf } from "@familia/domain";
import { useMemo } from "react";

import { useSession } from "@/lib/session";

/**
 * Dates in words, as in the person's country, and never as the browser would write them:
 * "03/04" is another day somewhere else.
 */
export function useDates() {
  const { user } = useSession();
  return useMemo(() => {
    const locale = localeOf(user.country);
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
    const moment = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
    const second = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "medium" });
    const hour = new Intl.DateTimeFormat(locale, { hour: "numeric" });
    return {
      locale,
      /** Whether the clock there has AM and PM. */
      hasHalves: hour.resolvedOptions().hour12 === true,
      /** The day of a moment, where the browser is. */
      day: (time: string) => day.format(new Date(time)),
      /** The day and the time of it. */
      moment: (time: string) => moment.format(new Date(time)),
      /** With the seconds, where they tell two things apart. */
      second: (time: string) => second.format(new Date(time)),
    };
  }, [user.country]);
}
