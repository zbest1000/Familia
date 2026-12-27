// Dates in the doctor packet: as they are written in the person's country, with the month in
// words, because 03/04 is another day somewhere else. A date that is partly known stays so.

import { localeOf } from "@familia/domain";

import { offsetOf } from "../health-records/stored-date";

import type { PartialDate, VisitTimePrecision } from "@familia/domain";

const LENGTH = { year: 4, month: 7, day: 10 } as const;

export type Dates = ReturnType<typeof datesFor>;

export function datesFor(country: string | null, timezone: string | null) {
  const locale = localeOf(country);
  const zone = knownZone(timezone);
  const format = (options: Intl.DateTimeFormatOptions, timeZone: string) => {
    const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone });
    // Some countries write narrow spaces that not every reader copies as spaces.
    return (date: Date) => formatter.format(date).replace(/[\u202f\u00a0]/g, " ");
  };
  const day = format({ dateStyle: "long" }, "UTC");
  const month = format({ month: "long", year: "numeric" }, "UTC");
  const moment = format({ dateStyle: "long", timeStyle: "short" }, "UTC");
  const dayHere = format({ dateStyle: "long" }, zone);
  const momentHere = format({ dateStyle: "long", timeStyle: "short" }, zone);

  const partial = (date: NonNullable<PartialDate>): string => {
    if (date.precision === "year") return date.value;
    return (date.precision === "month" ? month : day)(new Date(date.value));
  };

  return {
    partial,
    birth: day,
    /** The day on which the person said something, where they are. */
    saidOn: (at: string) => dayHere(new Date(at)),
    /** Such as "4 March 2025 at 23:30 (UTC−05:00)": as the clock there showed it. */
    visit(time: string, precision: VisitTimePrecision): string {
      if (precision !== "time") {
        // eslint-disable-next-line security/detect-object-injection -- one of three names
        return partial({ value: time.slice(0, LENGTH[precision]), precision });
      }
      const offset = offsetOf(time);
      const there = new Date(Date.parse(time) + offset * 60_000);
      return `${moment(there)} (${utc(offset)})`;
    },
    /** Whether all of it is before today, where the person is. Something unknown is not. */
    isOver(time: string | null, precision: VisitTimePrecision, now: Date): boolean {
      if (time === null) return false;
      if (precision === "time") return Date.parse(time) < now.getTime();
      const today = new Date(now.getTime() + offsetIn(zone, now) * 60_000).toISOString();
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      const length = LENGTH[precision];
      return time.slice(0, length) < today.slice(0, length);
    },
    /** With the time zone, because a doctor may read it in another one. */
    madeOn(now: Date): string {
      const name = zone === "UTC" ? "" : `${zone}, `;
      return `${momentHere(now)} (${name}${utc(offsetIn(zone, now))})`;
    },
  };
}

/** The browser said it when they signed up, so it can be missing or unknown here. */
function knownZone(timezone: string | null): string {
  if (!timezone) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    // Not the name that it has there, which can be an old one: "Asia/Calcutta".
    return timezone;
  } catch {
    return "UTC";
  }
}

function utc(minutes: number): string {
  if (minutes === 0) return "UTC";
  const [hours, rest] = [Math.trunc(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  const twoDigits = (n: number) => String(n).padStart(2, "0");
  return `UTC${minutes < 0 ? "−" : "+"}${twoDigits(hours)}:${twoDigits(rest)}`;
}

function offsetIn(timeZone: string, at: Date): number {
  const name = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find(({ type }) => type === "timeZoneName");
  return offsetOf(name?.value ?? "");
}
