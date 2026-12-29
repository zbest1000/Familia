import { t } from "@familia/copy";
import { EVERY_WEEKDAY, type Reminder, type ReminderSchedule } from "@familia/domain";

import { clockInWords, dayInWords, weekdayInWords } from "@/lib/doses/words";

const listOf = (locale: string, all: string[]): string =>
  new Intl.ListFormat(locale, { type: "conjunction" }).format(all);

export const nameOf = ({ kind, text }: Pick<Reminder, "kind" | "text">): string =>
  text ?? t("en", `reminders.kind.${kind}`);

export function scheduleInWords(locale: string, schedule: ReminderSchedule): string {
  const { weekdays } = schedule;
  const isDaily = weekdays.length === EVERY_WEEKDAY.length;
  const days = listOf(
    locale,
    weekdays.map((weekday) => weekdayInWords(locale, weekday)),
  );
  const clock = (time: string) => clockInWords(locale, time);
  if (schedule.kind === "times") {
    const times = listOf(locale, schedule.times.map(clock));
    return t("en", isDaily ? "reminders.everyDay" : "reminders.someDays", { days, times });
  }
  const every = { minutes: schedule.minutes, from: clock(schedule.from), to: clock(schedule.to) };
  const text = isDaily ? "reminders.everyDay.every" : "reminders.someDays.every";
  return t("en", text, { days, ...every });
}

/** The day and the clock where the reminders are, which can be another place than the browser. */
export function nextInWords(locale: string, { local }: { local: string }): string {
  const date = dayInWords(locale, local.slice(0, 10));
  return t("en", "date.at", { date, time: clockInWords(locale, local) });
}
