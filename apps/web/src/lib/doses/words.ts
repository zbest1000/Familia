// Dose times and refills in words, as in the person's country.

import { type CopyKey, doseOf, t } from "@familia/copy";
import {
  type DayMedication,
  type DayRefill,
  dayOfDose,
  type DoseMedication,
  type DoseSchedule,
  EVERY_WEEKDAY,
  isSensitive,
  REFILL_SOON_DAYS,
} from "@familia/domain";

import { dateInWords } from "@/lib/records/dates";

/** Where the browser is, such as "America/New_York". */
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** "08:00" or "2026-03-08T08:00" as "8:00 AM". */
export function clockInWords(locale: string, at: string): string {
  const moment = new Date(`2000-01-01T${at.slice(-5)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  // Some browsers put a narrow space before AM and PM, which some fonts lack.
  return format.format(moment).replace(/\s/g, " ");
}

export const dayInWords = (locale: string, day: string): string =>
  dateInWords(locale, { value: day, precision: "day" });

/** From 1 for Monday. January 1, 2024 was one. */
export const weekdayInWords = (locale: string, weekday: number): string =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, weekday)),
  );

const listOf = (locale: string, all: string[]): string =>
  new Intl.ListFormat(locale, { type: "conjunction" }).format(all);

export function scheduleInWords(locale: string, schedule: DoseSchedule | null): string {
  if (!schedule) return t("en", "doses.noTimes");
  if (schedule.kind === "as_needed") return t("en", "doses.asNeeded");
  if (schedule.kind === "times") {
    const { weekdays } = schedule;
    const times = listOf(
      locale,
      schedule.times.map((time) => clockInWords(locale, time)),
    );
    if (weekdays.length === EVERY_WEEKDAY.length) return t("en", "doses.everyDay", { times });
    const days = listOf(
      locale,
      weekdays.map((weekday) => weekdayInWords(locale, weekday)),
    );
    return t("en", "doses.someDays", { days, times });
  }
  const { everyHours: hours, first: at } = schedule;
  const date = dayInWords(locale, dayOfDose(at));
  const first = t("en", "date.at", { date, time: clockInWords(locale, at) });
  return hours === 1
    ? t("en", "doses.everyHour", { first })
    : t("en", "doses.everyHours", { hours, first });
}

/** Also once the day is over: they still need it. */
export const needsRefillSoon = ({ isCurrent, refill }: DayMedication): boolean =>
  isCurrent && refill !== null && refill.daysLeft !== null && refill.daysLeft <= REFILL_SOON_DAYS;

export function refillInWords(locale: string, refill: DayRefill): string {
  const { refillOn, daysLeft: days, left } = refill;
  const number = left === null ? "" : new Intl.NumberFormat(locale).format(left);
  if (refillOn === null || days === null) return t("en", "doses.refill.left", { left: number });
  const date = dayInWords(locale, refillOn);
  const say = (one: CopyKey) => t("en", one, { date, days, left: number });
  if (left === null) {
    if (days < 0) return say("doses.refill.over");
    if (days === 0) return say("doses.refill.today");
    return say(days === 1 ? "doses.refill.day" : "doses.refill.days");
  }
  if (days < 0) return say("doses.refill.leftAndOver");
  if (days === 0) return say("doses.refill.leftAndToday");
  return say(days === 1 ? "doses.refill.leftAndDay" : "doses.refill.leftAndDays");
}

/**
 * What a list says of a medication. Of a sensitive one only that it is one, and the day it was
 * added, so that several can be told apart. Its own pages say more.
 */
export function shownIn(
  medication: DoseMedication & Partial<DayMedication>,
  day: (moment: string) => string,
): { name: string; about: string | null; label: string } {
  if (isSensitive(medication)) {
    const name = t("en", "medications.sensitive");
    const about = t("en", "doses.addedOn", { date: day(medication.createdAt) });
    return { name, about, label: `${name}, ${about}` };
  }
  const { name, doseText = null, doseValue = null, doseUnit = null, route = null } = medication;
  return { name, about: doseOf({ doseText, doseValue, doseUnit, route }), label: name };
}
