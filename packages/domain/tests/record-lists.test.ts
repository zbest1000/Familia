import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  bySoonest,
  knownInWords,
  NO_DATE,
  nextVisit,
  partOf,
  partsOfDate,
  partsOfTime,
  problemOfParts,
  toPartialDate,
  toVisitTime,
} from "../src/index.js";

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const visit = (status: string, startTime?: string, startTimePrecision = "day") => ({
  status,
  startTime,
  startTimePrecision,
});

it("something that a person has or takes counts as current if nobody knows", () => {
  expect(partOf("conditions", { status: "unknown" })).toBe("current");
  expect(partOf("medications", { status: "stopped" })).toBe("past");
});

it("nobody says of a vaccine that they had it if that is not known", () => {
  expect(partOf("vaccines", { status: "completed" })).toBe("current");
  expect(partOf("vaccines", { status: "unknown" })).toBe("unsure");
  expect(partOf("vaccines", { status: "not_done" })).toBe("past");
});

it("a planned visit is over once its day is", () => {
  expect(partOf("visits", visit("planned", "2026-06-15T00:00:00.000Z"))).toBe("current");
  expect(partOf("visits", visit("planned", "2026-06-14T00:00:00.000Z"))).toBe("past");
  // Only the year is known, so it can still come.
  expect(partOf("visits", visit("planned", "2026-01-01T00:00:00.000Z", "year"))).toBe("current");
  expect(partOf("visits", visit("unknown"))).toBe("unsure");
});

it("the next visit is the first one that is still coming", () => {
  const next = visit("planned", "2026-07-01T00:00:00.000Z");
  const later = visit("planned", "2026-08-01T00:00:00.000Z");
  const over = visit("completed", "2026-06-16T00:00:00.000Z");
  expect(nextVisit([later, over, next])?.record).toBe(next);
  expect(nextVisit([over])).toBeNull();
});

it("the next visit is the first of its day by the clock, and one without a time comes last", () => {
  const day = visit("planned", "2026-06-16T00:00:00Z");
  const late = visit("planned", "2026-06-16T09:30:00+02:00", "time");
  const early = visit("planned", "2026-06-16T08:00:00+02:00", "time");
  expect(nextVisit([day, late, early])?.record).toBe(early);
  expect(nextVisit([early, late, day])?.record).toBe(early);
  expect(nextVisit([day, late])?.record).toBe(late);
  expect([visit("planned"), day, late, early].sort(bySoonest)).toEqual([
    ...[early, late, day],
    visit("planned"),
  ]);
  // Eleven by a clock in the east is before nine by one in the west.
  const east = visit("planned", "2026-06-16T11:00:00+09:00", "time");
  expect(nextVisit([early, east])?.record).toBe(east);
});

it("a date keeps what is known of it, and no more", () => {
  const march = { value: "2019-03", precision: "month" } as const;
  expect(partsOfDate(march)).toEqual({ ...NO_DATE, year: "2019", month: "3" });
  expect(toPartialDate(partsOfDate(march))).toEqual(march);
  expect(toPartialDate(NO_DATE)).toBeNull();
});

it("says which part of a date can't be right", () => {
  const problem = (some: object) => problemOfParts({ ...NO_DATE, ...some });
  expect(problem({})).toBeNull();
  expect(problem({ year: "2019" })).toBeNull();
  expect(problem({ month: "3" })).toEqual({ part: "year", message: "date.yearNeeded" });
  expect(problem({ year: "19" })).toEqual({ part: "year", message: "date.yearWrong" });
  // It has four digits, so asking for four would lead nowhere.
  expect(problem({ year: "3202" })).toEqual({ part: "year", message: "date.yearCantBe" });
  expect(problem({ year: "2019", day: "3" })).toEqual({
    part: "month",
    message: "date.monthNeeded",
  });
  for (const month of ["0", "13", "x"]) {
    expect(problem({ year: "2019", month })).toEqual({ part: "month", message: "date.monthWrong" });
  }
  expect(problem({ year: "2019", month: "2", day: "30" })).toEqual({
    part: "day",
    message: "date.noSuchDay",
  });
  expect(problem({ year: "2019", month: "2", day: "3", hour: "4" })?.part).toBe("minute");
});

it("a corrected time stays on the clock of the place where it was given", () => {
  const there = { time: "2026-05-04T23:30:00.000+09:30", precision: "time" } as const;
  const parts = partsOfTime(there);
  expect(parts).toMatchObject({ hour: "11", minute: "30", clock: "pm" });
  expect(toVisitTime(parts, there)).toEqual(there);
});

it("says a date in words, only as far as it is known", () => {
  expect(knownInWords("en-GB", "2019")).toBe("2019");
  expect(knownInWords("en-GB", "2019-03")).toBe("March 2019");
  expect(knownInWords("en-US", "2019-03-04")).toBe("March 4, 2019");
});
