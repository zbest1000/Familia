import { expect, it } from "vitest";

import { datesFor } from "../src/exports/packet-dates";

it("ends a day, a month and a year when they end where the person is", () => {
  const over = (
    zone: string | null,
    time: string,
    precision: "day" | "month" | "year",
    now: string,
  ) => datesFor("US", zone).isOver(`${time}T00:00:00.000Z`, precision, new Date(now));
  // 4 PM in Los Angeles on 31 December, when the new year has begun in UTC.
  const now = "2027-01-01T00:30:00.000Z";
  for (const precision of ["day", "month", "year"] as const) {
    expect(over("America/Los_Angeles", "2026-12-31", precision, now)).toBe(false);
    expect(over("UTC", "2026-12-31", precision, now)).toBe(true);
    expect(over("Pacific/Auckland", "2027-01-01", precision, now)).toBe(false);
  }
  expect(over("America/Los_Angeles", "2026-12-30", "day", now)).toBe(true);
  expect(over(null, "2026-12-31", "day", now)).toBe(true);
  // With a time it is a moment, which is the same everywhere.
  const dates = datesFor("US", "America/Los_Angeles");
  expect(dates.isOver("2026-12-31T16:00:00.000-08:00", "time", new Date(now))).toBe(true);
  expect(dates.isOver(null, "day", new Date(now))).toBe(false);
});
