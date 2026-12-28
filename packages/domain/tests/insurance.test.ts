import { expect, it } from "vitest";

import { dialable, endOfMemberId, endsBeforeStart, PlanDay, planTiming } from "../src/index.js";

it.each([
  [null, null],
  ["", null],
  ["XYZ123456789", "6789"],
  ["XYZ-1234-56 78", "5678"],
  // The four would be half of it, or more.
  ["12345678", ""],
  ["1234", ""],
  ["123456789", "6789"],
])("shows only the end of member ID %j: %j", (memberId, end) => {
  expect(endOfMemberId(memberId)).toBe(end);
});

it("says when a plan is over, and counts its last day", () => {
  const dates = { startsOn: "2026-01-01", endsOn: "2026-12-31" };
  expect(planTiming(dates, "2025-12-31")).toBe("notStarted");
  expect(planTiming(dates, "2026-01-01")).toBe("current");
  expect(planTiming(dates, "2026-12-31")).toBe("current");
  expect(planTiming(dates, "2027-01-01")).toBe("ended");
  expect(planTiming({ startsOn: null, endsOn: null }, "2026-05-05")).toBe("current");
  expect(endsBeforeStart(dates)).toBe(false);
  expect(endsBeforeStart({ startsOn: "2026-02-01", endsOn: "2026-01-31" })).toBe(true);
  expect(endsBeforeStart({ startsOn: null, endsOn: "2026-01-31" })).toBe(false);
});

it("takes only days that exist", () => {
  for (const day of ["2024-02-29", "1900-01-01"]) expect(PlanDay.safeParse(day).success).toBe(true);
  for (const day of ["2026-02-29", "2026-1-1", "2026-01", "1899-12-31", "", "2026-01-01T00:00Z"]) {
    expect(PlanDay.safeParse(day).success, day).toBe(false);
  }
});

it.each([
  ["1-800-555-0100", "18005550100"],
  ["(800) 555-0100", "8005550100"],
  ["+44 20 7946 0000", "+442079460000"],
  ["+44 (0)20 7946 0000", "+442079460000"],
  ["(0)20 7946 0000", "02079460000"],
  ["800.555.0100 ext. 12", "8005550100"],
  ["800 555 0100 x7", "8005550100"],
  ["800 555 0100 #7", "8005550100"],
  ["711", "711"],
  // Italy keeps the zero, so it is not clear what to dial.
  ["+39 (0)6 1234567", null],
  ["1-800-HEALTH", null],
  ["800 555 0100 or 800 555 0101", null],
  ["8005550100 8005550101", null],
  ["1-800-555-0100 / 0101", null],
  ["800 555 0100/0101", null],
  ["ask at the office", null],
  ["", null],
])("dials %j as %j", (phone, number) => {
  expect(dialable(phone)).toBe(number);
});
