import { describe, expect, it } from "vitest";

import {
  CycleAnswers,
  type CycleBleeding,
  cyclesOf,
  inCycleOrder,
  isEmptyCycleDay,
  isPeriodDay,
  isWithinDays,
  periodsOf,
  shiftCycleDay,
  shiftMonth,
  summarizeCycles,
  weeksOfMonth,
} from "../src/cycle.js";

const NOTHING: CycleAnswers = { bleeding: null, body: [], mood: [], pain: null };

/** Bleeding on so many days in a row. */
const bleeds = (start: string, days = 5, bleeding: CycleBleeding = "medium") =>
  Array.from({ length: days }, (_, i) => ({ date: shiftCycleDay(start, i), bleeding }));

/** Periods whose cycles have these lengths. The last one is the period after them. */
function history(start: string, lengths: number[], periodDays = 5) {
  const starts = lengths.reduce(
    (all, days) => [...all, shiftCycleDay(all.at(-1) ?? start, days)],
    [start],
  );
  return starts.flatMap((one) => bleeds(one, periodDays));
}

describe("a day", () => {
  it("can leave out every answer, and is then empty", () => {
    expect(CycleAnswers.parse(NOTHING)).toEqual(NOTHING);
    expect(isEmptyCycleDay(NOTHING)).toBe(true);
    // No bleeding and no pain are answers.
    expect(isEmptyCycleDay({ ...NOTHING, bleeding: "none" })).toBe(false);
    expect(isEmptyCycleDay({ ...NOTHING, pain: 0 })).toBe(false);
    expect(isEmptyCycleDay({ ...NOTHING, mood: ["calm"] })).toBe(false);
    expect(isEmptyCycleDay({ ...NOTHING, body: ["tired"] })).toBe(false);
  });

  it.each([
    { pain: 11 },
    { pain: -1 },
    { pain: 1.5 },
    { bleeding: "a lot" },
    { body: ["hiccups"] },
    { mood: ["normal"] },
    { notes: "text" },
  ])("refuses %o", (wrong) => {
    expect(CycleAnswers.safeParse({ ...NOTHING, ...wrong }).success).toBe(false);
  });

  it("has its answers in one order, each once", () => {
    const day = { ...NOTHING, body: ["tired", "cramps", "tired"], mood: ["sad", "calm"] };
    expect(inCycleOrder(day as CycleAnswers)).toEqual({
      ...NOTHING,
      body: ["cramps", "tired"],
      mood: ["calm", "sad"],
    });
  });

  it("belongs to a period with light, medium or heavy bleeding only", () => {
    const all = ["none", "spotting", "light", "medium", "heavy", null] as const;
    expect(all.filter((bleeding) => isPeriodDay({ bleeding }))).toEqual([
      "light",
      "medium",
      "heavy",
    ]);
  });
});

describe("days and months", () => {
  it("go over the end of a month, a leap day and a clock change", () => {
    expect(shiftCycleDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftCycleDay("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftCycleDay("2027-03-14", -14)).toBe("2027-02-28");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -13)).toBe("2024-12");
  });

  it("fill whole weeks, from Sunday or Monday", () => {
    const sunday = weeksOfMonth("2026-12", 0); // starts on a Tuesday
    expect(sunday[0]?.slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(weeksOfMonth("2026-12", 1)[0]?.slice(0, 2)).toEqual([null, "2026-12-01"]);
    for (const month of ["2026-02", "2026-03", "2028-02", "2027-08"]) {
      for (const start of [0, 1] as const) {
        const weeks = weeksOfMonth(month, start);
        expect(weeks.every((week) => week.length === 7)).toBe(true);
        const days = weeks.flat().filter((day) => day !== null);
        expect(days[0]).toBe(`${month}-01`);
        expect(shiftCycleDay(days.at(-1) ?? "", 1)).toBe(`${shiftMonth(month, 1)}-01`);
        expect(new Set(days).size).toBe(days.length);
      }
    }
    // Four weeks exactly: February 2026 starts on a Sunday.
    expect(weeksOfMonth("2026-02", 0)).toHaveLength(4);
  });
});

describe("periods", () => {
  it("are none without bleeding, and none from spotting", () => {
    expect(periodsOf([])).toEqual([]);
    expect(periodsOf(bleeds("2026-01-01", 3, "spotting"))).toEqual([]);
    expect(periodsOf(bleeds("2026-01-01", 3, "none"))).toEqual([]);
  });

  it("go from the first to the last day, in whatever order the days come", () => {
    const days = bleeds("2026-01-01", 4).reverse();
    expect(periodsOf(days)).toEqual([{ start: "2026-01-01", end: "2026-01-04", days: 4 }]);
  });

  it("stay one when days in between were not entered", () => {
    const days = [...bleeds("2026-01-01", 1), ...bleeds("2026-01-05", 1)];
    expect(periodsOf(days)).toEqual([{ start: "2026-01-01", end: "2026-01-05", days: 5 }]);
  });

  it("are two once seven days in between had no bleeding", () => {
    const after = (days: number) =>
      periodsOf([...bleeds("2026-01-01", 1), ...bleeds(shiftCycleDay("2026-01-01", days), 1)]);
    expect(after(7)).toHaveLength(1);
    expect(after(8)).toHaveLength(2);
  });
});

describe("cycles", () => {
  const leftOut = (lengths: number[]) =>
    cyclesOf(periodsOf(history("2026-01-01", lengths, 1))).map((cycle) => cycle.leftOut);

  it("go to the day before the next period, and the last one is not full", () => {
    const cycles = cyclesOf(periodsOf(history("2026-01-01", [28, 30])));
    expect(cycles).toEqual([
      { start: "2026-01-01", end: "2026-01-28", days: 28, periodDays: 5, leftOut: null },
      { start: "2026-01-29", end: "2026-02-27", days: 30, periodDays: 5, leftOut: null },
    ]);
  });

  it("are listed but not used when longer than 90 days", () => {
    expect(leftOut([90])).toEqual([null]);
    expect(leftOut([91])).toEqual(["long"]);
  });

  it("are listed but not used when shorter than 15 days, nor is the one after", () => {
    expect(leftOut([15])).toEqual([null]);
    expect(leftOut([14])).toEqual(["short"]);
    expect(leftOut([28, 14, 14, 28, 28])).toEqual([null, "short", "short", "after_short", null]);
    expect(leftOut([14, 91])).toEqual(["short", "long"]);
  });
});

describe("the summary", () => {
  it("has no estimate before there are two full cycles", () => {
    expect(summarizeCycles([], "2026-01-01")).toEqual({
      lastStart: null,
      cycles: [],
      usual: null,
      estimate: null,
    });
    for (const lengths of [[], [28]]) {
      const { usual, estimate, cycles, lastStart } = summarizeCycles(
        history("2026-01-01", lengths),
        "2026-03-01",
      );
      expect([usual, estimate, cycles.length]).toEqual([null, null, lengths.length]);
      expect(lastStart).toBe(shiftCycleDay("2026-01-01", lengths[0] ?? 0));
    }
  });

  it("does not count a cycle that is too long among the two", () => {
    const { usual, estimate, cycles } = summarizeCycles(
      history("2026-01-01", [28, 120]),
      "2026-06-01",
    );
    expect([usual, estimate, cycles.length]).toEqual([null, null, 2]);
  });

  describe("with only the first and the last day of each period entered", () => {
    const starts = ["2026-10-01", "2026-10-29", "2026-11-26"];
    /** Each period lasts from its first day to `days` later. */
    const entered = (days: number, alsoAfter: number[] = []) =>
      starts.flatMap((start) =>
        [0, ...alsoAfter, days].flatMap((after) => bleeds(shiftCycleDay(start, after), 1)),
      );

    it("is right when they are up to 7 days apart", () => {
      const { usual, cycles, lastStart, estimate } = summarizeCycles(entered(7), "2026-12-05");
      expect(cycles.map(({ days }) => days)).toEqual([28, 28]);
      expect(usual).toEqual({ cycleDays: 28, shortest: 28, longest: 28, periodDays: 8 });
      expect(lastStart).toBe("2026-11-26");
      expect(estimate?.period).toEqual({ start: "2026-12-24", end: "2026-12-31" });
    });

    it("calls nothing usual and estimates nothing when they are 8 days apart", () => {
      const { usual, cycles, estimate } = summarizeCycles(entered(8), "2026-12-05");
      expect(cycles.map(({ days, leftOut }) => [days, leftOut])).toEqual([
        [8, "short"],
        [20, "after_short"],
        [8, "short"],
        [20, "after_short"],
        [8, "short"],
      ]);
      expect([usual, estimate]).toEqual([null, null]);
    });

    it("is right again with the days in between, as the page asks for", () => {
      const { usual, lastStart } = summarizeCycles(entered(8, [4]), "2026-12-05");
      expect(usual).toEqual({ cycleDays: 28, shortest: 28, longest: 28, periodDays: 9 });
      expect(lastStart).toBe("2026-11-26");
    });
  });

  it("estimates the next period from the person's own cycles", () => {
    // Starts: 1 January, 29 January, 26 February.
    const { lastStart, usual, estimate } = summarizeCycles(
      history("2026-01-01", [28, 28]),
      "2026-03-01",
    );
    expect(lastStart).toBe("2026-02-26");
    expect(usual).toEqual({ cycleDays: 28, shortest: 28, longest: 28, periodDays: 5 });
    expect(estimate).toEqual({
      period: { start: "2026-03-26", end: "2026-03-30" },
      // Days 10 to 17 of the cycle.
      fertile: { start: "2026-03-07", end: "2026-03-14" },
      isOver: false,
    });
  });

  it("widens the days that someone may get pregnant when their cycles differ", () => {
    const { usual, estimate } = summarizeCycles(history("2026-01-01", [26, 32]), "2026-03-01");
    expect(usual).toMatchObject({ cycleDays: 29, shortest: 26, longest: 32 });
    // Days 8 to 21, from 28 February.
    expect(estimate?.fertile).toEqual({ start: "2026-03-07", end: "2026-03-20" });
  });

  it("starts them on the first day at the earliest", () => {
    const fertile = (days: number) =>
      summarizeCycles(history("2026-01-01", [days, days], 1), "2026-01-20").estimate?.fertile;
    expect(fertile(15)).toEqual({ start: "2026-01-31", end: "2026-02-03" });
    // Too short to be used.
    expect(fertile(14)).toBeUndefined();
  });

  it("uses the middle one, so that one odd cycle hardly matters", () => {
    const { usual } = summarizeCycles(history("2026-01-01", [28, 60, 29]), "2026-05-01");
    expect(usual?.cycleDays).toBe(29);
    // Half a day is rounded up.
    const halves = summarizeCycles(history("2026-01-01", [28, 29]), "2026-05-01");
    expect(halves.usual?.cycleDays).toBe(29);
  });

  it("uses the newest six cycles only, and lists all", () => {
    const lengths = [40, 40, 40, 28, 28, 28, 28, 28, 28];
    const { usual, cycles } = summarizeCycles(history("2025-01-01", lengths), "2026-01-01");
    expect(usual).toMatchObject({ cycleDays: 28, longest: 28 });
    expect(cycles).toHaveLength(9);
  });

  it("leaves a period that may still go on out of what is usual", () => {
    const days = [...history("2026-01-01", [28, 28]), ...bleeds("2026-03-26", 1)];
    expect(summarizeCycles(days, "2026-03-26").usual?.periodDays).toBe(5);
  });

  it("says when the estimated days are over and no period was entered", () => {
    const isOver = (today: string) =>
      summarizeCycles(history("2026-01-01", [28, 28]), today).estimate?.isOver;
    expect(isOver("2026-03-30")).toBe(false);
    expect(isOver("2026-03-31")).toBe(true);
  });

  it("changes when a day is taken out, and does not change what it gets", () => {
    const days = history("2026-01-01", [28, 28]);
    const before = JSON.stringify(days);
    summarizeCycles(days, "2026-03-01");
    expect(JSON.stringify(days)).toBe(before);
    const corrected = days.filter(({ date }) => date !== "2026-01-29");
    expect(summarizeCycles(corrected, "2026-03-01").cycles.map((c) => c.days)).toEqual([29, 27]);
  });
});

it("knows the first and the last day as part of some days", () => {
  const days = { start: "2026-01-02", end: "2026-01-04" };
  const all = ["2026-01-01", "2026-01-02", "2026-01-04", "2026-01-05"];
  expect(all.map((day) => isWithinDays(day, days))).toEqual([false, true, true, false]);
  expect(isWithinDays("2026-01-02", null)).toBe(false);
});
