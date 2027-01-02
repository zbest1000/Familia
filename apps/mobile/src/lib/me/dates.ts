import { knownInWords, localeOf, type PartialDate } from "@familia/domain";
import { useMemo } from "react";

import { keepTime } from "../one-line";
import { usePerson } from "../signed-in";

/** Only what is known: "2019", "March 2019" or "4 March 2019". */
export const dateInWords = (locale: string, date: NonNullable<PartialDate>): string =>
  knownInWords(locale, date.value);

/** Dates in words, as in a country. "03/04" is another day somewhere else. */
export function datesIn(country: string | null) {
  const locale = localeOf(country);
  const format = (options: Intl.DateTimeFormatOptions) => {
    const words = new Intl.DateTimeFormat(locale, options);
    return (time: string) => keepTime(words.format(new Date(time)));
  };
  return {
    locale,
    /** The day of a moment, where the phone is. */
    day: format({ dateStyle: "long" }),
    /** The same where there is little room: "28 Dec 2026". */
    shortDay: format({ dateStyle: "medium" }),
    moment: format({ dateStyle: "long", timeStyle: "short" }),
    /** With the seconds, where they tell two things apart. */
    second: format({ dateStyle: "long", timeStyle: "medium" }),
    /** A calendar day, such as "1990-03-04". */
    date: (value: string) => knownInWords(locale, value.slice(0, 10)),
  };
}

export type Dates = ReturnType<typeof datesIn>;

/** As in the country of the person. */
export function useDates(): Dates {
  const { country } = usePerson();
  return useMemo(() => datesIn(country), [country]);
}
