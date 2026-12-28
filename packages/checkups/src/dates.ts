// Days as "YYYY-MM-DD", without a time or a time zone.

const DAY_MS = 86_400_000;
const at = (day: string) => new Date(`${day}T00:00:00.000Z`);
const written = (date: Date) => date.toISOString().slice(0, 10);

/** The same day some months later, or the last day of that month if it has no such day. */
export function addMonths(day: string, months: number): string {
  const date = at(day);
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0); // the last day of the month
  date.setUTCDate(Math.min(wanted, date.getUTCDate()));
  return written(date);
}

/** How many days `to` is after `from`. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((at(to).getTime() - at(from).getTime()) / DAY_MS);

/** The first day that "2019", "2019-03" or "2019-03-04" can be. */
export const firstDayOf = (known: string): string => `${known}-01-01`.slice(0, 10);

/** The last one. */
export function lastDayOf(known: string): string {
  if (known.length === 10) return known;
  const date = at(firstDayOf(known));
  if (known.length === 4) date.setUTCFullYear(date.getUTCFullYear() + 1);
  else date.setUTCMonth(date.getUTCMonth() + 1);
  date.setUTCDate(0);
  return written(date);
}
