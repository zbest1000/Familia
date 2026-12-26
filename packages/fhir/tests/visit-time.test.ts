import { describe, expect, it } from "vitest";

import { fromFhirEncounter, toFhirCondition, toFhirEncounter } from "../src/index.js";

import * as fx from "./fixtures.js";

import type { VisitTimePrecision } from "@familia/domain";

const startOf = (startTime: string, startTimePrecision: VisitTimePrecision) =>
  toFhirEncounter({ ...fx.encounter, startTime, startTimePrecision, endTime: null }, fx.ref).period
    ?.start;

describe("visit times", () => {
  it.each([
    ["year", "2019-01-01T00:00:00.000Z", "2019"],
    ["month", "2019-03-01T00:00:00.000Z", "2019-03"],
    ["day", "2019-03-04T00:00:00.000Z", "2019-03-04"],
    ["day", "2019-03-04T00:00:00Z", "2019-03-04"],
  ] as const)("exports a visit known to the %s", (precision, stored, exported) => {
    expect(startOf(stored, precision)).toBe(exported);
  });

  it.each(["2019", "2019-03", "2019-12-31"])("stores %s as the start of it, in UTC", (start) => {
    const resource = toFhirEncounter(fx.encounter, fx.ref);
    const imported = fromFhirEncounter({ ...resource, period: { start } });
    expect(imported.startTime).toBe(`${start}-01-01`.slice(0, 10) + "T00:00:00.000Z");
    expect(startOf(imported.startTime ?? "", imported.startTimePrecision)).toBe(start);
  });

  it.each([
    "2019-03-04T09:30:00+05:00",
    "2019-01-01T00:00:00+05:00",
    "2018-12-31T23:30:00-11:00",
    "2019-03-04T09:30:00.123Z",
  ])("exports the full time %s exactly as stored", (stored) => {
    expect(startOf(stored, "time")).toBe(stored);
  });

  // Reading one of these in UTC would move the visit by a day, month or year.
  it.each([
    ["year", "2019-01-01T00:00:00+05:00"],
    ["year", "2018-12-31T19:00:00-05:00"],
    ["year", "2019-03-01T00:00:00.000Z"],
    ["month", "2019-03-01T00:00:00+05:00"],
    ["month", "2019-02-28T19:00:00-05:00"],
    ["month", "2019-03-04T00:00:00.000Z"],
    ["day", "2019-03-04T00:00:00+05:00"],
    ["day", "2019-03-04T00:00:00-05:00"],
    ["day", "2019-03-04T09:30:00.000Z"],
  ] as const)("refuses %s precision for %s", (precision, stored) => {
    expect(() => startOf(stored, precision)).toThrow(RangeError);
  });

  it.each(["2019-03-04", "2019", "2019-03-04T09:30:00", "March 4, 2019", "2019-02-30T00:00:00Z"])(
    "refuses %s as a timestamp",
    (value) => {
      expect(() => startOf(value, "time")).toThrow(RangeError);
      expect(() => toFhirCondition({ ...fx.condition, createdAt: value }, fx.ref)).toThrow(
        RangeError,
      );
    },
  );
});
