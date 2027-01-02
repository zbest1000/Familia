// What is typed about dose times and refills on the phone. What is wrong with it and what the API
// gets is the same as on the website: `readTimes` and `readRefill` of @familia/records.

import { t } from "@familia/copy";
import {
  NO_DATE,
  partsOfDate,
  type DateParts,
  type DayRefill,
  type DoseSchedule,
  type RefillInput,
} from "@familia/domain";
import { readRefill, readTimes, refillFormOf, timesFormOf } from "@familia/records";

import { wholeDay, whyWrongDate } from "../../ui/DateField";
import { keepTime } from "../one-line";
import { clockToType, timeToShow, typedClock } from "../reminders/form";

/** The times are as they typed them, such as "8 pm". */
export type TimesValues = {
  kind: DoseSchedule["kind"] | null;
  times: string[];
  weekdays: number[];
  hours: string;
  firstDay: DateParts;
  firstTime: string;
};

export type RefillValues = {
  kind: RefillInput["kind"] | null;
  on: DateParts;
  onHand: string;
  perDose: string;
};

type Read<V, T> = { wrong: { field: keyof V & string; message: string } } | { value: T };

const partsOf = (day: string): DateParts =>
  day ? partsOfDate({ value: day, precision: "day" }) : NO_DATE;

/** `last`: the schedule that it has or had. */
export function timesValuesOf(locale: string, last: DoseSchedule | null): TimesValues {
  const { kind, times, firstDay, firstTime, ...rest } = timesFormOf(last);
  const typed = (clock: string) => (clock ? clockToType(locale, clock) : "");
  return {
    ...rest,
    kind: kind || null,
    times: times.map(typed),
    firstDay: partsOf(firstDay),
    firstTime: typed(firstTime),
  };
}

/** Why it is no whole day. `missing` if a part of it isn't there: none of them can be left out. */
const wrongDay = (value: DateParts, missing: string): string =>
  (value.year && value.month && value.day ? whyWrongDate(value) : null) ?? missing;

export function readTimesValues(
  locale: string,
  values: TimesValues,
): Read<TimesValues, DoseSchedule> {
  const read = readTimes({
    ...values,
    kind: values.kind ?? "",
    times: values.times.map((time) => typedClock(time) ?? ""),
    firstDay: wholeDay(values.firstDay) ?? "",
    firstTime: typedClock(values.firstTime) ?? "",
  });
  if ("value" in read) return read;
  const { id, message } = read.problem;
  // It is typed here, so it also says how.
  const notTime = t("en", "phone.care.time.wrong", { time: keepTime(timeToShow(locale)) });
  if (id.startsWith("time-")) return { wrong: { field: "times", message: notTime } };
  switch (id) {
    case "firstTime":
      return { wrong: { field: id, message: notTime } };
    case "firstDay":
      return { wrong: { field: id, message: wrongDay(values.firstDay, message) } };
    case "hours":
      return { wrong: { field: id, message } };
    default:
      return { wrong: { field: id.startsWith("weekday") ? "weekdays" : "kind", message } };
  }
}

export function refillValuesOf(refill: DayRefill | null): RefillValues {
  const { kind, on, ...rest } = refillFormOf(refill);
  return { ...rest, kind: kind || null, on: partsOf(on) };
}

export function readRefillValues(values: RefillValues): Read<RefillValues, RefillInput> {
  const read = readRefill({
    ...values,
    kind: values.kind ?? "",
    on: wholeDay(values.on) ?? "",
  });
  if ("value" in read) return read;
  const { id, message } = read.problem;
  if (id === "refillOn") return { wrong: { field: "on", message: wrongDay(values.on, message) } };
  return { wrong: { field: id === "onHand" || id === "perDose" ? id : "kind", message } };
}
