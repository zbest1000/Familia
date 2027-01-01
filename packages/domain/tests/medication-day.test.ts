import { describe, expect, it } from "vitest";

import {
  dayOfDoses,
  type DoseSchedule,
  DoseSchedule as Schedule,
  dosesBySchedule,
  dosesOnDay,
  doseTimeAt,
  DoseTime,
  estimateRefill,
  EVERY_WEEKDAY,
  firstOpenDoseDay,
  needsRefillSoon,
  RefillInput,
  type SavedMark,
  scheduleVersion,
  type ScheduleVersion,
  typedAmount,
  typedHours,
} from "../src/index.js";

const times = (...all: string[]): DoseSchedule => ({
  kind: "times",
  times: all,
  weekdays: EVERY_WEEKDAY,
});
const from = (
  begin: string,
  schedule: DoseSchedule,
  to: string | null = null,
): ScheduleVersion => ({
  schedule,
  from: begin,
  to,
});
const always = { startDate: null, stopDate: null };
const mark = (dueAt: string, state: "taken" | "skipped", more: Partial<SavedMark> = {}) => ({
  ...{ id: `mark ${dueAt}`, at: dueAt, dueAt, state },
  markedAt: new Date(`${dueAt}:00.000Z`),
  ...more,
});

describe("DoseSchedule", () => {
  it("puts times and days in order, each once", () => {
    const messy = { kind: "times", times: ["20:00", "08:00", "20:00"], weekdays: [7, 1, 1] };
    expect(Schedule.parse(messy)).toEqual({
      kind: "times",
      times: ["08:00", "20:00"],
      weekdays: [1, 7],
    });
  });

  it.each([
    { kind: "times", times: [], weekdays: [1] },
    { kind: "times", times: ["08:00"], weekdays: [] },
    { kind: "times", times: ["24:00"], weekdays: [1] },
    { kind: "times", times: ["8:00"], weekdays: [1] },
    { kind: "times", times: ["08:00"], weekdays: [0] },
    { kind: "interval", everyHours: 0, first: "2026-03-01T08:00" },
    { kind: "interval", everyHours: 1.5, first: "2026-03-01T08:00" },
    { kind: "interval", everyHours: 8, first: "2026-02-30T08:00" },
    { kind: "as_needed", times: ["08:00"] },
  ])("refuses %o", (wrong) => {
    expect(Schedule.safeParse(wrong).success).toBe(false);
  });
});

it.each(["2026-02-30T08:00", "2026-03-01T24:00", "2026-03-01", "2026-03-01T08:00Z", ""])(
  "%s is not a time on the wall",
  (text) => expect(DoseTime.safeParse(text).success).toBe(false),
);

it("takes amounts such as half a pill, and no others that can't be counted", () => {
  const of = (onHand: number, perDose: number) =>
    RefillInput.safeParse({ kind: "amount", onHand, perDose }).success;
  expect([of(20, 0.5), of(0, 1), of(1.1, 0.001)]).toEqual([true, true, true]);
  expect([of(-1, 1), of(20, 0), of(20, 0.0001), of(Infinity, 1)]).toEqual(Array(4).fill(false));
});

it("knows what the clock shows where the person is", () => {
  const moment = new Date("2026-03-01T03:30:00.000Z");
  expect(doseTimeAt(moment, "America/New_York")).toBe("2026-02-28T22:30");
  expect(doseTimeAt(moment, "Asia/Kolkata")).toBe("2026-03-01T09:00");
  // Midnight is 00, never 24.
  expect(doseTimeAt(new Date("2026-03-01T05:00:00.000Z"), "America/New_York")).toBe(
    "2026-03-01T00:00",
  );
});

describe("dosesBySchedule", () => {
  it("has the chosen times on the chosen days", () => {
    const schedule: DoseSchedule = { kind: "times", times: ["08:00", "20:00"], weekdays: [1, 7] };
    // A Sunday, a Monday and a Tuesday
    expect(dosesBySchedule(schedule, "2026-03-01")).toEqual([
      "2026-03-01T08:00",
      "2026-03-01T20:00",
    ]);
    expect(dosesBySchedule(schedule, "2026-03-02")).toHaveLength(2);
    expect(dosesBySchedule(schedule, "2026-03-03")).toEqual([]);
  });

  it("counts hours from the first dose, also over days, and never before it", () => {
    const every = (everyHours: number): DoseSchedule => ({
      kind: "interval",
      everyHours,
      first: "2026-03-01T06:00",
    });
    expect(dosesBySchedule(every(8), "2026-02-28")).toEqual([]);
    expect(dosesBySchedule(every(8), "2026-03-01")).toEqual([
      ...["2026-03-01T06:00", "2026-03-01T14:00", "2026-03-01T22:00"],
    ]);
    expect(dosesBySchedule(every(10), "2026-03-02")).toEqual([
      ...["2026-03-02T02:00", "2026-03-02T12:00", "2026-03-02T22:00"],
    ]);
    expect(dosesBySchedule(every(48), "2026-03-02")).toEqual([]);
    expect(dosesBySchedule(every(48), "2026-03-03")).toEqual(["2026-03-03T06:00"]);
  });

  it("keeps the time on the clock when the clocks change", () => {
    // In New York they went forward on March 8, 2026.
    const schedule: DoseSchedule = { kind: "interval", everyHours: 24, first: "2026-03-07T08:00" };
    expect(dosesBySchedule(schedule, "2026-03-08")).toEqual(["2026-03-08T08:00"]);
    expect(dosesBySchedule(schedule, "2026-03-09")).toEqual(["2026-03-09T08:00"]);
  });

  it("has none for what is taken as needed", () => {
    expect(dosesBySchedule({ kind: "as_needed" }, "2026-03-01")).toEqual([]);
  });
});

describe("dosesOnDay", () => {
  it("changes only the doses to come", () => {
    const versions = [
      from("2026-03-01T00:00", times("08:00", "20:00"), "2026-03-05T12:00"),
      from("2026-03-05T12:00", times("09:00", "21:00")),
    ];
    const day = (one: string) => dosesOnDay(versions, always, one).map((at) => at.slice(11));
    expect(day("2026-02-28")).toEqual([]);
    expect(day("2026-03-04")).toEqual(["08:00", "20:00"]);
    expect(day("2026-03-05")).toEqual(["08:00", "21:00"]);
    expect(day("2026-03-06")).toEqual(["09:00", "21:00"]);
  });

  it("has none before they began or after they stopped, as far as that is known", () => {
    const versions = [from("2026-01-01T00:00", times("08:00"))];
    const taken = {
      startDate: { value: "2026-03", precision: "month" as const },
      stopDate: { value: "2026-04-10", precision: "day" as const },
    };
    const count = (day: string) => dosesOnDay(versions, taken, day).length;
    expect(
      ["2026-02-28", "2026-03-01", "2026-04-10", "2026-04-11"].map((day) => count(day)),
    ).toEqual([0, 1, 1, 0]);
  });
});

it("a saved schedule begins and ends by the clock", () => {
  const saved = {
    schedule: times("08:00"),
    startedAt: new Date("2026-03-01T15:00:00.000Z"),
    endedAt: new Date("2026-03-04T02:00:00.000Z"),
    timeZone: "America/New_York",
    endedTimeZone: null,
  };
  expect(scheduleVersion({ ...saved, wholeFirstDay: false })).toMatchObject({
    from: "2026-03-01T10:00",
    to: "2026-03-03T21:00",
  });
  expect(scheduleVersion({ ...saved, wholeFirstDay: true, endedAt: null })).toMatchObject({
    from: "2026-03-01T00:00",
    to: null,
  });
});

describe("after a trip, a schedule ends by the clock where the person is then", () => {
  const [tokyo, newYork, losAngeles] = ["Asia/Tokyo", "America/New_York", "America/Los_Angeles"];
  /** Began on March 1. Ended at `endedAt` in `there`, where new times may begin at once. */
  const dosesOf = (
    [home, there]: [string, string],
    endedAt: string,
    [before, after]: [DoseSchedule, DoseSchedule?],
  ) => {
    const end = new Date(endedAt);
    const old = scheduleVersion({
      ...{ schedule: before, startedAt: new Date("2026-03-01T12:00:00.000Z"), endedAt: end },
      ...{ wholeFirstDay: true, timeZone: home, endedTimeZone: there },
    });
    const next =
      after &&
      scheduleVersion({
        ...{ schedule: after, startedAt: end, endedAt: null },
        ...{ wholeFirstDay: false, timeZone: there, endedTimeZone: null },
      });
    const versions = next ? [old, next] : [old];
    return (day: string) => dosesOnDay(versions, always, day).map((at) => at.slice(11));
  };

  it("to the east of there: no dose after the stop", () => {
    // 9:00 on March 5 in Los Angeles, which is 2:00 on March 6 in Tokyo.
    const stopped = "2026-03-05T17:00:00.000Z";
    const on = dosesOf([tokyo, losAngeles], stopped, [times("08:00", "20:00")]);
    expect([on("2026-03-04"), on("2026-03-05"), on("2026-03-06")]).toEqual([
      ["08:00", "20:00"],
      ["08:00"],
      [],
    ]);
  });

  it("to the west of there: no dose before the stop is lost", () => {
    // 10:00 on March 5 in Tokyo, which is 17:00 on March 4 in Los Angeles.
    const stopped = "2026-03-05T01:00:00.000Z";
    const on = dosesOf([losAngeles, tokyo], stopped, [times("08:00", "20:00")]);
    expect([on("2026-03-04"), on("2026-03-05"), on("2026-03-06")]).toEqual([
      ["08:00", "20:00"],
      ["08:00"],
      [],
    ]);
  });

  it("new times take over at once, without a gap or both", () => {
    const change: [DoseSchedule, DoseSchedule] = [times("08:00", "12:00"), times("11:00", "20:00")];
    // 10:00 on March 5 in Los Angeles, and then in New York.
    const west = dosesOf([newYork, losAngeles], "2026-03-05T18:00:00.000Z", change);
    const east = dosesOf([losAngeles, newYork], "2026-03-05T15:00:00.000Z", change);
    for (const on of [west, east]) {
      expect(on("2026-03-04")).toEqual(["08:00", "12:00"]);
      expect(on("2026-03-05")).toEqual(["08:00", "11:00", "20:00"]);
      expect(on("2026-03-06")).toEqual(["11:00", "20:00"]);
    }
  });
});

describe("dayOfDoses", () => {
  const due = ["2026-03-01T08:00", "2026-03-01T20:00"];
  const states = (marks: SavedMark[], today: string) =>
    dayOfDoses("m", due, marks, today).map(({ at, state }) => [at.slice(11), state]);

  it("says not recorded only once the day is over", () => {
    expect(states([], "2026-03-01")).toEqual([
      ["08:00", "open"],
      ["20:00", "open"],
    ]);
    expect(states([mark("2026-03-01T08:00", "taken")], "2026-03-02")).toEqual([
      ["08:00", "taken"],
      ["20:00", "not_recorded"],
    ]);
  });

  it("keeps a mark of a dose that is no longer on the schedule, and what was taken as needed", () => {
    const marks = [
      mark("2026-03-01T12:00", "skipped"),
      { ...mark("2026-03-01T09:30", "taken"), dueAt: null },
    ];
    expect(states(marks, "2026-03-01")).toEqual([
      ["08:00", "open"],
      ["09:30", "taken"],
      ["12:00", "skipped"],
      ["20:00", "open"],
    ]);
    expect(dayOfDoses("m", [], marks, "2026-03-01").map(({ asNeeded }) => asNeeded)).toEqual([
      true,
      false,
    ]);
  });
});

describe("estimateRefill", () => {
  const counted = {
    ...{ onHand: 5, perDose: 1, timeZone: "UTC" },
    countedAt: new Date("2026-03-01T12:00:00.000Z"),
  };
  const versions = [from("2026-02-01T00:00", times("08:00", "20:00"))];
  const estimate = (marks: SavedMark[], now: string, more: object = {}) =>
    estimateRefill({ ...counted, ...more }, versions, always, marks, now);

  it("finds the first day with too few for a dose", () => {
    // One on March 1, two on March 2 and 3, and none is left on March 4.
    expect(estimate([], "2026-03-01T12:00")).toEqual({ left: 5, on: "2026-03-04" });
    expect(estimate([], "2026-03-02T09:00")).toEqual({ left: 3, on: "2026-03-04" });
    expect(estimate([], "2026-03-10T09:00")).toEqual({ left: 0, on: "2026-03-04" });
  });

  it("does not count what was skipped, or was gone before they counted", () => {
    const skipped = [mark("2026-03-01T20:00", "skipped"), mark("2026-03-02T08:00", "skipped")];
    expect(estimate(skipped, "2026-03-02T09:00")).toEqual({ left: 5, on: "2026-03-05" });
    const early = [
      mark("2026-03-01T20:00", "taken", { markedAt: new Date("2026-03-01T11:00:00.000Z") }),
    ];
    expect(estimate(early, "2026-03-01T21:00").left).toBe(5);
  });

  it("counts parts of a pill exactly", () => {
    expect(estimate([], "2026-03-01T12:00", { onHand: 0.3, perDose: 0.1 })).toEqual({
      left: 0.3,
      on: "2026-03-03",
    });
  });

  it("gives no date without dose times, but knows what was taken", () => {
    const taken = [{ ...mark("2026-03-01T13:00", "taken"), dueAt: null }];
    const asNeeded = [from("2026-02-01T00:00", { kind: "as_needed" })];
    expect(estimateRefill(counted, asNeeded, always, taken, "2026-03-02T09:00")).toEqual({
      left: 4,
      on: null,
    });
    expect(estimate([], "2026-03-01T12:00", { onHand: 100_000 }).on).toBeNull();
  });
});

it("a refill is due soon from 7 days on, and also once the day is over", () => {
  const soon = (daysLeft: number | null, isCurrent = true) =>
    needsRefillSoon({
      isCurrent,
      refill: { kind: "date", on: "2026-03-01", refillOn: "2026-03-01", daysLeft, left: null },
    });
  expect([8, 7, 0, -1].map((days) => soon(days))).toEqual([false, true, true, true]);
  // Nobody knows the day, it is not taken now, or there is no refill.
  expect([soon(null), soon(0, false)]).toEqual([false, false]);
  expect(needsRefillSoon({ isCurrent: true, refill: null })).toBe(false);
});

it("keeps yesterday open for late marks until 4:00 AM", () => {
  const first = (clock: string) => firstOpenDoseDay(`2027-01-01T${clock}`);
  expect(["00:00", "03:59"].map(first)).toEqual(["2026-12-31", "2026-12-31"]);
  expect(["04:00", "23:59"].map(first)).toEqual(["2027-01-01", "2027-01-01"]);
});

it("reads typed amounts, and none that could mean two numbers", () => {
  expect(["0.5", "0,5", " 30 ", "0", "1.125"].map(typedAmount)).toEqual([0.5, 0.5, 30, 0, 1.125]);
  for (const wrong of ["1,000", "", " ", "-1", "1e3", "two", "1.0005", ".5"]) {
    expect(typedAmount(wrong)).toBeNaN();
  }
});

it("reads typed hours from 1 to four weeks", () => {
  expect(["1", " 8 ", "672"].map(typedHours)).toEqual([1, 8, 672]);
  expect(["0", "673", "", "1.5", "-8", "1e2"].map(typedHours)).toEqual(Array(6).fill(null));
});
