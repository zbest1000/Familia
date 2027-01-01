import { afterEach, describe, expect, it, vi } from "vitest";

import { MOST_TRIES, waitAfter, waitLeft } from "../src/lib/lock/waits";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const at = (ms: number, boot: string | null = "one") => ({ boot, ms });

afterEach(() => vi.useRealTimers());

describe("waits after wrong tries", () => {
  it("grow, and all ten take nearly three hours", () => {
    const all = Array.from({ length: MOST_TRIES }, (_, count) => waitAfter(count));
    expect(all).toEqual([
      ...[0, 0, 0, 30_000, MINUTE, 5 * MINUTE, 15 * MINUTE, 30 * MINUTE, HOUR, HOUR],
    ]);
    expect(all.reduce((sum, ms) => sum + ms, 0)).toBe(2 * HOUR + 51 * MINUTE + 30_000);
  });

  it.each([-1, 2.5, Number.NaN, 10, 1e9])("%d makes no sense, so it waits the longest", (count) =>
    expect(waitAfter(count)).toBe(HOUR),
  );

  it("are over after just that long", () => {
    const tries = { count: 3, last: at(1000) };
    expect(waitLeft(tries, at(1000))).toEqual({ ms: 30_000, isAnew: false });
    expect(waitLeft(tries, at(30_999))).toEqual({ ms: 1, isAnew: false });
    expect(waitLeft(tries, at(31_000))).toEqual({ ms: 0, isAnew: false });
    expect(waitLeft(tries, at(9_000_000))).toEqual({ ms: 0, isAnew: false });
  });

  it("don't care about the clock on the wall", () => {
    const tries = { count: 4, last: at(0) };
    vi.useFakeTimers();
    for (const day of ["2020-01-01", "2040-01-01"]) {
      vi.setSystemTime(new Date(day));
      expect(waitLeft(tries, at(10_000)).ms).toBe(50_000);
    }
  });

  it.each([
    ["the phone was started again", at(0), at(20, "two")],
    ["the phone doesn't say which start it is", at(0, null), at(70_000, null)],
    ["nobody knows the time", at(0), null],
    ["nobody knows when the last one was", null, at(0)],
    ["the time went back", at(500), at(400)],
  ])("begin again in full if %s", (_, last, now) =>
    expect(waitLeft({ count: 4, last }, now)).toEqual({ ms: MINUTE, isAnew: true }),
  );

  it("are nothing before the third, also then", () => {
    expect(waitLeft({ count: 2, last: null }, null)).toEqual({ ms: 0, isAnew: false });
  });
});
