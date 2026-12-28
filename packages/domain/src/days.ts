// Calendar days as "2027-03-04", without a time or a time zone.

const MS_PER_DAY = 86_400_000;

/** Whether there is such a day. "2027-02-29" is none. */
export function isCalendarDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** In UTC, where every day has 24 hours. */
const timeOf = (day: string): number => {
  if (!isCalendarDay(day)) throw new RangeError("not a calendar day");
  return Date.parse(`${day}T00:00:00.000Z`);
};

/** The day that is `days` later, or earlier for a number below 0. */
export const addDays = (day: string, days: number): string =>
  new Date(timeOf(day) + days * MS_PER_DAY).toISOString().slice(0, 10);

/** How many days `to` is after `from`. Less than nothing if it is before it. */
export const daysBetween = (from: string, to: string): number =>
  (timeOf(to) - timeOf(from)) / MS_PER_DAY;
