// The period calendar: turning it on, the month, writing a day down, past cycles, and that nothing
// of it is where the person did not ask for it.

import { CountryCode } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { AccessibilityInfo, BackHandler } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { unsavedDays } from "../src/screens/cycle/drafts";
import { fitsGrid, looksOf, marksOf, weekStartIn } from "../src/screens/cycle/month-looks";

import { button, close, press, pressablesWithoutNameOrRoom, root, show, words } from "./helpers";

import type { CycleAnswers, CycleCalendar, CycleDay } from "@familia/domain";

const { api, window } = vi.hoisted(() => ({
  api: {
    getCycle: vi.fn(),
    getCycleSettings: vi.fn(),
    changeCycleSettings: vi.fn(),
    saveCycleDay: vi.fn(),
    deleteCycleDay: vi.fn(),
    deleteAllCycleDays: vi.fn(),
    pregnancyOnHome: async () => null,
    getHealthProfile: async () => ({ answers: {}, familyHistory: [] }),
    getMedicationDay: async () => ({ doses: [], medications: [] }),
    ...Object.fromEntries(
      [
        "listConditions",
        "listMedications",
        "listAllergies",
        "listImmunizations",
        "listVisits",
        "listLabResults",
      ].map((list) => [list, async () => []]),
    ),
  },
  window: { width: 390, height: 844, scale: 3, fontScale: 1 },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));
vi.mock("react-native", async (original) => ({
  ...(await original<object>()),
  useWindowDimensions: () => window,
}));

const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");

/** What there is at the API. The calls below change it, as the real ones do. */
let there: CycleCalendar;
let version = 0;

const day = (date: string, some: Partial<CycleAnswers> = {}): CycleDay => ({
  ...{ id: `id-${date}`, date, updatedAt: `v${++version}` },
  ...{ bleeding: null, body: [], mood: [], pain: null, ...some },
});
const put = (one: CycleDay) => {
  there.days = [...there.days.filter(({ date }) => date !== one.date), one];
  there.hasDays = true;
  return one;
};
/** The first and the last day of three periods, 28 days apart. */
const THREE_PERIODS = [
  ...["2026-10-17", "2026-10-21", "2026-11-14", "2026-11-18", "2026-12-12", "2026-12-16"],
].map((date) => day(date, { bleeding: "medium" }));

/** An answer that is an error, as the client gives it. */
async function refusal(status: number, body: object = {}): Promise<unknown> {
  const client = new FamiliaClient({
    baseUrl: "https://api.example.com",
    fetch: async () => new Response(JSON.stringify(body), { status }),
  });
  return client.changeCycleSettings({}).catch((err: unknown) => err);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00") });
  Object.assign(window, { width: 390, fontScale: 1 });
  there = { on: true, showOnHome: false, days: [], hasDays: false };
  api.getCycle.mockImplementation(async () => ({ ...there, days: there.on ? there.days : [] }));
  api.getCycleSettings.mockImplementation(async () => there);
  api.changeCycleSettings.mockImplementation(async (change) => Object.assign(there, change));
  api.saveCycleDay.mockImplementation(async ({ ifUpdatedAt: _, date, ...answers }) =>
    put(day(date, answers)),
  );
  api.deleteCycleDay.mockImplementation(async (id) => {
    there.days = there.days.filter((one) => one.id !== id);
  });
  api.deleteAllCycleDays.mockImplementation(async () => {
    there.days = [];
    there.hasDays = false;
  });
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const ROW = "Period calendar";
/** Opens it from Records. */
async function open(me: { country?: "US" | "GB"; testersOnly?: boolean } = {}) {
  await show(<MainNavigator />, { country: "US", ...me });
  await press("Records");
  await press(ROW);
}
const back = () =>
  act(async () => void (BackHandler as unknown as { press: () => boolean }).press());
const isOn = (label: string) => button(label).props.accessibilityState.checked === true;
/** Everything that a screen reader says of the days, in the order of the screen. */
const labels = () =>
  root()
    .findAll((node) => typeof node.type === "string" && node.props.accessibilityLabel)
    .map((node) => String(node.props.accessibilityLabel));

describe("turning it on and off", () => {
  it("is off until they turn it on, and says that nobody else sees it", async () => {
    there.on = false;
    await open();
    expect(words()).toContain("Do you want a period calendar?");
    expect(words()).toContain("Only you see this.");
    expect(words()).not.toMatch(/Estimates|December 2026|Delete all/);
    await press("Turn it on");
    expect(api.changeCycleSettings).toHaveBeenCalledWith({ on: true });
    expect(words()).toContain("December 2026");
    expect(words()).toContain("There is no estimate yet.");
    expect(words()).toContain("Estimates can be wrong. Don't use them as birth control.");
  });

  it("can be turned off again, which keeps the entries and hides them", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    await press("Turn it off");
    expect(words()).toContain("Your earlier entries are still saved.");
    expect(words()).not.toContain("December 2026");
  });

  it("says so if a change can't be saved", async () => {
    await open();
    api.changeCycleSettings.mockRejectedValue(new Error("offline"));
    await press("Show it on Home");
    expect(words()).toContain("We couldn't change this. Try again.");
    expect(isOn("Show it on Home")).toBe(false);
    api.changeCycleSettings.mockResolvedValue({});
    there.showOnHome = true;
    await press("Show it on Home");
    expect(isOn("Show it on Home")).toBe(true);
    expect(words()).not.toContain("We couldn't change this.");
  });

  it("deletes everything only after a second question, also what was not saved", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    await press("Write something for today");
    await press("Mood: Sad");
    await back();
    expect(words()).toContain("Not saved yet\nDecember 20, 2026");
    await press("Delete all entries");
    expect(words()).toContain("Delete everything in this calendar?");
    expect(api.deleteAllCycleDays).not.toHaveBeenCalled();
    // Back answers no, and stays on the screen.
    await back();
    expect(words()).not.toContain("Delete everything in this calendar?");
    expect(words()).toContain("December 2026");
    await press("Delete all entries");
    api.deleteAllCycleDays.mockRejectedValueOnce(new Error("offline"));
    await press("Delete all entries");
    expect(words()).toContain("We couldn't delete it. Try again.");
    await press("Delete all entries");
    expect(words()).toContain("All entries are deleted.");
    expect(words()).not.toMatch(/Not saved yet|Delete all entries/);
  });

  it("says so if it can't be loaded, and never that it is off or empty", async () => {
    api.getCycle.mockRejectedValue(new Error("offline"));
    await open();
    expect(words()).toContain("We couldn't load your calendar.");
    expect(words()).not.toMatch(/Do you want|December 2026/);
    api.getCycle.mockResolvedValue(there);
    await press("Try again");
    expect(words()).toContain("December 2026");
  });
});

describe("the month", () => {
  it("says each day with its day of the week and all that it shows", async () => {
    THREE_PERIODS.forEach(put);
    put(day("2026-12-18", { mood: ["calm"] }));
    await open({ testersOnly: true });
    expect(labels()).toContain("Saturday, December 12, 2026, period");
    expect(labels()).toContain("Friday, December 18, 2026, you wrote something");
    expect(labels()).toContain("Sunday, December 20, 2026, today");
    expect(labels()).toContain(
      "Monday, December 21, 2026, estimated day you may be able to get pregnant",
    );
    // A day to come can be read, but not opened.
    expect(() => button("Friday, December 25, 2026")).toThrow();
    await press("Month after");
    expect(said).toHaveBeenLastCalledWith("January 2027");
    expect(labels()).toContain("Saturday, January 9, 2027, estimated period");
    expect(labels()).toContain("Wednesday, January 13, 2027, estimated period");
    expect(labels()).toContain("Thursday, January 14, 2027");
    await press("Go to today");
    expect(words()).toContain("December 2026");
  });

  it("begins the week as in their country", async () => {
    const firstOf = () =>
      root().find(
        (node) =>
          node.props.importantForAccessibility === "no-hide-descendants" &&
          node.findAllByType("Text" as never).length === 7,
      );
    const letters = () =>
      firstOf()
        .findAllByType("Text" as never)
        .map((node) => String(node.props.children))
        .join("");
    await open({ country: "US" });
    expect(letters()).toBe("SMTWTFS");
    await open({ country: "GB" });
    expect(letters()).toBe("MTWTFSS");
  });

  it("everything in it has a name and is large enough", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Saturday, December 12, 2026, period");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("is a list in words when the text is too large for seven days in a row", async () => {
    Object.assign(window, { fontScale: 3 });
    THREE_PERIODS.forEach(put);
    await open();
    expect(words()).toMatch(
      /newest first\nSunday, December 20, 2026\ntoday\nSaturday, December 19/,
    );
    expect(words()).toContain("Saturday, December 12, 2026\nperiod");
    expect(words()).not.toContain("December 21, 2026");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Month after");
    expect(words()).toContain("None of these days is here yet.");
    await press("Month before");
    await press("Saturday, December 12, 2026, period");
    expect(isOn("Bleeding: Medium")).toBe(true);
  });
});

describe("what no doctor has reviewed", () => {
  it("is there in a test version, with its source", async () => {
    THREE_PERIODS.forEach(put);
    await open({ testersOnly: true });
    expect(words()).toContain("Your next period may be from January 9, 2027 to January 13, 2027.");
    expect(words()).toContain(
      "You may be able to get pregnant from December 21, 2026 to December 28, 2026.",
    );
    expect(words()).toContain("Not yet reviewed by a doctor.");
    expect(words()).toContain("World Health Organization");
    expect(words()).toContain("Estimated days you may be able to get pregnant");
  });

  // Undefined: an API that doesn't know the question yet.
  it.each([false, undefined])("is nowhere in any other version (%s)", async (testersOnly) => {
    THREE_PERIODS.forEach(put);
    await open({ testersOnly } as never);
    expect(words()).toContain("Your next period may be from January 9, 2027");
    expect(words()).not.toMatch(/pregnant|reviewed|World Health/);
    expect(labels().join()).not.toContain("pregnant");
    await press("Your cycles, What your entries add up to");
    expect(words()).not.toMatch(/pregnant|reviewed|World Health/);
  });
});

describe("one day", () => {
  it("is written down, changed and deleted", async () => {
    await open();
    await press("Saturday, December 12, 2026");
    expect(words()).toMatch(/^December 12, 2026\n/);
    await press("Save this day");
    expect(words()).toContain("Nothing is chosen yet.");
    expect(api.saveCycleDay).not.toHaveBeenCalled();
    for (const one of ["Mood: Sad", "Mood: Calm", "Body: Tired", "Bleeding: Medium"]) {
      await press(one);
    }
    // One answer about bleeding, and a second tap takes one back.
    await press("Bleeding: Heavy");
    expect(isOn("Bleeding: Medium")).toBe(false);
    await press("Body: Tired");
    await press("Pain, from 0 to 10: 0 No pain");
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenCalledWith({
      ...{ date: "2026-12-12", bleeding: "heavy", body: [], mood: ["calm", "sad"], pain: 0 },
      ifUpdatedAt: null,
    });
    // Back at the month, which has it.
    expect(said).toHaveBeenLastCalledWith("Saved.");
    expect(words()).toContain("December 2026");
    await press("Saturday, December 12, 2026, period");
    expect(isOn("Bleeding: Heavy") && isOn("Mood: Sad")).toBe(true);
    // Spotting is not a period.
    await press("Bleeding: Spotting");
    const seen = there.days[0]?.updatedAt;
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith(
      expect.objectContaining({ bleeding: "spotting", ifUpdatedAt: seen }),
    );
    await press("Saturday, December 12, 2026, you wrote something");
    await press("Delete this day");
    expect(words()).toContain("Delete what you wrote for this day?");
    await press("Delete this day");
    expect(said).toHaveBeenLastCalledWith("What you wrote for this day is deleted.");
    expect(button("Saturday, December 12, 2026")).toBeTruthy();
  });

  it("keeps what is not saved while they look at other days, and says for which", async () => {
    await open();
    await press("Saturday, December 12, 2026");
    await press("Mood: Happy");
    await back();
    expect(words()).toContain("Not saved yet\nDecember 12, 2026");
    await press("Saturday, December 12, 2026, not saved yet");
    expect(isOn("Mood: Happy")).toBe(true);
    // As it was: then there is nothing to save.
    await press("Mood: Happy");
    await back();
    expect(words()).not.toContain("Not saved yet");
  });

  it("keeps what they chose if it could not be saved, or nobody knows", async () => {
    await open();
    await press("Write something for today");
    await press("Mood: Happy");
    api.saveCycleDay.mockRejectedValueOnce(new Error("offline"));
    await press("Save this day");
    expect(words()).toContain("We don't know if this day was saved.");
    api.saveCycleDay.mockRejectedValueOnce(await refusal(400));
    await press("Save this day");
    expect(words()).toContain("We couldn't save this day.");
    expect(isOn("Mood: Happy")).toBe(true);
  });

  it("never replaces what they have not seen, and lets them choose", async () => {
    await open();
    await press("Write something for today");
    await press("Mood: Happy");
    const theirs = put(day("2026-12-20", { bleeding: "light", pain: 4 }));
    api.saveCycleDay.mockRejectedValueOnce(
      await refusal(409, { error: "changed_since", current: theirs }),
    );
    await press("Save this day");
    expect(words()).toContain("This day was changed somewhere else.");
    expect(words()).toContain("Saved somewhere else: Light, Pain 4");
    expect(isOn("Mood: Happy")).toBe(true);
    // Saving again is now on purpose.
    api.saveCycleDay.mockRejectedValueOnce(await refusal(500));
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith(
      expect.objectContaining({ mood: ["happy"], ifUpdatedAt: theirs.updatedAt }),
    );
    await press("Use what was saved");
    expect(isOn("Mood: Happy")).toBe(false);
    expect(isOn("Bleeding: Light")).toBe(true);
    expect(words()).not.toContain("Saved somewhere else");
  });

  it("is saved as a new one if it was deleted somewhere else", async () => {
    put(day("2026-12-20", { bleeding: "light" }));
    await open();
    await press("Write something for today");
    await press("Bleeding: Heavy");
    there.days = [];
    api.saveCycleDay.mockRejectedValueOnce(await refusal(404));
    await press("Save this day");
    expect(words()).toContain("This day was deleted somewhere else.");
    expect(() => button("Delete this day")).toThrow();
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith(
      expect.objectContaining({ bleeding: "heavy", ifUpdatedAt: null }),
    );
  });

  it("says that it is not saved if the calendar was turned off somewhere else", async () => {
    await open();
    await press("Write something for today");
    await press("Bleeding: Heavy");
    there.on = false;
    api.saveCycleDay.mockRejectedValueOnce(await refusal(409, { error: "cycle_off" }));
    await press("Save this day");
    expect(words()).toContain("The calendar was turned off somewhere else");
    await back();
    expect(words()).toContain("Do you want a period calendar?");
  });

  it("is in the month also if they left before it was saved", async () => {
    await open();
    await press("Write something for today");
    await press("Bleeding: Heavy");
    let answer = () => {};
    api.saveCycleDay.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(put(day("2026-12-20", { bleeding: "heavy" })));
        }),
    );
    await press("Save this day");
    expect(button("Bleeding: Heavy").props.disabled).toBe(true);
    await back();
    await act(async () => answer());
    await vi.waitFor(() => button("Sunday, December 20, 2026, today, period"));
    expect(words()).not.toContain("Not saved yet");
  });
});

describe("past cycles", () => {
  const openPast = async () => {
    await open();
    await press("Your cycles, What your entries add up to");
  };

  it("are listed, with what is usual for this person", async () => {
    THREE_PERIODS.forEach(put);
    await openPast();
    expect(words()).toMatch(/^Your cycles\n/);
    expect(words()).toContain("Usual cycle length\n28 days\nUsual period length\n5 days");
    expect(words()).toContain("Last period started\nDecember 12, 2026");
    expect(words()).toMatch(
      /November 14, 2026 to December 11, 2026\nCycle: 28 days\. Period: 5 days\.\nOctober 17/,
    );
  });

  it("say why one is not used, and nothing about the person", async () => {
    put(day("2026-01-01", { bleeding: "light" }));
    put(day("2026-08-01", { bleeding: "light" }));
    await openPast();
    expect(words()).toContain("This one is longer than 90 days.");
    expect(words()).toContain("Shown after two full cycles");
  });

  it("say that there are none yet, or that it is off, or that they can't be loaded", async () => {
    await openPast();
    expect(words()).toContain("No full cycle yet.");
    expect(words()).toContain("No period entered yet");
    there.on = false;
    await back();
    expect(words()).toContain("Do you want a period calendar?");
    there.on = true;
    await openPast();
    api.getCycle.mockRejectedValue(await refusal(403));
    await back();
    expect(words()).toContain("We couldn't load your calendar.");
  });
});

describe("on Home", () => {
  it("is nothing, also if it can't be loaded, unless they turned it on", async () => {
    THREE_PERIODS.forEach(put);
    await show(<MainNavigator />, { country: "US" });
    expect(words()).toContain("Hello, Ada");
    expect(words()).not.toMatch(/period/i);
    // It does not even ask for the days.
    expect(api.getCycle).not.toHaveBeenCalled();
    api.getCycleSettings.mockRejectedValue(new Error("offline"));
    await show(<MainNavigator />, { country: "US" });
    expect(words()).not.toMatch(/period|couldn't/i);
  });

  it("is the estimate if they turned it on, until they turn it off", async () => {
    THREE_PERIODS.forEach(put);
    there.showOnHome = true;
    await show(<MainNavigator />, { country: "US", testersOnly: true });
    expect(words()).toContain("Your next period may be from January 9, 2027 to January 13, 2027.");
    expect(words()).toContain("Don't use them as birth control.");
    expect(words()).not.toContain("pregnant");
    // The whole sentence can be read, and is what a screen reader says of the row.
    const [row] = labels().filter((label) => label.startsWith("Your period calendar, "));
    expect(row).toContain("birth control");
    await press(String(row));
    await press("Show it on Home");
    // The API does not answer any more. The old card must not be there meanwhile.
    api.getCycleSettings.mockReturnValue(new Promise(() => {}));
    await back();
    expect(words()).toContain("Hello, Ada");
    expect(words()).not.toMatch(/period/i);
  });
});

describe("the rules of the month", () => {
  const estimate = {
    period: { start: "2026-12-10", end: "2026-12-12" },
    fertile: { start: "2026-12-12", end: "2026-12-14" },
    isOver: false,
  };

  it("what was entered wins over an estimate", () => {
    expect(looksOf("2026-12-12", undefined, estimate)).toEqual(["estimatedPeriod", "fertile"]);
    expect(looksOf("2026-12-12", day("2026-12-12", { bleeding: "none" }), estimate)).toEqual([
      "fertile",
    ]);
    expect(looksOf("2026-12-12", day("2026-12-12", { bleeding: "light" }), estimate)).toEqual([
      "period",
    ]);
    expect(looksOf("2026-12-12", undefined, { ...estimate, isOver: true })).toEqual([]);
    expect(looksOf("2026-12-13", undefined, { ...estimate, fertile: null })).toEqual([]);
  });

  it("every look has words", () => {
    expect(
      marksOf(["estimatedPeriod", "fertile"], { isToday: true, hasEntry: true, isUnsaved: true }),
    ).toEqual([
      ...["cycle.mark.today", "cycle.mark.estimatedPeriod", "cycle.mark.fertile"],
      ...["cycle.mark.entry", "cycle.mark.unsaved"],
    ]);
    expect(marksOf(["period"], { isToday: false, hasEntry: true, isUnsaved: false })).toEqual([
      "cycle.mark.period",
    ]);
  });

  it("weeks start on a day that is right for each country that people can choose", () => {
    type Known = Intl.Locale & { getWeekInfo?: () => { firstDay: number } };
    const wrong = CountryCode.options.filter((country) => {
      const known = (new Intl.Locale(`en-${country}`) as Known).getWeekInfo?.().firstDay;
      return known !== undefined && known % 7 !== weekStartIn(country);
    });
    expect(wrong).toEqual([]);
  });

  it("is a grid only where each day is wide enough to press and to read", () => {
    expect(fitsGrid(390, 1)).toBe(true);
    // The largest text of an Android phone, on a usual one.
    expect(fitsGrid(360, 2)).toBe(true);
    expect(fitsGrid(300, 1)).toBe(false);
    // With the gap between the days, seven of 44 points need 322.
    expect(fitsGrid(320, 1)).toBe(false);
    expect(fitsGrid(321, 1)).toBe(false);
    expect(fitsGrid(322, 1)).toBe(true);
    expect(fitsGrid(390, 3.1)).toBe(false);
  });

  it("only what says something else than what is saved counts as not saved", () => {
    const saved = day("2026-12-01", { mood: ["calm", "sad"] });
    const answers = { bleeding: null, body: [], mood: [], pain: null };
    const drafts = new Map([
      ["cycle-day:2026-12-03", { values: { ...answers, pain: 0 } }],
      ["cycle-day:2026-12-01", { values: { ...answers, mood: ["sad", "calm"] } }],
      ["cycle-day:2026-12-02", { values: answers }],
      ["cycle-day:2026-12-04", { problem: null }],
      ["check-in:new", { values: { pain: 1 } }],
    ]);
    expect(unsavedDays(drafts, [saved])).toEqual(["2026-12-03"]);
  });
});
