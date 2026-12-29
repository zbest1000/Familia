// Dose times and refills in words, as on the website.

import { doseOf, t, type CopyKey } from "@familia/copy";
import {
  dayOfDose,
  EVERY_WEEKDAY,
  isSensitive,
  type DayDose,
  type DayMedication,
  type DayRefill,
  type DoseMedication,
  type DoseSchedule,
} from "@familia/domain";

import { countMarked, dueDoses } from "../../lib/home-day";
import { clockInWords, dayInWords, dayOfMomentInWords } from "../daily/words";

/** Where the phone is, such as "America/New_York". */
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** From 1 for Monday. January 1, 2024 was one. */
const weekdayInWords = (locale: string, weekday: number): string =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, weekday)),
  );

/** With commas only: the JavaScript of the phone has no `Intl.ListFormat` as browsers do. */
const listOf = (all: string[]): string => all.join(", ");

export function scheduleInWords(locale: string, schedule: DoseSchedule | null): string {
  if (!schedule) return t("en", "doses.noTimes");
  if (schedule.kind === "as_needed") return t("en", "doses.asNeeded");
  if (schedule.kind === "times") {
    const { weekdays } = schedule;
    const times = listOf(schedule.times.map((time) => clockInWords(locale, time)));
    if (weekdays.length === EVERY_WEEKDAY.length) return t("en", "doses.everyDay", { times });
    const days = listOf(weekdays.map((weekday) => weekdayInWords(locale, weekday)));
    return t("en", "doses.someDays", { days, times });
  }
  const { everyHours: hours, first: at } = schedule;
  const date = dayInWords(locale, dayOfDose(at));
  const first = t("en", "date.at", { date, time: clockInWords(locale, at) });
  return hours === 1
    ? t("en", "doses.everyHour", { first })
    : t("en", "doses.everyHours", { hours, first });
}

/** Such as "1 of 4 marked", for those that have a time. Never a score: skipped counts as marked. */
export function markedInWords(doses: DayDose[]): string | undefined {
  const due = dueDoses(doses);
  if (due.length === 0) return undefined;
  return t("en", "phone.day.marked", { count: countMarked(due), all: due.length });
}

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
 * added, so that several can be told apart.
 */
export function shownIn(
  medication: DoseMedication & Partial<DayMedication>,
  locale: string,
): { name: string; about: string | null; label: string } {
  if (isSensitive(medication)) {
    const name = t("en", "medications.sensitive");
    // The year never stands alone in the next line.
    const date = dayOfMomentInWords(locale, medication.createdAt).replace(/ (?=\d{4}$)/, "\u00a0");
    const about = t("en", "doses.addedOn", { date });
    return { name, about, label: `${name}, ${about}` };
  }
  const { name, doseText = null, doseValue = null, doseUnit = null, route = null } = medication;
  return { name, about: doseOf({ doseText, doseValue, doseUnit, route }), label: name };
}
