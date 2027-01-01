// For reminders: when a dose is due, and not of what.

import {
  doseTimeAt,
  DoseSchedule,
  dosesOnDay,
  isTakenNow,
  type ScheduleVersion,
} from "@familia/domain";

import { fromStoredDate } from "../health-records/stored-date";

import type { ReadTx } from "../common/user-db.service";

/**
 * Gives the dose times of a day that the person has not marked, for what they take now. The
 * person set the times themselves, so they count also while an imported medication waits to be
 * checked.
 *
 * A schedule counts from the minute in which it was saved. The page also shows what was due
 * earlier on that day, but nobody needs a reminder of that.
 *
 * Only for days from `since` on: someone can have years of marks before it.
 */
export async function unmarkedDosesOn(
  tx: ReadTx,
  userId: string,
  since: string,
): Promise<(day: string) => string[]> {
  const rows = await tx.medication.findMany({
    where: { userId, schedules: { some: { endedAt: null } } },
    select: {
      status: true,
      startDate: true,
      startDatePrecision: true,
      stopDate: true,
      stopDatePrecision: true,
      schedules: { where: { endedAt: null } },
      doseMarks: { where: { dueAt: { gte: since } }, select: { dueAt: true } },
    },
  });
  const taken = rows
    .filter(({ status }) => isTakenNow(status))
    .map((row) => ({
      marked: new Set(row.doseMarks.map(({ dueAt }) => dueAt)),
      whileTaken: {
        startDate: fromStoredDate(row.startDate, row.startDatePrecision),
        stopDate: fromStoredDate(row.stopDate, row.stopDatePrecision),
      },
      versions: row.schedules.map(
        ({ schedule, startedAt, timeZone }): ScheduleVersion => ({
          schedule: DoseSchedule.parse(schedule),
          from: doseTimeAt(startedAt, timeZone),
          to: null,
        }),
      ),
    }));
  return (day) => [
    ...new Set(
      taken.flatMap(({ versions, whileTaken, marked }) =>
        dosesOnDay(versions, whileTaken, day).filter((at) => !marked.has(at)),
      ),
    ),
  ];
}
