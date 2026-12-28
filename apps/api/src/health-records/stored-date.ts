import type { PartialDate, VisitTimePrecision } from "@familia/domain";

/** How much of "2019-06-14T09:00" is known. */
export const KNOWN_LENGTH: Record<VisitTimePrecision, number> = {
  ...{ year: 4, month: 7, day: 10, time: 10 },
};

/** Of "2019", "2019-06" or "2019-06-14", in UTC. */
export const firstMoment = (known: string): Date =>
  new Date(`${`${known}-01-01`.slice(0, 10)}T00:00:00.000Z`);

/**
 * The two columns that hold a partly known date: the first moment of the year,
 * month or day in UTC, and how much of it is known. Undefined stays undefined,
 * which leaves both columns as they are.
 */
export function toStoredDate(date: PartialDate): { date: Date | null; precision: string };
export function toStoredDate(date: PartialDate | undefined): {
  date: Date | null | undefined;
  precision: string | undefined;
};
export function toStoredDate(date: PartialDate | undefined): {
  date: Date | null | undefined;
  precision: string | undefined;
} {
  if (date === undefined) return { date, precision: undefined };
  if (date === null) return { date, precision: "day" };
  return { date: firstMoment(date.value), precision: date.precision };
}

/** As much of the date as is known: "2019", "2019-06" or "2019-06-14". */
export function knownPart(date: Date, precision: string): string {
  const length = KNOWN_LENGTH[precision as VisitTimePrecision];
  if (length === undefined) throw new RangeError("unknown date precision");
  return date.toISOString().slice(0, length);
}

export function fromStoredDate(date: Date | null, precision: string): PartialDate {
  if (!date) return null;
  return {
    value: knownPart(date, precision),
    precision: precision as NonNullable<PartialDate>["precision"],
  };
}

/** Whether all of it is still to come. This year is not, whatever day was meant. */
export const isInFuture = (date: Date): boolean => date.getTime() > Date.now();

export function today(): PartialDate {
  return { value: new Date().toISOString().slice(0, 10), precision: "day" };
}

const MS_PER_MINUTE = 60_000;

/** Minutes ahead of UTC, as written at the end of a time: 330 for "+05:30". */
export function offsetOf(time: string): number {
  const [, sign, hours, minutes] = /([+-])(\d{2}):(\d{2})$/.exec(time) ?? [];
  const ahead = Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  // Not -0, which is not equal to 0 everywhere.
  return sign === "-" && ahead > 0 ? -ahead : ahead;
}

/**
 * A visit's time with the offset that it was given with, so that it stays on the day the
 * person knows. In UTC if there is none, as for one that is known to the day only.
 */
export function fromStoredTime(time: Date | null, offsetMinutes: number | null): string | null {
  if (!time || !offsetMinutes) return time?.toISOString() ?? null;
  const there = new Date(time.getTime() + offsetMinutes * MS_PER_MINUTE).toISOString();
  const [hours, minutes] = [Math.trunc(Math.abs(offsetMinutes) / 60), Math.abs(offsetMinutes) % 60];
  const twoDigits = (n: number) => String(n).padStart(2, "0");
  const sign = offsetMinutes < 0 ? "-" : "+";
  return there.replace("Z", `${sign}${twoDigits(hours)}:${twoDigits(minutes)}`);
}
