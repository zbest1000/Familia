// The rules for reminders on the phone: what is planned, when, and how a typed time is read.

import {
  momentsBetween,
  remindersOnDay,
  type PlannedReminder,
  type Reminder,
} from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  clockToType,
  readValues,
  timeToShow,
  saysTheSame,
  typedClock,
  valuesOf,
} from "../src/lib/reminders/form";
import { changesFrom, inZone, isOwn, notesOf } from "../src/lib/reminders/planning";
import { nextInWords, scheduleInWords, timeAndDays } from "../src/lib/reminders/words";

const NOW = new Date("2026-03-01T12:00:00.000Z");

/** As the API makes a plan from one reminder. */
function planOf(
  { times, zone, days = 14 }: { times: string[]; zone: string; days?: number },
  now = NOW,
  some: Partial<PlannedReminder> = {},
) {
  const schedule = { kind: "times" as const, times, weekdays: [1, 2, 3, 4, 5, 6, 7] };
  const upTo = new Date(now.getTime() + days * 86_400_000);
  const planned = momentsBetween((day) => remindersOnDay(schedule, day), {
    timeZone: zone,
    after: now,
    upTo,
  }).map((moment): PlannedReminder => {
    const id = `water@${moment.local}`;
    return { id, reminderId: "water", kind: "water", text: null, ...moment, ...some };
  });
  return { timeZone: zone, until: upTo.toISOString(), planned };
}

describe("the notifications of a plan", () => {
  it("never say anything about their health", () => {
    const secret = "Take the Secretol";
    const planned = (["own", "dose", "checkup", "visit"] as const).map(
      (kind, at): PlannedReminder => ({
        ...{ id: kind, reminderId: "secret-id", kind, text: kind === "own" ? secret : null },
        ...{ at: `2026-03-02T0${at}:00:00.000Z`, local: `2026-03-02T0${at}:00` },
      }),
    );
    const notes = notesOf({ timeZone: "UTC", until: "", planned }, NOW);
    expect(notes.map(({ title }) => title)).toEqual([
      "It's time for a reminder that you wrote yourself.",
      "Time for a dose.",
      "You have a checkup to review.",
      "You have a visit tomorrow.",
    ]);
    expect(JSON.stringify(notes)).not.toMatch(/Secretol|secret-id/);
    expect(notes.map(({ id }) => isOwn(id))).toEqual([true, false, false, false]);
  });

  it("are 64 at most, the next ones, and the last one says that no more will come", () => {
    const clocks = Array.from({ length: 12 }, (_, at) => `${String(at + 8).padStart(2, "0")}:00`);
    const plan = planOf({ times: clocks, zone: "Europe/Berlin" });
    expect(plan.planned.length).toBeGreaterThan(64);
    const notes = notesOf(plan, NOW);
    expect(notes).toHaveLength(64);
    expect(notes[0]).toMatchObject({ local: "2026-03-01T14:00", body: null });
    expect(notes.filter(({ body }) => body !== null)).toEqual([notes.at(-1)]);
    expect(notes.at(-1)?.body).toContain("Open");
  });

  it("leave out what is over, and show two of one kind at one time once", () => {
    const plan = planOf({ times: ["08:00"], zone: "UTC", days: 3 });
    const later = new Date("2026-03-03T08:00:00.000Z");
    const twice = { ...plan, planned: plan.planned.flatMap((one) => [one, { ...one, id: "b" }]) };
    expect(notesOf(twice, later).map(({ local }) => local)).toEqual(["2026-03-04T08:00"]);
    expect(notesOf({ ...plan, planned: [], until: null }, NOW)).toEqual([]);
  });

  it("have a visit that is weeks ahead, also after what comes again and again", () => {
    const [visit] = planOf({ times: ["09:00"], zone: "UTC", days: 1 }, NOW, { kind: "visit" })
      .planned as [PlannedReminder];
    const onDay20 = { ...visit, at: "2026-03-20T09:00:00.000Z", local: "2026-03-20T09:00" };
    const water = planOf({ times: ["08:00"], zone: "UTC", days: 2 });
    const notes = notesOf({ ...water, planned: [...water.planned, onDay20] }, NOW);
    expect(notes.map(({ id, body }) => [id, body?.slice(0, 4) ?? null])).toEqual([
      ["water@2026-03-02T08:00", null],
      ["water@2026-03-03T08:00", "Open"],
      ["visit@2026-03-20T09:00", null],
    ]);
  });

  it("ask for the app where the plan ends if nothing in it comes again and again", () => {
    const visit = planOf({ times: ["09:00"], zone: "UTC", days: 1 }, NOW, { kind: "visit" });
    const until = "2026-03-15T08:59:00.000Z";
    const open = {
      ...{ id: "open", title: "Reminders", body: expect.stringContaining("Open"), zone: "UTC" },
      // In the morning, and not after the plan.
      ...{ at: "2026-03-14T09:00:00.000Z", local: "2026-03-14T09:00" },
    };
    const kinds = { ...visit, until };
    expect(notesOf(kinds, NOW)).toEqual([expect.objectContaining({ body: null }), open]);
    // Such as with doses that begin later.
    expect(notesOf({ ...kinds, planned: [] }, NOW)).toEqual([open]);
    expect(notesOf({ ...kinds, planned: [], until: "2026-03-15T09:00:00.000Z" }, NOW)).toEqual([
      expect.objectContaining({ local: "2026-03-15T09:00" }),
    ]);
  });
});

describe("the clock on the wall", () => {
  const at = (zone: string, now: string, times = ["08:00"]) =>
    notesOf(planOf({ times, zone, days: 3 }, new Date(now)), new Date(now)).map((note) => [
      note.local,
      note.at,
    ]);

  it("stays when summer time begins and ends", () => {
    expect(at("America/New_York", "2026-03-07T00:00:00Z")).toEqual([
      ["2026-03-07T08:00", "2026-03-07T13:00:00.000Z"],
      ["2026-03-08T08:00", "2026-03-08T12:00:00.000Z"],
      ["2026-03-09T08:00", "2026-03-09T12:00:00.000Z"],
    ]);
    expect(at("Europe/Berlin", "2026-10-24T00:00:00Z").map(([, moment]) => moment)).toEqual([
      "2026-10-24T06:00:00.000Z",
      "2026-10-25T07:00:00.000Z",
      "2026-10-26T07:00:00.000Z",
    ]);
  });

  it("comes later for a time that is skipped, and once for one that comes twice", () => {
    expect(at("America/New_York", "2026-03-08T05:00:00Z", ["02:30"])[0]).toEqual([
      "2026-03-08T03:30",
      "2026-03-08T07:30:00.000Z",
    ]);
    const autumn = at("America/New_York", "2026-11-01T04:00:00Z", ["01:30"]);
    expect(autumn.filter(([local]) => local?.startsWith("2026-11-01"))).toEqual([
      ["2026-11-01T01:30", "2026-11-01T05:30:00.000Z"],
    ]);
  });

  it("is that of the place where the phone is now", () => {
    const notes = notesOf(planOf({ times: ["08:00"], zone: "America/New_York", days: 3 }), NOW);
    expect(notes.map((note) => note.at)).toEqual([
      "2026-03-01T13:00:00.000Z",
      "2026-03-02T13:00:00.000Z",
      "2026-03-03T13:00:00.000Z",
    ]);
    // They land in Tokyo, where it is 9:30 on Monday already.
    const moved = inZone(notes, "Asia/Tokyo", new Date("2026-03-02T00:30:00.000Z"));
    expect(moved).toEqual([{ ...notes[2], at: "2026-03-02T23:00:00.000Z", zone: "Asia/Tokyo" }]);
  });
});

it("changes only what is different on the phone", () => {
  const notes = notesOf(planOf({ times: ["08:00"], zone: "UTC", days: 4 }), NOW);
  const [first, second, third, fourth] = notes as [
    (typeof notes)[0],
    (typeof notes)[0],
    (typeof notes)[0],
    (typeof notes)[0],
  ];
  expect(changesFrom(notes, notes)).toEqual({ remove: [], add: [] });
  const moved = { ...second, at: "2026-03-03T09:00:00.000Z" };
  expect(changesFrom([first, second, third], [first, moved, fourth])).toEqual({
    remove: [second.id, third.id],
    add: [moved, fourth],
  });
});

describe("a typed time", () => {
  it.each([
    ["8:30", "08:30"],
    ["08.30", "08:30"],
    ["20:30", "20:30"],
    ["0:05", "00:05"],
    ["8:30 pm", "20:30"],
    [" 8 P.M. ", "20:00"],
    ["12 am", "00:00"],
    ["12:15pm", "12:15"],
    ["8:30\u202fAM", "08:30"],
  ])("%s is %s", (typed, clock) => expect(typedClock(typed)).toBe(clock));

  it.each([
    "",
    "8",
    "24:00",
    "8:60",
    "13 pm",
    "0 am",
    "8:3",
    "8:30 xm",
    "am",
    "pm 8",
    "8:30 pm 9",
    "-8:30",
  ])("%s is none", (typed) => expect(typedClock(typed)).toBeNull());

  it("can be read again as it is written for each country", () => {
    for (const locale of ["en-US", "en-GB", "en-CA", "en-AU", "en-IN", "en-DK", "en-ZA"]) {
      for (const clock of ["00:00", "08:05", "12:00", "23:45"]) {
        expect(typedClock(clockToType(locale, clock)), `${locale} ${clock}`).toBe(clock);
      }
    }
  });
});

it.each([
  ["8:30 PM", "8:30 pm", true],
  [" 8:30pm", "8:30 PM", true],
  ["8:30 p.m.", "8:30 PM", true],
  ["20:30", "8:30 PM", false],
  ["8 PM", "8:00 PM", false],
  ["8:00", "8:00 AM", false],
])("%s and %s say the same: %s", (typed, said, is) => expect(saysTheSame(typed, said)).toBe(is));

describe("the form", () => {
  const start = valuesOf("en-US", null);
  const wrong = (some: Partial<typeof start>) => {
    const read = readValues("en-US", { ...start, kind: "walk", times: ["8:00 AM"], ...some });
    return "wrong" in read ? read.wrong.field : read.value;
  };

  it("finds what is wrong", () => {
    expect(wrong({ kind: null })).toBe("kind");
    expect(wrong({ kind: "own", text: "  " })).toBe("text");
    expect(wrong({ kind: "own", text: "a".repeat(101) })).toBe("text");
    expect(wrong({ kind: "own", text: "\u200b" })).toBe("text");
    expect(wrong({ times: ["8:00 AM", ""] })).toBe("times");
    expect(wrong({ weekdays: [] })).toBe("weekdays");
    const every = { when: "every" as const };
    for (const minutes of ["", "29", "721", "1.5"]) {
      expect(wrong({ ...every, minutes })).toBe("minutes");
    }
    expect(wrong({ ...every, from: "x" })).toBe("from");
    expect(wrong({ ...every, to: "x" })).toBe("to");
    expect(wrong({ ...every, from: "5:00 PM", to: "9:00 AM" })).toBe("to");
  });

  it("gives back what was saved", () => {
    const weekdays = [1, 3];
    const schedules: Reminder["schedule"][] = [
      { kind: "times", times: ["08:00", "20:30"], weekdays },
      { kind: "every", minutes: 90, from: "09:00", to: "17:00", weekdays },
    ];
    for (const schedule of schedules) {
      const saved: Reminder = {
        ...{ id: "a", kind: "own", text: "Call Ben", schedule, isOn: true },
        ...{ byEmail: true, next: null },
      };
      expect(readValues("en-US", valuesOf("en-US", saved))).toEqual({
        value: { kind: "own", text: "Call Ben", schedule, byEmail: true },
      });
    }
  });

  it("is said in words", () => {
    const times = { kind: "times" as const, times: ["08:00", "12:00", "20:00"] };
    expect(scheduleInWords("en-US", { ...times, weekdays: [1, 2, 3, 4, 5, 6, 7] })).toBe(
      "Every day at 8:00\u00a0AM, 12:00\u00a0PM and 8:00\u00a0PM",
    );
    const every = { kind: "every" as const, minutes: 60, from: "09:00", to: "17:00" };
    expect(scheduleInWords("en-GB", { ...every, weekdays: [1, 5] })).toBe(
      "Monday and Friday, Every hour, 09:00 to 17:00",
    );
  });

  it("is short to look at, and nobody has to turn minutes into hours", () => {
    const every = (minutes: number, weekdays: number[]) =>
      timeAndDays("en-US", { kind: "every", minutes, from: "09:00", to: "17:00", weekdays });
    expect(every(120, [1, 2, 3, 4, 5])).toEqual({
      ...{ time: "Every 2 hours", days: "9:00\u00a0AM to 5:00\u00a0PM, Monday to Friday" },
    });
    expect(every(60, [6, 7])).toEqual({
      ...{ time: "Every hour", days: "9:00\u00a0AM to 5:00\u00a0PM, Sat and Sun" },
    });
    expect(every(90, [1, 2, 3, 4, 5, 6, 7])).toEqual({
      ...{ time: "Every 90 minutes", days: "9:00\u00a0AM to 5:00\u00a0PM, every day" },
    });
  });

  it("never has AM or PM alone in the next line, also not in the line with the next one", () => {
    const next = (locale: string) =>
      nextInWords(locale, () => "Today", { local: "2026-03-08T18:30" });
    expect(next("en-US")).toBe("Next: Today at 6:30\u00a0PM");
    expect(next("en-CA")).toMatch(/6:30\u00a0p\.m\.$/);
    // Where they type it, a space is a space.
    expect(valuesOf("en-US", null).from).toBe("9:00 AM");
  });

  it("shows a time as this phone has it, of 12 or 24 hours", () => {
    expect([timeToShow("en-US"), timeToShow("en-GB")]).toEqual(["8:30 PM", "20:30"]);
  });
});
