import type { PartialDate, VisitTimePrecision } from "@familia/domain";

const LENGTH: Record<VisitTimePrecision, number> = { year: 4, month: 7, day: 10, time: 10 };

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
  const firstDay = `${date.value}-01-01`.slice(0, 10);
  return { date: new Date(`${firstDay}T00:00:00.000Z`), precision: date.precision };
}

/** As much of the date as is known: "2019", "2019-06" or "2019-06-14". */
export function knownPart(date: Date, precision: string): string {
  const length = LENGTH[precision as VisitTimePrecision];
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
