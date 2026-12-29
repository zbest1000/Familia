// Which days are read, and how the numbers of a health app become ours. The time zone is one
// where the clocks change, so that a day can have 23 or 25 hours.

import { afterAll, expect, it, vi } from "vitest";

import {
  daysToRead,
  lowAndHigh,
  measuredSince,
  minutesWithin,
  pressureOf,
  sleepOf,
  stepsOf,
  weightOf,
} from "../src/lib/health-days";

vi.stubEnv("TZ", "America/New_York"); // before any date below
afterAll(() => void vi.unstubAllEnvs());

const at = (text: string) => new Date(text); // where the person is
const NOW = at("2026-05-14T09:30:00");

it("reads the last 30 days the first time, and today only until now", () => {
  const days = daysToRead(null, NOW);
  expect(days).toHaveLength(30);
  expect(days[0]?.day).toBe("2026-04-15");
  expect(days.at(-1)).toEqual({ day: "2026-05-14", start: at("2026-05-14T00:00:00"), end: NOW });
});

it("reads from three days before the last time after that, and not without an end", () => {
  const daysSince = (last: string) => daysToRead({ at: at(last).toISOString() }, NOW);
  expect(daysSince("2026-05-12T23:59:00").map(({ day }) => day)).toEqual([
    ...["2026-05-09", "2026-05-10", "2026-05-11", "2026-05-12", "2026-05-13", "2026-05-14"],
  ]);
  expect(daysSince("2026-05-14T09:00:00")).toHaveLength(4);
  expect(daysSince("2020-01-01T00:00:00")).toHaveLength(90);
  // A phone whose clock was wrong.
  expect(daysSince("2027-01-01T00:00:00")).toHaveLength(4);
});

it("gives each day its own length when the clocks change", () => {
  const days = daysToRead(null, at("2026-03-20T12:00:00"));
  const [shorter, next] = days.filter(({ day }) => day >= "2026-03-08");
  expect(shorter?.day).toBe("2026-03-08");
  expect((Number(shorter?.end) - Number(shorter?.start)) / 3_600_000).toBe(23);
  expect(next?.start).toEqual(shorter?.end);
});

it("counts a night for the day after it", () => {
  const nights = daysToRead(null, NOW, true);
  expect(nights.at(-1)).toEqual({ day: "2026-05-14", start: at("2026-05-13T18:00:00"), end: NOW });
  expect(nights.at(-2)).toEqual({
    day: "2026-05-13",
    start: at("2026-05-12T18:00:00"),
    end: at("2026-05-13T18:00:00"),
  });
  // In the evening it goes on to 18:00 of that day.
  expect(daysToRead(null, at("2026-05-14T22:00:00"), true).at(-1)?.end).toEqual(
    at("2026-05-14T18:00:00"),
  );
});

it("looks for weights that came late", () => {
  expect(measuredSince(null, NOW)).toEqual(at("2026-04-14T00:00:00"));
  const last = { at: at("2026-05-01T10:00:00").toISOString() };
  expect(measuredSince(last, NOW)).toEqual(at("2026-04-01T00:00:00"));
});

it("counts an hour once that both a phone and a watch saw", () => {
  const night = { start: at("2026-05-13T18:00:00"), end: at("2026-05-14T18:00:00") };
  const slept = (from: string, to: string) => ({ start: at(from), end: at(to) });
  expect(
    minutesWithin(night, [
      slept("2026-05-14T02:00:00", "2026-05-14T06:00:00"),
      slept("2026-05-13T23:00:00", "2026-05-14T03:00:00"),
      slept("2026-05-14T02:30:00", "2026-05-14T02:45:00"),
      slept("2026-05-14T13:00:00", "2026-05-14T13:20:00"),
      // Only the part of this day counts.
      slept("2026-05-13T17:00:00", "2026-05-13T18:10:00"),
      slept("2026-05-12T23:00:00", "2026-05-13T06:00:00"),
    ]),
  ).toBe(7 * 60 + 20 + 10);
  expect(minutesWithin(night, [])).toBe(0);
});

it("leaves a day out if there is nothing, and doesn't write 0", () => {
  expect([
    ...[stepsOf("2026-05-14", undefined), stepsOf("2026-05-14", 0), sleepOf("2026-05-14", 0)],
    ...[
      lowAndHigh("heart_rate", "2026-05-14", 0, 0),
      lowAndHigh("spo2", "2026-05-14", 1, undefined),
    ],
  ]).toEqual([[], [], [], [], []]);
});

it("writes numbers as people do", () => {
  const day = "2026-05-14";
  expect(stepsOf(day, 5120.4)).toEqual([{ day, metric: "steps", value: 5120 }]);
  expect(sleepOf(day, 431.6)).toEqual([{ day, metric: "sleep_minutes", value: 432 }]);
  expect(lowAndHigh("heart_rate", day, 51.7, 133)).toEqual([
    { day, metric: "heart_rate_low", value: 52 },
    { day, metric: "heart_rate_high", value: 133 },
  ]);
  expect(lowAndHigh("spo2", day, 94.99999999999999, 98.55)[0]?.value).toBe(95);

  const time = at("2026-05-14T23:30:00");
  expect(weightOf("ABC", time, "lb", { kg: 70, lb: 154.32358 })).toEqual({
    id: "abc",
    measuredOn: day,
    reading: { kind: "weight", typed: { unit: "lb", value: 154.32 } },
  });
  expect(pressureOf("abc", time, 121.4, 78.6)).toEqual({
    id: "abc",
    measuredOn: day,
    reading: { kind: "blood_pressure", systolic: 121, diastolic: 79 },
  });
});
