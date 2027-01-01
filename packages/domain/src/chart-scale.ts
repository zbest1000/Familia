// Where the points of a chart go. The drawing is 100 wide and 100 high, whatever its size on the
// screen is. The website and the phone app draw the same chart.

import type { MeasurementKind } from "./measurement.js";

/** The least that the chart spans from the bottom to the top. */
const LEAST = { weight: { kg: 10, lb: 20 }, blood_pressure: 40, heart_rate: 20 } as const;
export const leastSpan = (kind: MeasurementKind, unit: "kg" | "lb"): number =>
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  kind === "weight" ? LEAST.weight[unit] : LEAST[kind];

/** Round steps between two lines, so that the numbers beside them are easy to read. */
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
const MOST_STEPS = 4;

/**
 * The numbers beside the chart, the highest first. They are evenly spaced, every value is
 * between the first and the last, and they span at least `least`: otherwise a change of a few
 * grams would look like a cliff.
 */
export function ticksFor(values: number[], least: number): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const spare = Math.max(0, least - (high - low)) / 2;
  const [from, to] = [Math.max(0, low - spare), high + spare];
  const first = (step: number) => Math.floor(from / step);
  const last = (step: number) => Math.ceil(to / step);
  const step = STEPS.find((one) => last(one) - first(one) <= MOST_STEPS) ?? 500;
  const count = Math.max(1, last(step) - first(step));
  return Array.from({ length: count + 1 }, (_, i) => (first(step) + count - i) * step);
}

/** From the bottom (100) to the top (0) of the drawing. */
export function heightIn(ticks: number[], value: number): number {
  const [top = 1, bottom = 0] = [ticks[0], ticks.at(-1)];
  return round(((top - value) / (top - bottom)) * 100);
}

const EDGE = 2;

/** Each day at its place in time, a little inside the edges. All on one day: in the middle. */
export function placesOf(days: string[]): number[] {
  const times = days.map((day) => Date.parse(day));
  const [from, to] = [Math.min(...times), Math.max(...times)];
  return times.map((time) =>
    from === to ? 50 : round(EDGE + ((time - from) / (to - from)) * (100 - 2 * EDGE)),
  );
}

const round = (place: number) => Number(place.toFixed(2));
