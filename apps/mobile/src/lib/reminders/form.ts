// What is typed about a reminder, and what the API gets of it.

import { t } from "@familia/copy";
import {
  canBeSeen,
  EVERY_WEEKDAY,
  hasHiddenCharacters,
  LEAST_MINUTES_BETWEEN,
  MOST_MINUTES_BETWEEN,
  type OwnReminderKind,
  type Reminder,
  REMINDER_TEXT_LIMIT,
  type ReminderInput,
  type ReminderSchedule,
} from "@familia/domain";

import { keepTime } from "../one-line";

import { clockInWords } from "./words";

export type ReminderValues = {
  kind: OwnReminderKind | null;
  text: string;
  when: ReminderSchedule["kind"];
  times: string[];
  minutes: string;
  from: string;
  to: string;
  weekdays: number[];
  /** Also by email. Off until they turn it on. */
  byEmail: boolean;
};

/**
 * A typed time as "08:30", or null. Takes "8:30", "8.30", "8:30 PM", "8 p.m." and "20:30", and
 * what `clockInWords` writes. An hour alone needs AM or PM: nobody knows which 8 it is.
 */
export function typedClock(typed: string): string | null {
  const text = typed.toLowerCase().replace(/\s/g, "");
  const letters = text.replace(/[^a-z]/g, "");
  if (!["", "am", "pm"].includes(letters)) return null;
  const digits = letters === "" ? text : text.slice(0, text.indexOf(letters.charAt(0)));
  const found = /^(\d{1,2})(?:[:.](\d\d))?$/.exec(digits);
  if (!found || (letters === "" && found[2] === undefined)) return null;
  // Behind the numbers comes only "am" or "a.m.".
  if (letters !== "" && !["", ".", ".."].includes(text.slice(digits.length).replace(/[a-z]/g, "")))
    return null;
  const [hour, minute] = [Number(found[1]), Number(found[2] ?? 0)];
  const isHour = letters === "" ? hour <= 23 : hour >= 1 && hour <= 12;
  if (!isHour || minute > 59) return null;
  const hours = letters === "" ? hour : (hour % 12) + (letters === "pm" ? 12 : 0);
  return [hours, minute].map((part) => String(part).padStart(2, "0")).join(":");
}

/** Whether they typed a time as we write it, but for spaces, dots and capitals: "8:30 pm". */
export function saysTheSame(typed: string, words: string): boolean {
  const plain = (text: string) =>
    [...text.toLowerCase()].filter((sign) => sign.trim() !== "" && sign !== ".").join("");
  return plain(typed) === plain(words);
}

/** As they would write it, if we can read that again. */
export function clockToType(locale: string, clock: string): string {
  // It stands in a field, where a space is a space.
  const words = clockInWords(locale, clock).replaceAll("\u00a0", " ");
  return typedClock(words) === clock ? words : clock;
}

/** Of the evening, because it shows how this phone tells it from the morning: "8:30 PM" or "20:30". */
export const timeToShow = (locale: string): string => clockToType(locale, "20:30");

/** The form for a saved reminder, or null for a new one. */
export function valuesOf(locale: string, saved: Reminder | null): ReminderValues {
  const clock = (time: string) => clockToType(locale, time);
  const empty: ReminderValues = {
    kind: null,
    text: "",
    when: "times",
    times: [""],
    minutes: "60",
    from: clock("09:00"),
    to: clock("17:00"),
    weekdays: EVERY_WEEKDAY,
    byEmail: false,
  };
  const schedule = saved?.schedule;
  if (!schedule) return empty;
  const kind = saved.kind as OwnReminderKind;
  const { byEmail } = saved;
  const { weekdays } = schedule;
  const shared = { ...empty, kind, text: saved.text ?? "", weekdays, byEmail };
  if (schedule.kind === "times") return { ...shared, times: schedule.times.map(clock) };
  const { minutes, from, to } = schedule;
  return { ...shared, when: "every", minutes: String(minutes), from: clock(from), to: clock(to) };
}

export type Wrong = { field: keyof ReminderValues; message: string };

/** What the API gets, or the first thing that is wrong. Whether it is on is not part of the form. */
export function readValues(
  locale: string,
  values: ReminderValues,
): { wrong: Wrong } | { value: Omit<ReminderInput, "isOn"> } {
  const { kind, weekdays, byEmail } = values;
  const wrong = (field: Wrong["field"], message: string) => ({ wrong: { field, message } });
  if (kind === null) return wrong("kind", t("en", "reminders.form.kind.needed"));
  const text = values.text.trim();
  if (kind === "own") {
    if (!text) return wrong("text", t("en", "reminders.form.text.needed"));
    if (text.length > REMINDER_TEXT_LIMIT) {
      const label = t("en", "reminders.form.text");
      const { length } = text;
      return wrong("text", t("en", "form.tooLong", { label, limit: REMINDER_TEXT_LIMIT, length }));
    }
    if (!canBeSeen(text) || hasHiddenCharacters(text)) {
      return wrong("text", t("en", "reminders.form.text.hidden"));
    }
  }
  const schedule = readSchedule(locale, values);
  if ("wrong" in schedule) return schedule;
  if (weekdays.length === 0) return wrong("weekdays", t("en", "reminders.form.days.needed"));
  return { value: { kind, text: kind === "own" ? text : null, schedule: schedule.value, byEmail } };
}

function readSchedule(
  locale: string,
  values: ReminderValues,
): { wrong: Wrong } | { value: ReminderSchedule } {
  const wrong = (field: Wrong["field"], message: string) => ({ wrong: { field, message } });
  const notTime = t("en", "phone.care.time.wrong", { time: keepTime(timeToShow(locale)) });
  const { when, weekdays } = values;
  if (when === "times") {
    const times = values.times.map(typedClock).filter((time) => time !== null);
    // The screen says it at each one that is wrong.
    if (times.length < values.times.length) return wrong("times", notTime);
    return { value: { kind: when, times, weekdays } };
  }
  const typed = values.minutes.trim();
  const minutes = /^\d{1,4}$/.test(typed) ? Number(typed) : 0;
  const limits = { least: LEAST_MINUTES_BETWEEN, most: MOST_MINUTES_BETWEEN };
  if (minutes < limits.least || minutes > limits.most) {
    return wrong("minutes", t("en", "reminders.form.minutes.wrong", limits));
  }
  const [from, to] = [typedClock(values.from), typedClock(values.to)];
  if (from === null) return wrong("from", notTime);
  if (to === null) return wrong("to", notTime);
  if (from >= to) return wrong("to", t("en", "reminders.form.to.wrong"));
  return { value: { kind: when, minutes, from, to, weekdays } };
}
