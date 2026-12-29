import { addDays, daysBetween } from "./days.js";
import { z } from "./zod.js";

import type { PartialDate, SensitivityTier, Uuid } from "./common.js";

// When each medication is taken, what was marked, and when to refill it.
//
// Dose times are what the clock on the wall shows, without a time zone: "2026-03-08T08:00".
// So a dose at 8 stays at 8 when the clocks change, and when the person travels.

/** "08:00", on a clock with 24 hours. */
export const DoseClock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const DAY_LENGTH = 10;
const asUtc = (local: string) => Date.parse(`${local}:00.000Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 16);

const isWallTime = (text: string) => {
  if (!/^(19|20|21)\d\d-\d\d-\d\dT\d\d:\d\d$/.test(text)) return false;
  const ms = asUtc(text);
  // A day that does not exist comes back as another one.
  return !Number.isNaN(ms) && fromUtc(ms) === text;
};
/** "2026-03-08T08:00": a day and the time that the clock shows. */
export const DoseTime = z.string().refine(isWallTime, "not a day and a time");
export const DoseDay = z
  .string()
  .refine((day) => day.length === DAY_LENGTH && isWallTime(`${day}T00:00`), "not a day");

export const MOST_DOSE_TIMES = 12;
/** Four weeks: some are taken once a month. */
export const MOST_HOURS_BETWEEN = 672;

/** The days of the week, from 1 for Monday to 7 for Sunday. */
export const EVERY_WEEKDAY = [1, 2, 3, 4, 5, 6, 7];

const inOrder = <T extends string | number>(all: T[]): T[] =>
  [...new Set(all)].sort((a, b) => (a < b ? -1 : 1));

export const DoseSchedule = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("times"),
    times: z.array(DoseClock).min(1).max(MOST_DOSE_TIMES).transform(inOrder),
    weekdays: z.array(z.int().min(1).max(7)).min(1).max(7).transform(inOrder),
  }),
  z.strictObject({
    kind: z.literal("interval"),
    everyHours: z.int().min(1).max(MOST_HOURS_BETWEEN),
    /** All others are counted from this one. */
    first: DoseTime,
  }),
  z.strictObject({ kind: z.literal("as_needed") }),
]);
export type DoseSchedule = z.infer<typeof DoseSchedule>;

/** How many are left: pills, puffs, drops. Up to three decimals. */
const Amount = z
  .number()
  .max(100_000)
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, "too many decimals");

export const RefillInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("date"), on: DoseDay }),
  z.strictObject({
    kind: z.literal("amount"),
    onHand: Amount.min(0),
    perDose: Amount.min(0.001),
  }),
]);
export type RefillInput = z.infer<typeof RefillInput>;

/** From this many days on, the app says that a refill is due soon (section 7.3). */
export const REFILL_SOON_DAYS = 7;

/** Also once the day is over: they still need it. */
export const needsRefillSoon = ({
  isCurrent,
  refill,
}: Pick<DayMedication, "isCurrent" | "refill">): boolean =>
  isCurrent && refill !== null && refill.daysLeft !== null && refill.daysLeft <= REFILL_SOON_DAYS;

/**
 * A typed amount: "0.5" and "0,5". Not "1,000", which is one here and a thousand there. NaN if
 * it is no such number.
 */
export const typedAmount = (text: string): number =>
  /^\d{1,6}(?:\.\d{1,3}|,\d{1,2})?$/.test(text.trim())
    ? Number(text.trim().replace(",", "."))
    : Number.NaN;

/** Typed hours between two doses, or null if they can't be that. */
export function typedHours(text: string): number | null {
  const hours = /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : 0;
  return hours >= 1 && hours <= MOST_HOURS_BETWEEN ? hours : null;
}

/** What the clock shows at a moment in a time zone. */
export function doseTimeAt(moment: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(moment);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

export const dayOfDose = (local: string): string => local.slice(0, DAY_LENGTH);

export const shiftDoseDay = addDays;

/** How many days from one to the other. Less than nothing if the other is before it. */
export const doseDaysBetween = daysBetween;

/** From 1 for Monday to 7 for Sunday. */
const weekdayOf = (day: string): number => new Date(asUtc(`${day}T00:00`)).getUTCDay() || 7;

/** The doses of one day by a schedule alone, in order. */
export function dosesBySchedule(schedule: DoseSchedule, day: string): string[] {
  if (schedule.kind === "as_needed") return [];
  if (schedule.kind === "times") {
    if (!schedule.weekdays.includes(weekdayOf(day))) return [];
    return schedule.times.map((time) => `${day}T${time}`);
  }
  const step = schedule.everyHours * 3_600_000;
  const first = asUtc(schedule.first);
  const begins = asUtc(`${day}T00:00`);
  const doses: string[] = [];
  const skipped = Math.max(0, Math.ceil((begins - first) / step));
  for (let at = first + skipped * step; at < begins + 86_400_000; at += step) {
    doses.push(fromUtc(at));
  }
  return doses;
}

/**
 * A schedule and while it held, from the first minute up to the last one. A change ends one and
 * begins another, so the past stays as it was.
 */
export type ScheduleVersion = {
  schedule: DoseSchedule;
  from: string;
  /** Null while it holds. */
  to: string | null;
};

/** As it is saved: with moments, and with the time zones where the person was at each. */
export function scheduleVersion(saved: {
  schedule: DoseSchedule;
  startedAt: Date;
  endedAt: Date | null;
  /** Its first day counts from midnight: they may have taken one before they wrote it down. */
  wholeFirstDay: boolean;
  /** When it began. */
  timeZone: string;
  /** When it ended: they may have travelled since. Null if nobody knows, and then the first. */
  endedTimeZone: string | null;
}): ScheduleVersion {
  const { schedule, startedAt, endedAt, wholeFirstDay, timeZone, endedTimeZone } = saved;
  const from = doseTimeAt(startedAt, timeZone);
  return {
    schedule,
    from: wholeFirstDay ? `${dayOfDose(from)}T00:00` : from,
    to: endedAt && doseTimeAt(endedAt, endedTimeZone ?? timeZone),
  };
}

export type TakenFromTo = { startDate: PartialDate; stopDate: PartialDate };

/** Only as far as both dates are known: all of the month in which it began or ended counts. */
const isWhileTaken = (day: string, { startDate, stopDate }: TakenFromTo): boolean =>
  (!startDate || day.slice(0, startDate.value.length) >= startDate.value) &&
  (!stopDate || day.slice(0, stopDate.value.length) <= stopDate.value);

/** The doses of a medication on one day, by the schedules that held then. */
export function dosesOnDay(
  versions: readonly ScheduleVersion[],
  medication: TakenFromTo,
  day: string,
): string[] {
  if (!isWhileTaken(day, medication)) return [];
  const doses = versions.flatMap(({ schedule, from, to }) => {
    if (dayOfDose(from) > day || (to && dayOfDose(to) < day)) return [];
    return dosesBySchedule(schedule, day).filter((at) => at >= from && (!to || at < to));
  });
  return inOrder(doses);
}

export const DoseState = z.enum(["taken", "skipped"]);
export type DoseState = z.infer<typeof DoseState>;

/** `dueAt` is null for one that was taken as needed. */
export type SavedMark = {
  id: string;
  at: string;
  dueAt: string | null;
  state: DoseState;
  markedAt: Date;
};

export type DayDose = {
  medicationId: string;
  /** When it is due, or when it was taken as needed. */
  at: string;
  asNeeded: boolean;
  /**
   * `open`: its day is not over. After that it is `not_recorded`. Nobody knows whether it was
   * taken, so never call it missed.
   */
  state: DoseState | "open" | "not_recorded";
  /** What to undo. Null if nothing is marked. */
  markId: string | null;
};

/** What was due on a day with what was marked. A mark stays, whatever changed since. */
export function dayOfDoses(
  medicationId: string,
  due: readonly string[],
  marks: readonly SavedMark[],
  today: string,
): DayDose[] {
  const marked = marks.map(
    ({ id, at, dueAt, state }): DayDose => ({
      medicationId,
      at,
      asNeeded: dueAt === null,
      state,
      markId: id,
    }),
  );
  const known = new Set(marks.map(({ dueAt }) => dueAt));
  const unmarked = due
    .filter((at) => !known.has(at))
    .map(
      (at): DayDose => ({
        medicationId,
        at,
        asNeeded: false,
        state: dayOfDose(at) < today ? "not_recorded" : "open",
        markId: null,
      }),
    );
  return [...marked, ...unmarked].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** How many there were, and when they were counted. */
export type Counted = { onHand: number; perDose: number; countedAt: Date; timeZone: string };

/** How far ahead to look. If they last longer, nobody needs the day yet. */
const LOOK_AHEAD_DAYS = 366;

/**
 * An estimate from the dose times: how many are left now, and the first day on which there are
 * too few for a dose. One that was skipped is still there. One that is not recorded counts as
 * taken, so that the date is rather too early than too late. `on` is null if no dose times say
 * it, or if they last longer than a year.
 */
export function estimateRefill(
  { onHand, perDose, countedAt, timeZone }: Counted,
  versions: readonly ScheduleVersion[],
  medication: TakenFromTo,
  marks: readonly SavedMark[],
  now: string,
): { left: number; on: string | null } {
  const counted = doseTimeAt(countedAt, timeZone);
  // In thousandths, because 0.1 three times is not 0.3.
  const dose = Math.round(perDose * 1000);
  let rest = Math.round(onHand * 1000);
  let left = rest;
  const last = shiftDoseDay(dayOfDose(now), LOOK_AHEAD_DAYS);
  for (let day = dayOfDose(counted); day <= last; day = shiftDoseDay(day, 1)) {
    const ofDay = marks.filter(({ at }) => dayOfDose(at) === day);
    const known = new Set(ofDay.map(({ dueAt }) => dueAt));
    const used = [
      // One that was marked before they counted was not among them any more.
      ...ofDay.filter(({ state, markedAt }) => state === "taken" && markedAt > countedAt),
      ...dosesOnDay(versions, medication, day).flatMap((at) => (known.has(at) ? [] : [{ at }])),
    ]
      .map(({ at }) => at)
      .filter((at) => at >= counted)
      .sort();
    for (const at of used) {
      if (rest < dose) return { left: left / 1000, on: day };
      rest -= dose;
      if (at <= now) left = rest;
    }
  }
  return { left: left / 1000, on: null };
}

/** What the pages about doses say of a medication. */
export type DoseMedication = {
  id: Uuid;
  name: string;
  sensitivity: SensitivityTier;
  createdAt: string;
};

export type DayMedication = DoseMedication & {
  doseText: string | null;
  doseValue: number | null;
  doseUnit: string | null;
  route: string | null;
  /** Whether the person takes it now, as far as they said. Only then can its times change. */
  isCurrent: boolean;
  schedule: DoseSchedule | null;
  /** The one before, if none holds now, such as after a pause. */
  lastSchedule: DoseSchedule | null;
  refill: DayRefill | null;
};

export type DayRefill = RefillInput & {
  /** The date that was given, or an estimate. */
  refillOn: string | null;
  /** Less than nothing once it is over. */
  daysLeft: number | null;
  /** How many are left now, as an estimate. Null if only a date was given. */
  left: number | null;
};

export type MedicationDay = {
  /** The day and the time where the person is. */
  now: string;
  doses: DayDose[];
  /** Those that they take now, and any other with a dose today. */
  medications: DayMedication[];
};

/**
 * Until then, a dose of yesterday that nobody marked is still open where doses are marked late, on
 * a watch or with Siri: at ten past midnight, someone means the one of 11:00 PM.
 */
export const YESTERDAY_OPEN_UNTIL = "04:00";

/** The first day whose doses are still open there. `now` is what the clock shows. */
export const firstOpenDoseDay = (now: string): string =>
  now.slice(DAY_LENGTH + 1) < YESTERDAY_OPEN_UNTIL
    ? shiftDoseDay(dayOfDose(now), -1)
    : dayOfDose(now);

/** The doses with a time from yesterday on, for a device that keeps them. Without names. */
export type ComingDoses = {
  now: string;
  /** Whether anything that they take now has dose times. */
  hasTimes: boolean;
  /** In order. One of yesterday that nobody marked is `open` until 4:00 AM. */
  doses: Pick<DayDose, "medicationId" | "at" | "state">[];
};

/** All doses of one time, marked on a watch or with Siri, which can arrive much later. */
export type LateMark = {
  /** A random UUID, made at the press. The API remembers it, so a second copy changes nothing. */
  id: string;
  at: string;
  medicationIds: string[];
  state: DoseState;
  /** Where the device was at the press. */
  timeZone: string;
};

/** What became of one of them. */
export type LateDose = {
  medicationId: string;
  /**
   * - `created`: this action saved it.
   * - `same` and `other`: someone else had marked it, or changed it since. That stays.
   * - `gone`: there is no such dose, or not yet.
   * - `removed`: this action was undone, or its mark was removed since.
   */
  went: "created" | "same" | "other" | "gone" | "removed";
  /** What the mark says now. Null if there is none. */
  state: DoseState | null;
};

/** What became of an undo. Both are false if it came before its mark, which then saves nothing. */
export type LateUndo = {
  /**
   * Marks of that action were taken away, now or by an earlier copy of this undo. Not always all:
   * a dose that someone had changed stays marked, and `changed` is false all the same. So read the
   * coming doses before you say that the whole time is open again.
   */
  removed: boolean;
  /** Nothing was left to undo: someone had changed or removed all that it marked. */
  changed: boolean;
};

export type DoseHistory = {
  now: string;
  /** The newest first, today included. Without days on which there was nothing. */
  days: { day: string; doses: DayDose[] }[];
  medications: DoseMedication[];
  /** The `until` for older ones. Null if there are none. */
  olderUntil: string | null;
};

/** Which statuses mean that someone takes it, with "not sure". */
export const isTakenNow = (status: string): boolean => status === "active" || status === "unknown";
