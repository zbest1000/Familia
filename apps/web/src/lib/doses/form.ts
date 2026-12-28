// What is typed about dose times and refills, and what the API gets of it.

import { t } from "@familia/copy";
import {
  dayOfDose,
  type DayRefill,
  DoseClock,
  DoseDay,
  type DoseSchedule,
  EVERY_WEEKDAY,
  MOST_HOURS_BETWEEN,
  RefillInput,
} from "@familia/domain";

import type { FieldProblem } from "@/lib/field";

export type TimesForm = {
  kind: DoseSchedule["kind"] | "";
  times: string[];
  weekdays: number[];
  hours: string;
  firstDay: string;
  firstTime: string;
};

/** `last`: the schedule they have or had. */
export function timesFormOf(last: DoseSchedule | null): TimesForm {
  const empty = { times: [""], weekdays: EVERY_WEEKDAY, hours: "", firstDay: "", firstTime: "" };
  if (!last) return { ...empty, kind: "" };
  if (last.kind === "as_needed") return { ...empty, kind: last.kind };
  if (last.kind === "times") return { ...empty, ...last };
  const { kind, everyHours, first } = last;
  const at = { firstDay: dayOfDose(first), firstTime: first.slice(-5) };
  return { ...empty, kind, hours: String(everyHours), ...at };
}

type Read<T> = { problem: FieldProblem } | { value: T };

const isClock = (text: string) => DoseClock.safeParse(text).success;
const isDay = (text: string) => DoseDay.safeParse(text).success;

export function readTimes(form: TimesForm): Read<DoseSchedule> {
  const { kind, times, weekdays, hours, firstDay, firstTime } = form;
  if (kind === "") {
    return { problem: { id: "kind-times", message: t("en", "doses.set.kind.needed") } };
  }
  if (kind === "as_needed") return { value: { kind } };
  const timeNeeded = t("en", "doses.set.time.needed");
  if (kind === "times") {
    const wrong = times.findIndex((time) => !isClock(time));
    if (wrong >= 0) return { problem: { id: `time-${wrong}`, message: timeNeeded } };
    if (weekdays.length === 0) {
      return { problem: { id: "weekday-1", message: t("en", "doses.set.days.needed") } };
    }
    return { value: { kind, times, weekdays } };
  }
  const everyHours = Number(hours.trim() || Number.NaN);
  if (!Number.isInteger(everyHours) || everyHours < 1 || everyHours > MOST_HOURS_BETWEEN) {
    const message = t("en", "doses.set.hours.wrong", { most: MOST_HOURS_BETWEEN });
    return { problem: { id: "hours", message } };
  }
  if (!isDay(firstDay)) {
    return { problem: { id: "firstDay", message: t("en", "doses.set.firstDay.needed") } };
  }
  if (!isClock(firstTime)) return { problem: { id: "firstTime", message: timeNeeded } };
  return { value: { kind, everyHours, first: `${firstDay}T${firstTime}` } };
}

export type RefillForm = {
  kind: RefillInput["kind"] | "";
  on: string;
  onHand: string;
  perDose: string;
};

/** How many there were when they counted is over: the form begins with what is left now. */
export function refillFormOf(refill: DayRefill | null): RefillForm {
  const empty = { on: "", onHand: "", perDose: "" };
  if (!refill) return { ...empty, kind: "" };
  if (refill.kind === "date") return { ...empty, kind: "date", on: refill.on };
  const { onHand, perDose, left } = refill;
  return { ...empty, kind: "amount", onHand: String(left ?? onHand), perDose: String(perDose) };
}

/** "0.5" and "0,5". Not "1,000", which is one here and a thousand there. */
const numberOf = (text: string): number =>
  /^\d{1,6}(?:\.\d{1,3}|,\d{1,2})?$/.test(text.trim())
    ? Number(text.trim().replace(",", "."))
    : Number.NaN;

export function readRefill({ kind, on, onHand, perDose }: RefillForm): Read<RefillInput> {
  if (kind === "") {
    return { problem: { id: "refill-date", message: t("en", "doses.set.refill.kind.needed") } };
  }
  if (kind === "date") {
    if (isDay(on)) return { value: { kind, on } };
    return { problem: { id: "refillOn", message: t("en", "doses.set.refill.on.needed") } };
  }
  const number = t("en", "doses.set.refill.number");
  const value = { kind, onHand: numberOf(onHand), perDose: numberOf(perDose) };
  const found = RefillInput.safeParse(value);
  if (found.success) return { value };
  if (found.error.issues[0]?.path[0] === "onHand") {
    return { problem: { id: "onHand", message: number } };
  }
  const isZero = value.perDose === 0;
  const message = isZero ? t("en", "doses.set.refill.perDose.wrong") : number;
  return { problem: { id: "perDose", message } };
}
