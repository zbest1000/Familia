import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MeasuringDay,
  Reading,
  TypedReading,
  bmiOfReading,
  newestFirst,
  numbersOf,
} from "../src/index.js";

const weight = (value: number, unit: "kg" | "lb" = "kg") =>
  ({ kind: "weight", typed: { value, unit } }) as const;
const pressure = (systolic: number, diastolic: number) =>
  ({ kind: "blood_pressure", systolic, diastolic }) as const;
const rate = (perMinute: number) => ({ kind: "heart_rate", perMinute }) as const;
const canBeTyped = (reading: unknown) => TypedReading.safeParse(reading).success;

describe("what can be typed", () => {
  it.each([
    ...[weight(20), weight(650), weight(45, "lb"), weight(1430, "lb"), weight(70.25)],
    ...[pressure(40, 10), pressure(300, 250), pressure(120, 80)],
    ...[rate(20), rate(300)],
  ])("takes %j", (reading) => expect(TypedReading.parse(reading)).toEqual(reading));

  it.each([
    ...[weight(19.99), weight(650.01), weight(44, "lb"), weight(70.255)],
    ...[pressure(301, 80), pressure(120, 9), pressure(120.5, 80)],
    // The two in the wrong fields, or the same number twice.
    ...[pressure(80, 120), pressure(100, 100)],
    ...[rate(19), rate(301), rate(60.5)],
    { kind: "blood_pressure", systolic: 120 },
    { ...rate(60), target: 60 },
    { kind: "glucose", value: 5 },
  ])("refuses %j", (reading) => expect(canBeTyped(reading)).toBe(false));

  it("takes a weight from elsewhere with all its decimals", () => {
    expect(Reading.parse(weight(20.09414))).toEqual(weight(20.09414));
  });
});

describe("the day", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00Z") }));
  afterEach(() => vi.useRealTimers());

  // Where it is latest on earth, the 16th has begun.
  it.each(["1900-01-01", "2024-02-29", "2026-06-15", "2026-06-16"])("takes %s", (day) =>
    expect(MeasuringDay.safeParse(day).success).toBe(true),
  );
  it.each(["2026-06-17", "1899-12-31", "2025-02-29", "2026-06", "2026", "", "15.06.2026"])(
    "refuses %j",
    (day) => expect(MeasuringDay.safeParse(day).success).toBe(false),
  );
});

it("puts the newest day first, and on one day the one that was added last", () => {
  const entry = (measuredOn: string, createdAt: string) => ({ measuredOn, createdAt });
  const old = entry("2025-01-01", "2026-06-15T09:00:00Z");
  const morning = entry("2026-06-15", "2026-06-15T08:00:00Z");
  const evening = entry("2026-06-15", "2026-06-15T20:00:00Z");
  expect([morning, old, evening].sort(newestFirst)).toEqual([evening, morning, old]);
});

describe("the BMI", () => {
  it("goes with a weight, from any unit", () => {
    expect(bmiOfReading(weight(70), { value: 175, unit: "cm" })).toBe(22.9);
    expect(bmiOfReading(weight(154.32, "lb"), { value: 68.9, unit: "in" })).toBe(22.9);
  });

  it("is nothing without a height, or for something else", () => {
    expect(bmiOfReading(weight(70), null)).toBeNull();
    expect(bmiOfReading(rate(60), { value: 175, unit: "cm" })).toBeNull();
  });
});

it("gives the numbers of a drawing in one unit", () => {
  expect(numbersOf(weight(154.32, "lb"), "kg")).toEqual([70]);
  expect(numbersOf(weight(154.32, "lb"), "lb")).toEqual([154.32]);
  expect(numbersOf(pressure(120, 80), "kg")).toEqual([120, 80]);
  expect(numbersOf(rate(61), "lb")).toEqual([61]);
});
