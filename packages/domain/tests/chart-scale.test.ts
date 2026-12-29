import { describe, expect, it } from "vitest";

import { heightIn, leastSpan, placesOf, ticksFor } from "../src/index.js";

describe("a chart", () => {
  it("has round numbers beside it, from the highest, around every value", () => {
    for (const values of [[70, 71.5], [121, 79, 130], [61]]) {
      const ticks = ticksFor(values, leastSpan("blood_pressure", "kg"));
      expect([...ticks].sort((a, b) => b - a)).toEqual(ticks);
      expect(ticks[0]).toBeGreaterThanOrEqual(Math.max(...values));
      expect(ticks.at(-1)).toBeLessThanOrEqual(Math.min(...values));
    }
  });

  it("spans enough that a small change doesn't look like a large one", () => {
    expect(leastSpan("weight", "kg")).toBe(10);
    expect(leastSpan("weight", "lb")).toBe(20);
    const ticks = ticksFor([70, 70.5], leastSpan("weight", "kg"));
    expect((ticks[0] ?? 0) - (ticks.at(-1) ?? 0)).toBeGreaterThanOrEqual(10);
  });

  it("has the highest number at the top, and the days as far apart as they are, inside the edges", () => {
    expect([heightIn([80, 70, 60], 80), heightIn([80, 70, 60], 60)]).toEqual([0, 100]);
    const places = placesOf(["2026-05-01", "2026-05-02", "2026-05-11"]);
    expect(places.map((place) => Math.round(place))).toEqual([2, 12, 98]);
  });
});
