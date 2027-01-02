import { type DayRefill, type DoseSchedule, EVERY_WEEKDAY } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  readRefill,
  readTimes,
  type RefillForm,
  refillFormOf,
  type TimesForm,
  timesFormOf,
} from "../src/index";

const times = (some: Partial<TimesForm>) => readTimes({ ...timesFormOf(null), ...some });
const refill = (some: Partial<RefillForm>) => readRefill({ ...refillFormOf(null), ...some });
/** Which field a problem is about. */
const wrongIn = (read: ReturnType<typeof times> | ReturnType<typeof refill>) =>
  "problem" in read ? read.problem.id : null;

describe("dose times", () => {
  it("begin with one empty time, every day, and nothing chosen", () => {
    expect(timesFormOf(null)).toEqual({
      ...{ kind: "", times: [""], weekdays: EVERY_WEEKDAY, hours: "", firstDay: "", firstTime: "" },
    });
  });

  it.each<DoseSchedule>([
    { kind: "times", times: ["08:00", "20:00"], weekdays: [1, 3] },
    { kind: "interval", everyHours: 48, first: "2026-05-14T09:30" },
    { kind: "as_needed" },
  ])("are the same after they were in the form: $kind", (schedule) => {
    expect(readTimes(timesFormOf(schedule))).toEqual({ value: schedule });
  });

  it("say at which field something is missing", () => {
    expect(wrongIn(times({}))).toBe("kind-times");
    expect(wrongIn(times({ kind: "times", times: ["08:00", ""] }))).toBe("time-1");
    expect(wrongIn(times({ kind: "times", times: ["24:00"] }))).toBe("time-0");
    expect(wrongIn(times({ kind: "times", times: ["08:00"], weekdays: [] }))).toBe("weekday-1");
    const every = { kind: "interval", hours: "8", firstDay: "2026-05-14", firstTime: "08:00" };
    const interval = (some: Partial<TimesForm>) => times({ ...(every as TimesForm), ...some });
    expect(wrongIn(interval({}))).toBeNull();
    for (const hours of ["", "0", "673", "1.5"]) expect(wrongIn(interval({ hours }))).toBe("hours");
    expect(wrongIn(interval({ firstDay: "2026-02-30" }))).toBe("firstDay");
    expect(wrongIn(interval({ firstTime: "" }))).toBe("firstTime");
  });
});

describe("a refill", () => {
  const amount: DayRefill = {
    ...{ kind: "amount", onHand: 30, perDose: 0.5 },
    ...{ refillOn: "2026-06-01", daysLeft: 10, left: 12.5 },
  };

  it("by date, or by how many there are", () => {
    expect(refill({ kind: "date", on: "2026-06-01" })).toEqual({
      value: { kind: "date", on: "2026-06-01" },
    });
    expect(refill({ kind: "amount", onHand: "30", perDose: "0,5" })).toEqual({
      value: { kind: "amount", onHand: 30, perDose: 0.5 },
    });
  });

  it("begins with what is left now, and not with what was counted", () => {
    expect(refillFormOf(amount)).toMatchObject({ kind: "amount", onHand: "12.5", perDose: "0.5" });
    expect(refillFormOf({ ...amount, left: null })).toMatchObject({ onHand: "30" });
  });

  it("says at which field something is missing", () => {
    expect(wrongIn(refill({}))).toBe("refill-date");
    expect(wrongIn(refill({ kind: "date", on: "" }))).toBe("refillOn");
    expect(wrongIn(refill({ kind: "amount", onHand: "many", perDose: "1" }))).toBe("onHand");
    expect(wrongIn(refill({ kind: "amount", onHand: "30", perDose: "" }))).toBe("perDose");
    const zero = refill({ kind: "amount", onHand: "30", perDose: "0" });
    expect(zero).toEqual({
      problem: { id: "perDose", message: "Enter a number that is more than 0." },
    });
  });
});
