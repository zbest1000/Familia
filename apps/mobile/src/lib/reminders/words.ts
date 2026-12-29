// Reminders in words, as on the website (apps/web/src/lib/reminders/words.ts).

import { t } from "@familia/copy";
import {
  EVERY_WEEKDAY,
  type Reminder,
  type ReminderMoment,
  type ReminderSchedule,
} from "@familia/domain";

import { keepTime } from "../one-line";

/** "08:00" or "2026-03-08T08:00" as "8:00 AM". */
export function clockInWords(locale: string, at: string): string {
  const moment = new Date(`2000-01-01T${at.slice(-5)}:00.000Z`);
  const format = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  return keepTime(format.format(moment));
}

/** From 1 for Monday. January 1, 2024 was one. */
export const weekdayInWords = (
  locale: string,
  day: number,
  weekday: "long" | "short" = "long",
): string =>
  new Intl.DateTimeFormat(locale, { weekday, timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, day)),
  );

/** The phone has no `Intl.ListFormat`: Hermes, which runs the app, comes without it. */
export function listOf(all: string[]): string {
  const last = all.at(-1) ?? "";
  if (all.length < 2) return last;
  return t("en", "reminders.phone.and", { first: all.slice(0, -1).join(", "), last });
}

export const nameOf = ({ kind, text }: Pick<Reminder, "kind" | "text">): string =>
  text ?? t("en", `reminders.kind.${kind}`);

const isDaily = ({ weekdays }: ReminderSchedule) => weekdays.length === EVERY_WEEKDAY.length;
const isMondayToFriday = ({ weekdays }: ReminderSchedule) => weekdays.join() === "1,2,3,4,5";

/** "Every 90 minutes", and nobody has to work out that 120 of them are 2 hours. */
function everyInWords(minutes: number): string {
  if (minutes === 60) return t("en", "phone.care.everyHour");
  return minutes % 60 === 0
    ? t("en", "phone.care.everyHours", { hours: minutes / 60 })
    : t("en", "phone.care.everyMinutes", { minutes });
}

/** All of it in one line, with the full names of the days, for a screen reader. */
export function scheduleInWords(locale: string, schedule: ReminderSchedule): string {
  const all = isDaily(schedule);
  const days = isMondayToFriday(schedule)
    ? t("en", "phone.care.weekdays")
    : listOf(schedule.weekdays.map((weekday) => weekdayInWords(locale, weekday)));
  const clock = (time: string) => clockInWords(locale, time);
  if (schedule.kind === "times") {
    const times = listOf(schedule.times.map(clock));
    return t("en", all ? "reminders.everyDay" : "reminders.someDays", { days, times });
  }
  return t("en", "phone.care.schedule.every", {
    days: all ? t("en", "phone.care.everyDay.alone") : days,
    every: everyInWords(schedule.minutes),
    from: clock(schedule.from),
    to: clock(schedule.to),
  });
}

/** Only the time of it, which is what they look for in the list, and the days, as short as can be. */
export function timeAndDays(
  locale: string,
  schedule: ReminderSchedule,
): { time: string; days: string } {
  const some = isMondayToFriday(schedule)
    ? t("en", "phone.care.weekdays")
    : listOf(schedule.weekdays.map((weekday) => weekdayInWords(locale, weekday, "short")));
  if (schedule.kind === "times") {
    const time = listOf(schedule.times.map((one) => clockInWords(locale, one)));
    return { time, days: isDaily(schedule) ? t("en", "phone.care.everyDay.alone") : some };
  }
  return {
    time: everyInWords(schedule.minutes),
    days: t("en", "phone.care.between", {
      from: clockInWords(locale, schedule.from),
      to: clockInWords(locale, schedule.to),
      days: isDaily(schedule) ? t("en", "phone.care.everyDay") : some,
    }),
  };
}

/** "Next: Today at 08:00". `dayInWords` is from `useDayInWords`. */
export const nextInWords = (
  locale: string,
  dayInWords: (day: string) => string,
  { local }: Pick<ReminderMoment, "local">,
): string =>
  t("en", "phone.care.next", {
    day: dayInWords(local.slice(0, 10)),
    time: clockInWords(locale, local),
  });
