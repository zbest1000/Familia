// What is typed about a reminder, and what the API gets of it.

import { t } from "@familia/copy";
import {
  canBeSeen,
  DoseClock,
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

import { type FieldProblem, findProblem } from "@/lib/field";

export type ReminderForm = {
  kind: OwnReminderKind | "";
  text: string;
  when: ReminderSchedule["kind"];
  times: string[];
  minutes: string;
  from: string;
  to: string;
  weekdays: number[];
  byEmail: boolean;
};

const EMPTY: ReminderForm = {
  ...{ kind: "", text: "", when: "times", times: [""], minutes: "60", from: "09:00" },
  ...{ to: "17:00", weekdays: EVERY_WEEKDAY, byEmail: false },
};

/** `saved`: the one to change. Null for a new one. */
export function formOf(saved: Reminder | null): ReminderForm {
  const schedule = saved?.schedule;
  if (!schedule) return EMPTY;
  const { text, byEmail } = saved;
  const kind = saved.kind as OwnReminderKind;
  const shared = { kind, text: text ?? "", byEmail, weekdays: schedule.weekdays };
  if (schedule.kind === "times") {
    return { ...EMPTY, ...shared, when: "times", times: schedule.times };
  }
  const { minutes, from, to } = schedule;
  return { ...EMPTY, ...shared, when: "every", minutes: String(minutes), from, to };
}

const isClock = (text: string) => DoseClock.safeParse(text).success;

/** Null for what is no whole number. */
const wholeNumber = (typed: string): number | null => {
  const text = typed.trim();
  return /^\d{1,4}$/.test(text) ? Number(text) : null;
};

/** `id`: what the IDs of the fields begin with. */
export function readForm(
  id: string,
  form: ReminderForm,
  isOn: boolean,
): { problem: FieldProblem } | { value: ReminderInput } {
  const { kind, weekdays, byEmail, when } = form;
  const problem = (field: string, message: string) => ({
    problem: { id: `${id}-${field}`, message },
  });
  if (kind === "") return problem("kind-walk", t("en", "reminders.form.kind.needed"));
  if (kind === "own") {
    const wrong = findProblem([
      {
        ...{ id: `${id}-text`, label: t("en", "reminders.form.text"), value: form.text },
        ...{ limit: REMINDER_TEXT_LIMIT, needed: t("en", "reminders.form.text.needed") },
      },
    ]);
    if (wrong) return { problem: wrong };
    if (!canBeSeen(form.text) || hasHiddenCharacters(form.text.trim())) {
      return problem("text", t("en", "reminders.form.text.hidden"));
    }
  }
  const schedule = readSchedule();
  if ("problem" in schedule) return schedule;
  if (weekdays.length === 0) return problem("day-1", t("en", "reminders.form.days.needed"));
  const text = kind === "own" ? form.text.trim() : null;
  return { value: { kind, text, schedule: schedule.value, isOn, byEmail } };

  function readSchedule(): { problem: FieldProblem } | { value: ReminderSchedule } {
    const needed = t("en", "reminders.form.time.needed");
    if (when === "times") {
      const { times } = form;
      const wrong = times.findIndex((time) => !isClock(time));
      return wrong >= 0
        ? problem(`time-${wrong}`, needed)
        : { value: { kind: when, times, weekdays } };
    }
    const minutes = wholeNumber(form.minutes);
    const limits = { least: LEAST_MINUTES_BETWEEN, most: MOST_MINUTES_BETWEEN };
    if (minutes === null || minutes < limits.least || minutes > limits.most) {
      return problem("minutes", t("en", "reminders.form.minutes.wrong", limits));
    }
    const { from, to } = form;
    if (!isClock(from)) return problem("from", needed);
    if (!isClock(to)) return problem("to", needed);
    if (from >= to) return problem("to", t("en", "reminders.form.to.wrong"));
    return { value: { kind: when, minutes, from, to, weekdays } };
  }
}
