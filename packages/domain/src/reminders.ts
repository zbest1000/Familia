import { addDays } from "./days.js";
import { canBeSeen, hasHiddenCharacters } from "./limits.js";
import { dayOfDose, DoseClock, dosesBySchedule, doseTimeAt } from "./medication-day.js";
import { z } from "./zod.js";

// Reminders: which there are, and when each is due.
//
// Like dose times, the times of a reminder are what the clock on the wall shows, without a time
// zone. So one at 8 stays at 8 when the clocks change, and when the person travels. Only when it
// is due does it become a moment, in the time zone where the person is.

/** Those that the person makes. Only `own` has a text of theirs. */
export const OwnReminderKind = z.enum(["walk", "stand", "water", "break", "own"]);
export type OwnReminderKind = z.infer<typeof OwnReminderKind>;

/** Those that take their times from what is recorded: at most one of each. */
export const AutomaticReminderKind = z.enum(["dose", "checkup", "visit"]);
export type AutomaticReminderKind = z.infer<typeof AutomaticReminderKind>;

export type ReminderKind = OwnReminderKind | AutomaticReminderKind;

export const MOST_REMINDERS = 30;
export const MOST_REMINDER_TIMES = 12;
export const REMINDER_TEXT_LIMIT = 100;
/** Section 7.9 of the design: not more often than every half hour. */
export const LEAST_MINUTES_BETWEEN = 30;
export const MOST_MINUTES_BETWEEN = 720;

const inOrder = <T extends string | number>(all: T[]): T[] =>
  [...new Set(all)].sort((a, b) => (a < b ? -1 : 1));

/** From 1 for Monday to 7 for Sunday. */
const Weekdays = z.array(z.int().min(1).max(7)).min(1).max(7).transform(inOrder);

export const ReminderSchedule = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("times"),
    times: z.array(DoseClock).min(1).max(MOST_REMINDER_TIMES).transform(inOrder),
    weekdays: Weekdays,
  }),
  z
    .strictObject({
      kind: z.literal("every"),
      minutes: z.int().min(LEAST_MINUTES_BETWEEN).max(MOST_MINUTES_BETWEEN),
      /** The first one of a day. */
      from: DoseClock,
      /** None after this one. */
      to: DoseClock,
      weekdays: Weekdays,
    })
    .refine(({ from, to }) => from < to, { path: ["to"], message: "ends before it begins" }),
]);
export type ReminderSchedule = z.infer<typeof ReminderSchedule>;

const ReminderText = z
  .string()
  .trim()
  .min(1)
  .max(REMINDER_TEXT_LIMIT)
  .refine(canBeSeen, "write something that can be seen")
  .refine((text) => !hasHiddenCharacters(text), "no characters that nobody can see");

/** A whole reminder of the person's own. */
export const ReminderInput = z
  .strictObject({
    kind: OwnReminderKind,
    text: ReminderText.nullable(),
    schedule: ReminderSchedule,
    isOn: z.boolean(),
    /** Email is off until the person turns it on, for each reminder. */
    byEmail: z.boolean(),
  })
  .refine(({ kind, text }) => (kind === "own") === (text !== null), {
    path: ["text"],
    message: "only one of the person's own has a text",
  });
export type ReminderInput = z.infer<typeof ReminderInput>;

/** Only its switches. */
export const ReminderSwitches = z.strictObject({
  isOn: z.boolean().optional(),
  byEmail: z.boolean().optional(),
});
export type ReminderSwitches = z.infer<typeof ReminderSwitches>;

/** When one is due: the moment, and what the clock shows there then. */
export type ReminderMoment = {
  /** In UTC, such as "2026-03-08T12:00:00.000Z". */
  at: string;
  /** "2026-03-08T08:00" */
  local: string;
};

export type Reminder = {
  id: string;
  kind: ReminderKind;
  text: string | null;
  /** Null for an automatic one. */
  schedule: ReminderSchedule | null;
  isOn: boolean;
  byEmail: boolean;
  /** Null if it is off, or if there is none in the next 8 days. */
  next: ReminderMoment | null;
};

/** What the page about reminders shows. */
export type Reminders = {
  /** Where the reminders that are emailed take their time from, such as "America/New_York". */
  timeZone: string;
  /** Those of the person's own, the oldest first, and then the automatic ones they turned on. */
  reminders: Reminder[];
};

/** One notification for a phone to show. */
export type PlannedReminder = ReminderMoment & {
  /** The same each time it is asked for, so a phone can tell what it has planned already. */
  id: string;
  reminderId: string;
  kind: ReminderKind;
  /** What the person wrote, for `own` only. It can be about their health. */
  text: string | null;
};

/** What a phone needs to plan its notifications. */
export type ReminderPlan = {
  /** The time zone that the moments were worked out for. */
  timeZone: string;
  /**
   * There is nothing else that is due before this moment. Ask again before it. Some that come
   * once, such as visits, can be planned for after it. Null if no reminder is on.
   */
  until: string | null;
  /** In order. */
  planned: PlannedReminder[];
};

export const MOST_PLAN_DAYS = 14;
/** iOS keeps only the next 64 notifications of an app. */
export const MOST_PLANNED = 64;

/**
 * Whether a kind comes for one thing on one day, and not again and again. There are few of
 * those, often of things that are months ahead, so they are planned much further ahead.
 */
export const comesOnce = (kind: ReminderKind): boolean => kind === "checkup" || kind === "visit";
export const MOST_ONCE_PLAN_DAYS = 365;
/** How many of `MOST_PLANNED` are kept for them, however many the others are. */
export const MOST_ONCE_PLANNED = 20;

/** How far ahead to look for the next one: each day of the week comes once in it. */
export const REMINDER_LOOK_AHEAD_DAYS = 8;

/** The clock at which something is reminded of that has a day and no time. */
export const REMINDER_DAY_CLOCK = "09:00";

const MINUTE = 60_000;

const minutesOf = (clock: string): number =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const clockOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The clock times of a schedule, on each of its days. */
export function clocksOf(schedule: ReminderSchedule): string[] {
  if (schedule.kind === "times") return schedule.times;
  const clocks: string[] = [];
  const last = minutesOf(schedule.to);
  for (let at = minutesOf(schedule.from); at <= last; at += schedule.minutes) {
    clocks.push(clockOf(at));
  }
  return clocks;
}

/** When a reminder is due on one day, by the clock there: "2026-03-08T08:00". */
export const remindersOnDay = (schedule: ReminderSchedule, day: string): string[] =>
  dosesBySchedule({ kind: "times", times: clocksOf(schedule), weekdays: schedule.weekdays }, day);

const asUtc = (local: string): number => Date.parse(`${local}:00.000Z`);

/** How far the clock there is ahead of UTC at a moment. */
const aheadAt = (ms: number, timeZone: string): number => {
  const minute = Math.floor(ms / MINUTE) * MINUTE;
  return asUtc(doseTimeAt(new Date(minute), timeZone)) - minute;
};

/**
 * The moments of one day, by what the clock shows there. When the clocks change:
 *
 * - A time that is skipped, such as 2:30 in spring, comes as much later as the clocks go
 *   forward: at 3:30.
 * - One that comes twice, such as 1:30 in autumn, counts the first time only.
 */
function momentsOfDay(day: string, timeZone: string): (local: string) => ReminderMoment {
  // Every place is between 12 hours behind UTC and 14 ahead: one is before the day, one after.
  const start = asUtc(`${day}T00:00`);
  const before = aheadAt(start - 14 * 60 * MINUTE, timeZone);
  const after = aheadAt(start + 36 * 60 * MINUTE, timeZone);
  return (local) => {
    const wall = asUtc(local);
    const said = (ms: number, shown: string) => ({
      at: new Date(ms).toISOString(),
      local: shown,
    });
    if (before === after) return said(wall - before, local);
    const found = [wall - before, wall - after]
      .filter((ms) => doseTimeAt(new Date(ms), timeZone) === local)
      .sort((a, b) => a - b)[0];
    if (found !== undefined) return said(found, local);
    const later = wall - before;
    return said(later, doseTimeAt(new Date(later), timeZone));
  };
}

/** The moment at which the clock there shows `local`. See above for when the clocks change. */
export const momentOf = (local: string, timeZone: string): ReminderMoment =>
  momentsOfDay(dayOfDose(local), timeZone)(local);

/**
 * What is due after one moment and up to another, in order. `onDay` gives the times of one day
 * by the clock there. Two that fall on the same moment, when the clocks change, are one.
 */
export function momentsBetween(
  onDay: (day: string) => readonly string[],
  { timeZone, after, upTo }: { timeZone: string; after: Date; upTo: Date },
): ReminderMoment[] {
  const [from, to] = [after.toISOString(), upTo.toISOString()];
  const last = dayOfDose(doseTimeAt(upTo, timeZone));
  const moments = new Map<string, ReminderMoment>();
  // From the day before: a time that the clocks skipped can come after midnight.
  let day = addDays(dayOfDose(doseTimeAt(after, timeZone)), -1);
  for (; day <= last; day = addDays(day, 1)) {
    const locals = onDay(day);
    if (locals.length === 0) continue;
    const momentAt = momentsOfDay(day, timeZone);
    for (const local of locals) {
      const moment = momentAt(local);
      if (moment.at > from && moment.at <= to) moments.set(moment.at, moment);
    }
  }
  return [...moments.values()].sort((a, b) => (a.at < b.at ? -1 : 1));
}

/**
 * On which day each thing that is due is reminded of, by its key. Each comes once. The key says
 * what it is and its date, so with a new date it comes again.
 */
export const DueReminders = z.record(z.string(), z.string());
export type DueReminders = z.infer<typeof DueReminders>;

/**
 * Goes on from what was planned so far. What is due already comes on the next morning, and what
 * becomes due later on that morning. What isn't due any more is left out, so it comes again if
 * it is due again. `dueOn` gives the keys of all that is due on a day.
 */
export function planDueReminders(
  dueOn: (day: string) => readonly string[],
  planned: DueReminders,
  { timeZone, now, upTo }: { timeZone: string; now: Date; upTo: Date },
): DueReminders {
  const today = dayOfDose(doseTimeAt(now, timeZone));
  const morningOf = (day: string) => momentOf(`${day}T${REMINDER_DAY_CLOCK}`, timeZone).at;
  const next = morningOf(today) > now.toISOString() ? today : addDays(today, 1);
  const before = new Map(Object.entries(planned));
  const days = new Map<string, string>();
  for (const key of dueOn(today)) {
    const day = before.get(key);
    // It has come already.
    if (day !== undefined && day < next) days.set(key, day);
  }
  const last = upTo.toISOString();
  for (let day = next; morningOf(day) <= last; day = addDays(day, 1)) {
    for (const key of dueOn(day)) if (!days.has(key)) days.set(key, day);
  }
  return Object.fromEntries(days);
}

/**
 * For how many minutes after its time each can still be emailed. After that, it isn't sent any
 * more. One for a day, such as a visit tomorrow, is still of use in the evening.
 */
export const LATEST_MINUTES: Record<ReminderKind, number> = {
  walk: 15,
  stand: 15,
  water: 15,
  break: 15,
  own: 15,
  dose: 60,
  checkup: 720,
  visit: 720,
};
