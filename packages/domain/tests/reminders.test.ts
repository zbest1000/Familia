import { describe, expect, it } from "vitest";

import {
  clocksOf,
  doseTimeAt,
  EVERY_WEEKDAY,
  momentOf,
  momentsBetween,
  planDueReminders,
  ReminderInput,
  ReminderSchedule,
  remindersOnDay,
} from "../src/index.js";

const NEW_YORK = "America/New_York";
const times = (all: string[], weekdays = EVERY_WEEKDAY): ReminderSchedule => ({
  kind: "times",
  times: all,
  weekdays,
});
const every = (minutes: number, from: string, to: string): ReminderSchedule => ({
  kind: "every",
  ...{ minutes, from, to, weekdays: EVERY_WEEKDAY },
});
const between = (schedule: ReminderSchedule, timeZone: string, after: string, upTo: string) =>
  momentsBetween((day) => remindersOnDay(schedule, day), {
    ...{ timeZone, after: new Date(after), upTo: new Date(upTo) },
  });
const ats = (...args: Parameters<typeof between>) => between(...args).map(({ at }) => at);

describe("the times of a day", () => {
  it("begin at the first time, and never go past the last", () => {
    expect(clocksOf(every(45, "09:00", "11:00"))).toEqual(["09:00", "09:45", "10:30"]);
    expect(clocksOf(every(60, "09:00", "11:00"))).toEqual(["09:00", "10:00", "11:00"]);
    expect(clocksOf(every(720, "09:00", "11:00"))).toEqual(["09:00"]);
    expect(clocksOf(every(30, "23:00", "23:59"))).toEqual(["23:00", "23:30"]);
  });

  it("are only on the chosen days of the week", () => {
    const schedule = times(["08:00", "20:00"], [1, 7]);
    // March 8, 2026 was a Sunday.
    expect(remindersOnDay(schedule, "2026-03-08")).toEqual([
      "2026-03-08T08:00",
      "2026-03-08T20:00",
    ]);
    expect(remindersOnDay(schedule, "2026-03-09")).toHaveLength(2);
    expect(remindersOnDay(schedule, "2026-03-10")).toEqual([]);
  });
});

describe("what can be saved", () => {
  const whole = {
    ...{ kind: "walk", text: null, schedule: times(["08:00"]), isOn: true, byEmail: false },
  };
  it("puts times and days in order, each once", () => {
    const schedule = times(["20:00", "08:00", "20:00"], [7, 1, 7]);
    expect(ReminderSchedule.parse(schedule)).toEqual(times(["08:00", "20:00"], [1, 7]));
  });
  it.each([
    times([]),
    times(["8:00"]),
    times(["24:00"]),
    times(["08:00"], []),
    times(["08:00"], [0]),
    times(["08:00"], [8]),
    every(29, "09:00", "10:00"),
    every(721, "09:00", "10:00"),
    every(30.5, "09:00", "10:00"),
    every(30, "10:00", "10:00"),
    every(30, "22:00", "06:00"),
    { ...every(30, "09:00", "10:00"), times: ["08:00"] },
  ])("refuses %j", (schedule) => {
    expect(ReminderSchedule.safeParse(schedule).success).toBe(false);
  });
  it("has a text only if it is the person's own", () => {
    const ok = (some: object) => ReminderInput.safeParse({ ...whole, ...some }).success;
    expect(ok({})).toBe(true);
    expect(ok({ text: "Stretch" })).toBe(false);
    expect(ok({ kind: "own" })).toBe(false);
    expect(ok({ kind: "own", text: " Stretch " })).toBe(true);
    expect(ok({ kind: "own", text: " \u200b " })).toBe(false);
    expect(ok({ kind: "own", text: "a\u202eb" })).toBe(false);
    expect(ok({ kind: "own", text: "x".repeat(101) })).toBe(false);
    expect(ok({ kind: "dose" })).toBe(false);
  });
});

describe("time zones", () => {
  it.each([
    [NEW_YORK, "2026-01-15T13:00:00.000Z"],
    [NEW_YORK, "2026-07-15T12:00:00.000Z"],
    ["Asia/Kolkata", "2026-01-15T02:30:00.000Z"],
    ["Asia/Kathmandu", "2026-01-15T02:15:00.000Z"],
    // The day there began on another day in UTC.
    ["Pacific/Kiritimati", "2026-01-14T18:00:00.000Z"],
    ["Pacific/Pago_Pago", "2026-01-15T19:00:00.000Z"],
    ["UTC", "2026-01-15T08:00:00.000Z"],
  ])("8 o'clock in %s is %s", (zone, at) => {
    const day = at.startsWith("2026-07") ? "2026-07-15" : "2026-01-15";
    expect(momentOf(`${day}T08:00`, zone)).toEqual({ at, local: `${day}T08:00` });
  });

  it("the end of a stretch counts and its beginning doesn't, so none is sent twice", () => {
    const daily = times(["08:00"]);
    const [first, second] = ["2026-01-15T13:00:00.000Z", "2026-01-16T13:00:00.000Z"];
    expect(ats(daily, NEW_YORK, "2026-01-15T12:59:59.999Z", first)).toEqual([first]);
    expect(ats(daily, NEW_YORK, first, second)).toEqual([second]);
    expect(ats(daily, NEW_YORK, first, "2026-01-16T12:59:59.999Z")).toEqual([]);
    expect(ats(daily, NEW_YORK, first, first)).toEqual([]);
  });
});

describe("when the clocks change", () => {
  it("8 o'clock stays 8 o'clock", () => {
    // In New York on March 8 and November 1, 2026.
    expect(ats(times(["08:00"]), NEW_YORK, "2026-03-07T00:00:00Z", "2026-03-09T00:00:00Z")).toEqual(
      ["2026-03-07T13:00:00.000Z", "2026-03-08T12:00:00.000Z"],
    );
    expect(ats(times(["08:00"]), NEW_YORK, "2026-10-31T00:00:00Z", "2026-11-02T00:00:00Z")).toEqual(
      ["2026-10-31T12:00:00.000Z", "2026-11-01T13:00:00.000Z"],
    );
  });

  it("a time that is skipped comes an hour later, once", () => {
    expect(momentOf("2026-03-08T02:30", NEW_YORK)).toEqual({
      ...{ at: "2026-03-08T07:30:00.000Z", local: "2026-03-08T03:30" },
    });
    const night = every(30, "01:30", "03:30");
    const all = between(night, NEW_YORK, "2026-03-08T05:00:00Z", "2026-03-08T12:00:00Z");
    expect(all.map(({ local }) => local.slice(-5))).toEqual(["01:30", "03:00", "03:30"]);
  });

  it("a time that comes twice counts once, the first time", () => {
    expect(ats(times(["01:30"]), NEW_YORK, "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z")).toEqual(
      ["2026-11-01T05:30:00.000Z"],
    );
  });

  it("holds where the clocks change by half an hour, or at midnight", () => {
    // Lord Howe Island, on October 4, 2026 from 2:00 to 2:30.
    expect(momentOf("2026-10-04T02:15", "Australia/Lord_Howe").local).toBe("2026-10-04T02:45");
    // Beirut, on March 29, 2026 from 0:00 to 1:00.
    const zone = "Asia/Beirut";
    expect(momentOf("2026-03-29T00:30", zone).local).toBe("2026-03-29T01:30");
    expect(momentOf("2026-03-29T08:00", zone).local).toBe("2026-03-29T08:00");
  });

  // Close to six thousand times are checked. A busy machine needs more than the usual five seconds.
  it(
    "every time of two years, in many places, shows the clock that was asked for",
    { timeout: 60_000 },
    () => {
      const zones = [NEW_YORK, "Europe/Berlin", "Australia/Lord_Howe", "Pacific/Auckland"];
      for (const zone of zones) {
        const all = between(
          ...[times(["08:00", "23:59"]), zone, "2026-01-01T00:00:00Z", "2027-12-31T00:00:00Z"],
        );
        expect(all.length).toBeGreaterThanOrEqual(2 * 728);
        for (const { at, local } of all) expect(doseTimeAt(new Date(at), zone)).toBe(local);
        expect(all.every(({ local }) => /T(08:00|23:59)$/.test(local))).toBe(true);
      }
    },
  );
});

describe("the ends of months", () => {
  const days = (from: string, to: string) =>
    between(times(["08:00"]), "UTC", from, to).map(({ local }) => local.slice(0, 10));
  it("skip no day and invent none", () => {
    expect(days("2027-02-27T00:00:00Z", "2027-03-02T00:00:00Z")).toEqual([
      ...["2027-02-27", "2027-02-28", "2027-03-01"],
    ]);
    expect(days("2028-02-28T00:00:00Z", "2028-03-02T00:00:00Z")).toEqual([
      ...["2028-02-28", "2028-02-29", "2028-03-01"],
    ]);
    expect(days("2026-12-31T00:00:00Z", "2027-01-02T00:00:00Z")).toEqual([
      ...["2026-12-31", "2027-01-01"],
    ]);
  });
});

describe("what is due from a day on", () => {
  const at = (now: string, timeZone = "UTC", days = 8) => ({
    ...{ timeZone, now: new Date(now), upTo: new Date(Date.parse(now) + days * 86_400_000) },
  });
  /** Due from the day that is given on. */
  const from = (all: Record<string, string>) => (day: string) =>
    Object.keys(all).filter((key) => all[key]! <= day);

  it("comes on the next morning if it is due already", () => {
    const dueOn = from({ old: "2020-01-01" });
    const early = planDueReminders(dueOn, {}, at("2026-01-15T08:59:59Z"));
    expect(early).toEqual({ old: "2026-01-15" });
    expect(planDueReminders(dueOn, {}, at("2026-01-15T09:00:00Z"))).toEqual({ old: "2026-01-16" });
    // It is still the 14th in New York, and the 15th in Tokyo.
    const night = "2026-01-15T03:00:00Z";
    expect(planDueReminders(dueOn, {}, at(night, NEW_YORK))).toEqual({ old: "2026-01-15" });
    expect(planDueReminders(dueOn, {}, at(night, "Asia/Tokyo"))).toEqual({ old: "2026-01-16" });
  });

  it("comes once, however often it is planned", () => {
    const dueOn = from({ old: "2020-01-01", soon: "2026-01-18" });
    const first = planDueReminders(dueOn, {}, at("2026-01-15T12:00:00Z"));
    expect(first).toEqual({ old: "2026-01-16", soon: "2026-01-18" });
    let planned = first;
    for (const day of ["16", "17", "18", "19", "30"]) {
      for (const hour of ["00", "09", "10", "23"]) {
        planned = planDueReminders(dueOn, planned, at(`2026-01-${day}T${hour}:30:00Z`));
        expect(planned, `${day} ${hour}`).toEqual(first);
      }
    }
  });

  it("comes sooner if it is due now and was to be due later", () => {
    const planned = { one: "2026-01-20" };
    const now = at("2026-01-15T12:00:00Z");
    expect(planDueReminders(from({ one: "2026-01-02" }), planned, now)).toEqual({
      one: "2026-01-16",
    });
  });

  it("is forgotten when it isn't due any more, and comes again if it is again", () => {
    const planned = { one: "2026-01-10" };
    const now = at("2026-01-15T12:00:00Z");
    expect(planDueReminders(from({}), planned, now)).toEqual({});
    expect(planDueReminders(from({ one: "2026-01-01" }), {}, now)).toEqual({ one: "2026-01-16" });
  });

  it("isn't planned for after the stretch that was asked for", () => {
    const dueOn = from({ soon: "2026-01-18" });
    expect(planDueReminders(dueOn, {}, at("2026-01-15T12:00:00Z", "UTC", 2))).toEqual({});
  });
});
