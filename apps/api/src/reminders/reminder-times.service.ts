import { isDeepStrictEqual } from "node:util";

import {
  addDays,
  dayOfDose,
  doseTimeAt,
  DueReminders,
  isUncheckedSource,
  LATEST_MINUTES,
  momentsBetween,
  planDueReminders,
  REMINDER_DAY_CLOCK,
  type ReminderKind,
  type ReminderMoment,
  ReminderSchedule,
  remindersOnDay,
} from "@familia/domain";
import { Injectable } from "@nestjs/common";

import { CheckupsService } from "../checkups/checkups.service";
import { fromStoredTime } from "../health-records/stored-date";
import { unmarkedDosesOn } from "../medication-day/doses-to-come";

import type { ReadTx } from "../common/user-db.service";
import type { Prisma, Reminder as Row } from "@prisma/client";

type Tx = Prisma.TransactionClient;
type When = { timeZone: string; now: Date; upTo: Date };

/** Gives what is due of one reminder after one moment and up to another. */
export type TimesOf = (stretch: { after: Date; upTo: Date }) => ReminderMoment[];

/**
 * When the reminders of a person are due. It is worked out from the records each time. Only of
 * checkups it is saved when each is reminded of, because they stay due.
 */
@Injectable()
export class ReminderTimesService {
  constructor(private readonly checkups: CheckupsService) {}

  /**
   * For a reminder that is on. Reads once what it needs for any stretch from `now` to `upTo`,
   * and for what is a little late.
   *
   * With `saveIn`, it keeps on which day each checkup is reminded of. Do so when the answer goes
   * out as emails or notifications, with the row of the settings locked, and not for a page:
   * then nobody would be reminded on that day.
   */
  async timesOf(tx: ReadTx, row: Row, { saveIn, ...when }: When & { saveIn?: Tx }) {
    const onDay = await this.#clocksOf(tx, row, when, saveIn);
    const { timeZone } = when;
    const times: TimesOf = (stretch) => momentsBetween(onDay, { timeZone, ...stretch });
    return times;
  }

  async #clocksOf(
    tx: ReadTx,
    row: Row,
    when: When,
    saveIn: Tx | undefined,
  ): Promise<(day: string) => string[]> {
    const { userId } = row;
    const kind = row.kind as ReminderKind;
    if (kind === "dose") {
      const earliest = new Date(when.now.getTime() - LATEST_MINUTES.dose * 60_000);
      // One day more, as momentsBetween looks at that too.
      const since = addDays(dayOfDose(doseTimeAt(earliest, when.timeZone)), -1);
      return unmarkedDosesOn(tx, userId, since);
    }
    if (kind === "checkup") {
      const days = new Set(Object.values(await this.#checkupDays(tx, userId, when, saveIn)));
      return (day) => (days.has(day) ? [`${day}T${REMINDER_DAY_CLOCK}`] : []);
    }
    if (kind === "visit") {
      const visits = await plannedVisitDays(tx, userId);
      return (day) => (visits.has(addDays(day, 1)) ? [`${day}T${REMINDER_DAY_CLOCK}`] : []);
    }
    const schedule = ReminderSchedule.parse(row.schedule);
    return (day) => remindersOnDay(schedule, day);
  }

  async #checkupDays(tx: ReadTx, userId: string, when: When, saveIn: Tx | undefined) {
    const settings = await tx.reminderSettings.findUnique({ where: { userId } });
    const saved = DueReminders.parse(settings?.checkupDays ?? {});
    const days = planDueReminders(await this.checkups.dueOn(tx, userId), saved, when);
    if (saveIn && !isDeepStrictEqual(days, saved)) {
      await saveIn.reminderSettings.update({ where: { userId }, data: { checkupDays: days } });
    }
    return days;
  }
}

/** The days there of the visits to come, if they are known to the day. */
async function plannedVisitDays(tx: ReadTx, userId: string): Promise<Set<string>> {
  const visits = await tx.encounter.findMany({
    where: { userId, status: "planned", startTimePrecision: { in: ["time", "day"] } },
    select: { startTime: true, startOffsetMinutes: true, source: true },
  });
  return new Set(
    visits
      // The person has yet to say that it is right.
      .filter(({ source }) => !isUncheckedSource(source))
      .flatMap(({ startTime, startOffsetMinutes }) => {
        const start = fromStoredTime(startTime, startOffsetMinutes);
        return start ? [start.slice(0, 10)] : [];
      }),
  );
}
