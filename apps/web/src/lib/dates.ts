"use client";

import { useMemo } from "react";

import { useSession } from "@/lib/session";

/** Used where the country has no English of its own: day, month, year, and 24 hours. */
const ELSEWHERE = "en-GB";

/** How dates are written in English in a country. */
export function localeOf(country: string | null): string {
  if (!country) return ELSEWHERE;
  const wanted = `en-${country}`;
  return new Intl.DateTimeFormat(wanted).resolvedOptions().locale === wanted ? wanted : ELSEWHERE;
}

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
