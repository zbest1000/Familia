// Reminders in words, as on the website (apps/web/src/lib/reminders/words.ts).

import { t } from "@familia/copy";
import {
  EVERY_WEEKDAY,
  knownInWords,
  type Reminder,
  type ReminderMoment,
  type ReminderSchedule,
} from "@familia/domain";

/** "08:00" or "2026-03-08T08:00" as "8:00 AM". */
export function clockInWords(locale: string, at: string): string {
  const moment = new Date(`2000-01-01T${at.slice(-5)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  return format.format(moment).replace(/\s/g, " ");
}

/** From 1 for Monday. January 1, 2024 was one. */
export const weekdayInWords = (locale: string, weekday: number): string =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, weekday)),
  );

/** The phone has no `Intl.ListFormat`: Hermes, which runs the app, comes without it. */
function listOf(all: string[]): string {
  const last = all.at(-1) ?? "";
  if (all.length < 2) return last;
  return t("en", "reminders.phone.and", { first: all.slice(0, -1).join(", "), last });
}

export const nameOf = ({ kind, text }: Pick<Reminder, "kind" | "text">): string =>
  text ?? t("en", `reminders.kind.${kind}`);

export function scheduleInWords(locale: string, schedule: ReminderSchedule): string {
  const { weekdays } = schedule;
  const isDaily = weekdays.length === EVERY_WEEKDAY.length;
  const days = listOf(weekdays.map((weekday) => weekdayInWords(locale, weekday)));
  const clock = (time: string) => clockInWords(locale, time);
  if (schedule.kind === "times") {
    const times = listOf(schedule.times.map(clock));
    return t("en", isDaily ? "reminders.everyDay" : "reminders.someDays", { days, times });
  }
  const every = { minutes: schedule.minutes, from: clock(schedule.from), to: clock(schedule.to) };
  return t("en", isDaily ? "reminders.everyDay.every" : "reminders.someDays.every", {
    days,
    ...every,
  });
}

export function momentInWords(locale: string, { local }: Pick<ReminderMoment, "local">): string {
  const date = knownInWords(locale, local.slice(0, 10));
  return t("en", "date.at", { date, time: clockInWords(locale, local) });
}
