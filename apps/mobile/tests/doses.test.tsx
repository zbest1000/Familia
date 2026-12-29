// Today's doses, past ones, and the card on Home that only counts them. More about it is in home.test.tsx.

import { FamiliaClient } from "@familia/sdk";
import { Alert, BackHandler } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DosesCard } from "../src/screens/doses/DosesCard";
import { PastDosesScreen } from "../src/screens/doses/PastDosesScreen";
import { TodayScreen } from "../src/screens/doses/TodayScreen";
import { scheduleInWords } from "../src/screens/doses/words";

import { button, close, press, pressablesWithoutNameOrRoom, show, words } from "./helpers";
import { alone } from "./navigation";

import type { DayDose, DayMedication, MedicationDay } from "@familia/domain";

const { api } = vi.hoisted(() => ({
  api: {
    getMedicationDay: vi.fn(),
    getDoseHistory: vi.fn(),
    markDose: vi.fn(),
    undoDoseMark: vi.fn(),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const medication = (some: Partial<DayMedication> = {}): DayMedication =>
  ({
    ...{ id: "a", name: "Metformin", sensitivity: "standard", createdAt: "2026-05-01T12:00:00Z" },
    ...{ doseText: "500 mg", doseValue: null, doseUnit: null, route: null, isCurrent: true },
    schedule: { kind: "times", times: ["08:00", "20:00"], weekdays: [1, 2, 3, 4, 5, 6, 7] },
    ...{ lastSchedule: null, refill: null },
    ...some,
  }) as DayMedication;
const dose = (some: Partial<DayDose> = {}): DayDose => ({
  ...{ medicationId: "a", at: "2026-05-14T08:00", asNeeded: false, state: "open", markId: null },
  ...some,
});
const today = (some: Partial<MedicationDay> = {}): MedicationDay => ({
  ...{ now: "2026-05-14T09:30", doses: [dose()], medications: [medication()] },
  ...some,
});
/** Longer than a double tap. */
const later = () => vi.setSystemTime(Date.now() + 1000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  api.getMedicationDay.mockResolvedValue(today());
  api.markDose.mockResolvedValue({});
  api.undoDoseMark.mockResolvedValue(undefined);
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("today's doses", () => {
  it("are marked as taken with one tap, and that can be undone", async () => {
    await show(<TodayScreen />);
    expect(words()).toContain("14 May 2026");
    expect(words()).toContain("08:00\nMetformin\n500 mg\nTaken\nSkipped");
    expect(words()).toContain("Every day at 08:00, 20:00");
    const marked = dose({ state: "taken", markId: "mark" });
    api.getMedicationDay.mockResolvedValue(today({ doses: [marked] }));
    await press("Taken: Metformin, 08:00");
    expect(api.markDose.mock.calls).toEqual([
      [{ medicationId: "a", dueAt: "2026-05-14T08:00", state: "taken", timeZone: zone }],
    ]);
    expect(words()).toContain("500 mg\nTaken\nUndo");
    // The second tap of a double tap would undo it.
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).not.toHaveBeenCalled();
    later();
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).toHaveBeenCalledExactlyOnceWith("mark");
  });

  it("can be skipped", async () => {
    await show(<TodayScreen />);
    await press("Skipped: Metformin, 08:00");
    expect(api.markDose).toHaveBeenCalledWith(expect.objectContaining({ state: "skipped" }));
  });

  it("say what became of a mark that could not be saved, and load again", async () => {
    await show(<TodayScreen />);
    api.markDose.mockRejectedValue(new Error("offline"));
    await press("Taken: Metformin, 08:00");
    expect(words()).toContain("We don't know if this was saved.");
    expect(api.getMedicationDay).toHaveBeenCalledTimes(2);
    expect(button("Taken: Metformin, 08:00").props.disabled).toBeFalsy();
  });

  it("don't say what it was about if they left the screen meanwhile", async () => {
    const said = vi.spyOn(Alert, "alert");
    let fail = (_: Error) => {};
    api.markDose.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await show(<TodayScreen />);
    await press("Taken: Metformin, 08:00");
    await close();
    await act(async () => fail(new Error("offline")));
    expect(said.mock.calls).toEqual([["We don't know if your change was saved."]]);
  });

  it("never name a sensitive one", async () => {
    const hidden = medication({ name: "Secretol", sensitivity: "highly_sensitive" });
    const refill = { kind: "date", on: "2026-05-16", refillOn: "2026-05-16", daysLeft: 2 } as const;
    const doses = [dose(), dose({ at: "2026-05-14T07:00", asNeeded: true, markId: "x" })];
    const medications = [
      { ...hidden, refill: { ...refill, left: null } },
      { ...hidden, id: "b", schedule: { kind: "as_needed" as const } },
    ];
    api.getMedicationDay.mockResolvedValue(today({ doses, medications }));
    await show(<TodayScreen />);
    expect(JSON.stringify(words())).not.toMatch(/Secretol|500 mg/);
    expect(words()).toContain("added on 1 May 2026");
    expect(() => button("Taken: Secretol, 08:00")).toThrow();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("say when a refill is due", async () => {
    const refill = { kind: "date", on: "2026-05-15", refillOn: "2026-05-15", daysLeft: 1 } as const;
    const medications = [medication({ refill: { ...refill, left: null } })];
    api.getMedicationDay.mockResolvedValue(today({ medications }));
    await show(<TodayScreen />);
    expect(words()).toContain("Refill soon\nMetformin\nRefill by 15 May 2026. 1 day left.");
  });

  it("count one that was taken as needed once, also if the answer was lost", async () => {
    const medications = [medication({ schedule: { kind: "as_needed" } })];
    api.getMedicationDay.mockResolvedValue(today({ doses: [], medications }));
    await show(<TodayScreen />);
    expect(words()).toContain("No doses today.");
    const label = "I took it now: Metformin";
    api.markDose.mockRejectedValueOnce(new Error("offline"));
    await press(label);
    later();
    await press(label);
    expect(words()).toContain("Saved");
    later();
    await press(label);
    const [first, second, third] = api.markDose.mock.calls.map(([sent]) => sent.draftId);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it("lead to the form without any medication", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    api.getMedicationDay.mockResolvedValue(today({ doses: [], medications: [] }));
    await show(<TodayScreen />);
    expect(words()).toContain("You have no current medications here.");
    await press("Add a medication");
    expect(goTo).toHaveBeenCalledWith("AddMedication", { kind: "medications" });
  });

  it("don't look empty if they can't be loaded", async () => {
    api.getMedicationDay.mockRejectedValueOnce(new Error("offline"));
    await show(<TodayScreen />);
    expect(words()).toContain("We couldn't load your doses.");
    expect(words()).not.toContain("No doses today.");
    await press("Try again");
    expect(words()).toContain("Metformin");
  });
});

it("dose times on some days are said in words, without help that the phone lacks", () => {
  const listFormat = vi.spyOn(Intl, "ListFormat").mockImplementation(() => {
    throw new TypeError("not on a phone");
  });
  const some = { kind: "times" as const, times: ["08:00"], weekdays: [1, 3] };
  expect(scheduleInWords("en-US", some)).toBe("Monday, Wednesday at 8:00 AM");
  listFormat.mockRestore();
  expect(scheduleInWords("en-US", null)).toBe("No dose times yet.");
});

describe("past doses", () => {
  const history = (day: string, olderUntil: string | null = null) => ({
    now: "2026-05-14T09:30",
    days: [{ day, doses: [dose({ at: `${day}T08:00`, state: "not_recorded" })] }],
    // Without how much, which may have changed since.
    medications: [{ ...medication(), doseText: null }],
    olderUntil,
  });

  it("say what was not recorded, and can still be marked", async () => {
    api.getDoseHistory.mockResolvedValue(history("2026-05-13"));
    await show(<PastDosesScreen />);
    expect(words()).toContain("13 May 2026\n08:00\nMetformin\nNot recorded");
    expect(words()).not.toMatch(/missed/i);
    await press("Taken: Metformin, 08:00");
    expect(api.markDose).toHaveBeenCalledWith(
      expect.objectContaining({ dueAt: "2026-05-13T08:00" }),
    );
  });

  it("go back in time, and Back of Android comes forward again", async () => {
    api.getDoseHistory.mockImplementation(async (_: string, until?: string) =>
      until ? history(until) : history("2026-05-13", "2026-04-30"),
    );
    await show(<PastDosesScreen />);
    await press("Show older days");
    expect(words()).toContain("30 April 2026");
    let handled = false;
    await act(async () => {
      handled = (BackHandler as unknown as { press: () => boolean }).press();
    });
    expect(handled).toBe(true);
    await vi.waitFor(() => expect(words()).toContain("13 May 2026"));
    await press("Show older days");
    await press("Show the newest days");
    expect(words()).toContain("13 May 2026");
  });

  it("say so when there are none, or they can't be loaded", async () => {
    api.getDoseHistory.mockResolvedValue({ ...history("2026-05-13"), days: [] });
    await show(<PastDosesScreen />);
    expect(words()).toContain("There are no doses here yet.");
    api.getDoseHistory.mockRejectedValue(new Error("offline"));
    await show(<PastDosesScreen />);
    expect(words()).toContain("We couldn't load your doses.");
    expect(words()).not.toContain("There are no doses here yet.");
  });
});

describe("the card on Home", () => {
  it("only counts, because others can see it", async () => {
    api.getMedicationDay.mockResolvedValue(today({ doses: [dose(), dose({ state: "taken" })] }));
    await show(<DosesCard />);
    expect(words()).toContain("1 of 2 marked");
    expect(words()).toContain("08:00\n1 to mark");
    expect(words()).not.toContain("Metformin");
    const goTo = vi.spyOn(alone, "navigate");
    await press("Open today's medications");
    expect(goTo).toHaveBeenCalledWith("Doses", undefined);
  });

  it("isn't there without medicines, and says that there are no times if there are some", async () => {
    api.getMedicationDay.mockResolvedValue(today({ doses: [], medications: [] }));
    await show(<DosesCard />);
    expect(words().trim()).toBe("");
    api.getMedicationDay.mockResolvedValue(today({ doses: [] }));
    await show(<DosesCard />);
    expect(words()).toContain("No dose times today.");
  });

  it("never looks as if all is done if it can't be loaded, and can try again", async () => {
    const refused = new FamiliaClient({
      ...{ baseUrl: "http://api.example.com", retry: 0 },
      fetch: async () => Response.json({}, { status: 500 }),
    });
    api.getMedicationDay.mockImplementation(() => refused.getMedicationDay(zone));
    await show(<DosesCard />);
    expect(words()).toContain("We couldn't load today's medications.");
    expect(words()).not.toMatch(/marked|to mark|No dose times/);
    api.getMedicationDay.mockResolvedValue(today());
    await press("Try again");
    expect(words()).toContain("08:00\n1 to mark");
    expect(words()).not.toContain("couldn't");
  });
});
