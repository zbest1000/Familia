import {
  addDays,
  isUncheckedSource,
  momentsBetween,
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
import type { Reminder as Row } from "@prisma/client";

/** Gives what is due of one reminder after one moment and up to another. */
export type TimesOf = (stretch: { after: Date; upTo: Date }) => ReminderMoment[];

/** When the reminders of a person are due. Nothing about it is saved. */
@Injectable()
export class ReminderTimesService {
  constructor(private readonly checkups: CheckupsService) {}

  /** For a reminder that is on. Reads once what it needs. */
  async timesOf(tx: ReadTx, row: Row, timeZone: string): Promise<TimesOf> {
    const onDay = await this.#clocksOf(tx, row);
    return (stretch) => momentsBetween(onDay, { timeZone, ...stretch });
  }

  async #clocksOf(tx: ReadTx, row: Row): Promise<(day: string) => string[]> {
    const { userId } = row;
    const kind = row.kind as ReminderKind;
    if (kind === "dose") return unmarkedDosesOn(tx, userId);
    if (kind === "checkup") {
      const becomesDue = await this.checkups.becomesDueOn(tx, userId);
      return (day) => (becomesDue(day) ? [`${day}T${REMINDER_DAY_CLOCK}`] : []);
    }
    if (kind === "visit") {
      const visits = await plannedVisitDays(tx, userId);
      return (day) => (visits.has(addDays(day, 1)) ? [`${day}T${REMINDER_DAY_CLOCK}`] : []);
    }
    const schedule = ReminderSchedule.parse(row.schedule);
    return (day) => remindersOnDay(schedule, day);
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
