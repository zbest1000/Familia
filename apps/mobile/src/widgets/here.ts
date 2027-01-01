import { localeOf } from "@familia/domain";

import { zoneHere } from "../lib/reminders/phone";

/** What a widget needs to know of the phone. It is asked anew for each drawing. */
export type Here = { now: Date; zone: string; locale: string };

/** The country in the settings of the phone, such as "US" in "en-Latn-US". */
const countryIn = (locale: string): string | null =>
  locale
    .split("-")
    .slice(1)
    .find((part) => part.length === 2)
    ?.toUpperCase() ?? null;

/**
 * Times are written as in the country that the phone is set to. The one of the person is not in what
 * the app saves for the widgets.
 */
export const here = (): Here => ({
  now: new Date(),
  zone: zoneHere(),
  locale: localeOf(countryIn(Intl.DateTimeFormat().resolvedOptions().locale)),
});
