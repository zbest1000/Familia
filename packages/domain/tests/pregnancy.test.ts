import { describe, expect, it } from "vitest";

import {
  addDays,
  asksAboutMovement,
  calendarDay,
  COMMONLY_OFFERED,
  countedFrom,
  daysBetween,
  dueDateFrom,
  firstCheckInDay,
  isAround,
  isCalendarDay,
  pregnancyDateProblem,
  progressOn,
  trimesterOf,
} from "../src/index.js";

const START = "2026-03-01";
const DUE = "2026-12-06";
const after = (weeks: number, days = 0) => addDays(START, weeks * 7 + days);

describe("calendar days", () => {
  it("knows which days there are", () => {
    expect(["2028-02-29", "2026-12-31"].map(isCalendarDay)).toEqual([true, true]);
    for (const none of ["2027-02-29", "2026-13-01", "2026-04-31", "26-01-01", "", "2026-1-1"]) {
      expect(isCalendarDay(none), none).toBe(false);
    }
  });

  it("counts over leap days, years and changes of the clock", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
    expect(daysBetween("2026-10-01", "2026-12-01")).toBe(61);
    expect(() => addDays("2027-02-29", 1)).toThrow(RangeError);
  });

  it("takes the day where the person is", () => {
    expect(calendarDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(calendarDay(new Date(2026, 0, 5, 0, 0))).toBe("2026-01-05");
  });
});

describe("the due date", () => {
  it("is 280 days after the first day of the last period, or the one that was given", () => {
    expect(dueDateFrom("last_period", START)).toBe(DUE);
    expect(dueDateFrom("due_date", DUE)).toBe(DUE);
    expect(countedFrom(DUE)).toBe(START);
    // Over a leap day
    expect(dueDateFrom("last_period", "2027-06-01")).toBe("2028-03-07");
  });
});

describe("progressOn", () => {
  it("counts whole weeks and days", () => {
    expect(progressOn(DUE, START)).toEqual({ weeks: 0, days: 0, trimester: 1, daysLeft: 280 });
    expect(progressOn(DUE, after(12, 3))).toEqual({
      ...{ weeks: 12, days: 3, trimester: 1, daysLeft: 193 },
    });
    expect(progressOn(DUE, DUE)).toEqual({ weeks: 40, days: 0, trimester: 3, daysLeft: 0 });
    expect(progressOn(DUE, after(41, 2))).toMatchObject({ weeks: 41, days: 2, daysLeft: -9 });
  });

  it("changes the trimester at 14 and at 28 weeks", () => {
    const at = (weeks: number, days: number) => progressOn(DUE, after(weeks, days))?.trimester;
    expect([at(13, 6), at(14, 0), at(27, 6), at(28, 0)]).toEqual([1, 2, 2, 3]);
    expect(trimesterOf(40)).toBe(3);
  });

  it("says nothing before the first day, or long after the due date", () => {
    expect(progressOn(DUE, addDays(START, -1))).toBeNull();
    expect(progressOn(DUE, after(44, 6))).not.toBeNull();
    expect(progressOn(DUE, after(45))).toBeNull();
  });
});

describe("pregnancyDateProblem", () => {
  const today = "2026-06-15";
  const of = (basis: "due_date" | "last_period", days: number, slack = 0) =>
    pregnancyDateProblem(basis, addDays(today, days), today, slack);

  it("takes a last period from today back to 45 weeks ago", () => {
    expect([of("last_period", 0), of("last_period", -314)]).toEqual([null, null]);
    expect(of("last_period", 1)).toBe("period_in_future");
    expect(of("last_period", -315)).toBe("too_long_ago");
  });

  it("takes a due date up to 40 weeks ahead, and one that has just passed", () => {
    expect([of("due_date", 280), of("due_date", -34)]).toEqual([null, null]);
    expect(of("due_date", 281)).toBe("too_far");
    expect(of("due_date", -35)).toBe("too_long_ago");
  });

  it("leaves room for another day elsewhere on earth", () => {
    expect([of("last_period", 1, 1), of("last_period", -315, 1)]).toEqual([null, null]);
    expect(of("last_period", 2, 1)).toBe("period_in_future");
    expect(of("last_period", -316, 1)).toBe("too_long_ago");
  });

  it("has an answer at both ends of the calendar", () => {
    const at = (date: string) =>
      (["last_period", "due_date"] as const).map((basis) =>
        pregnancyDateProblem(basis, date, today, 1),
      );
    expect(at("9999-12-31")).toEqual(["period_in_future", "too_far"]);
    expect(at("0000-01-01")).toEqual(["too_long_ago", "too_long_ago"]);
  });

  it("refuses what is no day", () => {
    expect(pregnancyDateProblem("due_date", "2027-02-30", today)).toBe("not_a_day");
  });
});

it("a check-in can be for a day up to 40 weeks before the first one", () => {
  expect(firstCheckInDay(DUE)).toBe(addDays(START, -280));
});

it("the check-in asks about movement from 20 weeks on", () => {
  expect(asksAboutMovement(DUE, after(19, 6))).toBe(false);
  expect(asksAboutMovement(DUE, after(20))).toBe(true);
  expect(asksAboutMovement(DUE, after(60))).toBe(false);
});

it("each thing that is offered stands in a part of pregnancy that it is in", () => {
  for (const { id, fromWeek, toWeek, trimester } of COMMONLY_OFFERED) {
    expect(fromWeek, id).toBeLessThanOrEqual(toWeek);
    const parts = [trimesterOf(fromWeek), trimesterOf(toWeek)];
    if (trimester === null) expect(parts, id).toEqual([1, 3]);
    else expect(parts, id).toContain(trimester);
  }
  const glucose = { fromWeek: 24, toWeek: 28 };
  const around = [23, 24, 28, 29].filter((week) => isAround(glucose, week));
  expect(around).toEqual([24, 28]);
});
