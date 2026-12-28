// When an answer was given. One from elsewhere can have only a day, and nobody knows where
// on earth that was.

import { Iso8601, isPartialDateValue } from "@familia/domain";

/** The first and the last moment that it can be, and the date as we save it. */
export type AnswerDate = { at: string; first: number; last: number; isTime: boolean };

const HOUR = 3_600_000;
// A day begins 14 hours before it does in UTC, and ends 12 hours after.
const [EARLIEST, LATEST] = [14 * HOUR, 12 * HOUR];

/** Null if it is no date. */
export function readDate(at: string | null): AnswerDate | null {
  if (at === null) return null;
  if (Iso8601.safeParse(at).success) {
    const time = Date.parse(at);
    return { at: new Date(time).toISOString(), first: time, last: time, isTime: true };
  }
  if (!isPartialDateValue(at, "day")) return null;
  const start = Date.parse(at); // in UTC
  return { at, first: start - EARLIEST, last: start + 24 * HOUR + LATEST, isTime: false };
}

/** Whether one is surely after the other. On the same day it isn't, if either has no time. */
export const isAfter = (one: AnswerDate, other: AnswerDate): boolean =>
  one.isTime || other.isTime ? one.first > other.last : one.at > other.at;

/** Whether one may be after the other, where nobody can tell: a time and a day close to it. */
export const canBeAfter = (one: AnswerDate, other: AnswerDate): boolean =>
  one.isTime !== other.isTime && one.last > other.first;

/** Whether it has not been anywhere yet. */
export const isFuture = ({ first }: AnswerDate): boolean => first > Date.now();
