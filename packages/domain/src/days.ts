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

/** The day that it is in a time zone, or in UTC if there is none that is known. */
export function todayIn(timeZone: string | null | undefined, now: Date = new Date()): string {
  const zone = timeZone && isTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Only the name of a zone, which is at most 14 hours ahead of UTC. JavaScript also takes an
 * offset such as "+23:59", with which someone would be 18 a day early.
 */
export function isTimeZone(name: string): boolean {
  if (!/^[a-z]/i.test(name)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
