// Days and times in words, as in the person's country and never as "03/04", which is another day
// somewhere else. As on the website.

import { knownInWords } from "@familia/domain";

/**
 * Some phones put a narrow space before AM and PM, which some fonts lack. It is one that keeps both
 * in one line.
 */
const plainSpaces = (text: string) => text.replace(/\s/g, " ").replace(/ (?=[AP]M\b)/gi, "\u00a0");

/** The year never stands alone in the next line. */
const withYear = (text: string) => text.replace(/ (?=\d{4}\b)/, "\u00a0");

/** "2026-05-14" as "14 May 2026". */
export const dayInWords = (locale: string, day: string): string => knownInWords(locale, day);

const said = (locale: string, moment: string, how: Intl.DateTimeFormatOptions) =>
  plainSpaces(new Intl.DateTimeFormat(locale, how).format(new Date(moment)));

/** The day and the time of a moment, where the phone is. */
export const momentInWords = (locale: string, moment: string): string =>
  withYear(said(locale, moment, { dateStyle: "long", timeStyle: "short" }));

/** Only the time of it. */
export const timeInWords = (locale: string, moment: string): string =>
  said(locale, moment, { timeStyle: "short" });

/** Only the day of it. */
export const dayOfMomentInWords = (locale: string, moment: string): string =>
  withYear(said(locale, moment, { dateStyle: "long" }));

/** "08:00" or "2026-03-08T08:00", which is what a clock showed, as "8:00 AM". */
export const clockInWords = (locale: string, at: string): string =>
  said(locale, `2000-01-01T${at.slice(-5)}:00.000Z`, { timeStyle: "short", timeZone: "UTC" });
