// Today's doses, past ones, and the card on Home that only counts them. More about it is in home.test.tsx.

import { FamiliaClient } from "@familia/sdk";
import { AccessibilityInfo, BackHandler, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notice } from "../src/lib/notice";
import { DosesCard } from "../src/screens/doses/DosesCard";
import { PastDosesScreen } from "../src/screens/doses/PastDosesScreen";
import { TodayScreen } from "../src/screens/doses/TodayScreen";
import { scheduleInWords } from "../src/screens/doses/words";
import { colors, ICONS } from "../src/ui";

import {
  button,
  close,
  comeBack,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  words,
  lookOf,
  partAround,
} from "./helpers";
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
/** Its name and how much of it are never on a page, and never said by a screen reader. */
const secret = medication({
  ...{ name: "Secretol", doseText: "77 mg", sensitivity: "highly_sensitive" },
});
function expectNoName() {
  const said = root().findAll(({ props }) => typeof props.accessibilityLabel === "string");
  const all = [words(), ...said.map(({ props }) => String(props.accessibilityLabel))].join("\n");
  expect(all).toContain("Added 1 May 2026");
  expect(all).not.toMatch(/Secretol|77 mg/);
}
/** How many ticks there are. */
const ticks = () => root().findAll(({ props }) => props.lines === ICONS.tick).length;
/** Longer than a double tap. */
const later = () => vi.setSystemTime(Date.now() + 1000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  api.getMedicationDay.mockResolvedValue(today());
  api.markDose.mockResolvedValue({ id: "mark" });
  api.undoDoseMark.mockResolvedValue(undefined);
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
  // Not all mocks: the one of helpers.tsx for coming back to the app has to stay.
  Object.values(api).forEach((mock) => mock.mockReset());
  vi.clearAllMocks();
});

describe("today's doses", () => {
  it.each([1, 2])("have Undo at the height of the tag, with text of %s", async (fontScale) => {
    const marked = dose({ state: "taken", markId: "mark" });
    api.getMedicationDay.mockResolvedValue(today({ doses: [marked] }));
    await show(<TodayScreen />);
    await setPhone({ fontScale });
    const { style } = button("Undo: Metformin, 08:00").props;
    // It is 48 dp high and the tag 26, so it reaches as far above it as below. Else it hangs lower.
    // With large text its words need more, and stay 12 dp away from the edge of the card.
    expect(StyleSheet.flatten(typeof style === "function" ? style({}) : style)).toMatchObject({
      ...{ alignSelf: "center", marginVertical: fontScale === 1 ? -11 : -8 },
      justifyContent: fontScale === 1 ? "flex-end" : "flex-start",
    });
  });

  it("are marked as taken with one tap, and that can be undone", async () => {
    await show(<TodayScreen />);
    expect(words()).toContain("Thursday, 14 May 2026\n0 of 1 marked");
    expect(words()).toContain("08:00\nMetformin\n500 mg\nI took it\nI skipped it");
    await press("Your current medications, 1");
    expect(words()).toContain("Every day at 08:00, 20:00");
    const marked = dose({ state: "taken", markId: "mark" });
    api.getMedicationDay.mockResolvedValue(today({ doses: [marked] }));
    await press("I took it: Metformin, 08:00");
    expect(api.markDose.mock.calls).toEqual([
      [{ medicationId: "a", dueAt: "2026-05-14T08:00", state: "taken", timeZone: zone }],
    ]);
    expect(words()).toContain("1 of 1 marked");
    expect(words()).toContain("500 mg\nTaken\nUndo");
    // What they pressed and what is saved never have the same word.
    expect(words()).not.toContain("I took it");
    // The second tap of a double tap would undo it.
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).not.toHaveBeenCalled();
    later();
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).toHaveBeenCalledExactlyOnceWith("mark");
  });

  it("show on the button that they pressed that it works, and on no other", async () => {
    const doses = [dose(), dose({ at: "2026-05-14T09:00" })];
    api.getMedicationDay.mockResolvedValue(today({ doses }));
    await show(<TodayScreen />);
    const stateOf = (label: string) => button(label).props.accessibilityState;
    const WORKS = { busy: true, disabled: true };
    const WAITS = { busy: false, disabled: true };
    let answer = (_: unknown) => {};
    api.markDose.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await press("I skipped it: Metformin, 08:00");
    expect(stateOf("I skipped it: Metformin, 08:00")).toEqual(WORKS);
    expect(stateOf("I took it: Metformin, 08:00")).toEqual(WAITS);
    // The other dose can be marked meanwhile.
    expect(stateOf("I took it: Metformin, 09:00")).toEqual({ busy: false, disabled: false });
    // It is saved, and only the page still loads. That is no undo on its way.
    let loaded = (_: unknown) => {};
    api.getMedicationDay.mockReturnValue(new Promise((resolve) => (loaded = resolve)));
    await act(async () => answer({ id: "mark" }));
    expect(stateOf("Undo: Metformin, 08:00")).toEqual(WAITS);
    const marked = dose({ state: "skipped", markId: "mark" });
    await act(async () => loaded(today({ doses: [marked, doses[1]!] })));
    expect(stateOf("Undo: Metformin, 08:00")).toEqual({ busy: false, disabled: false });
    later();
    api.undoDoseMark.mockReturnValue(new Promise(() => {}));
    await press("Undo: Metformin, 08:00");
    expect(stateOf("Undo: Metformin, 08:00")).toEqual(WORKS);
  });

  it("can be skipped, and what is marked has a tick beside its word", async () => {
    await show(<TodayScreen />);
    expect(ticks()).toBe(0);
    api.getMedicationDay.mockResolvedValue(
      today({ doses: [dose({ state: "skipped", markId: "mark" })] }),
    );
    await press("I skipped it: Metformin, 08:00");
    expect(api.markDose).toHaveBeenCalledWith(expect.objectContaining({ state: "skipped" }));
    expect(words()).toContain("500 mg\nSkipped\nUndo");
    expect(ticks()).toBe(1);
  });

  it("say what became of a mark that could not be saved, and load again", async () => {
    await show(<TodayScreen />);
    api.markDose.mockRejectedValue(new Error("offline"));
    await press("I took it: Metformin, 08:00");
    expect(words()).toContain("We don't know if this was saved.");
    expect(api.getMedicationDay).toHaveBeenCalledTimes(2);
    expect(button("I took it: Metformin, 08:00").props.disabled).toBeFalsy();
  });

  it("bring the message about a failed mark into view, and only a quiet line above", async () => {
    await show(<TodayScreen />);
    moved.y = 700;
    api.markDose.mockRejectedValue(new Error("offline"));
    // Longer than the page follows by itself.
    api.getMedicationDay.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      vi.setSystemTime(Date.now() + 5000);
      moved.y = 800;
      throw new Error("offline");
    });
    await press("I took it: Metformin, 08:00");
    await vi.waitFor(() => expect(moved.scrolledTo).toHaveLength(2));
    // To the dose, 24 dp below the header, and again once the line above has pushed it down.
    expect(moved.scrolledTo).toEqual([688, 788]);
    expect(words()).toMatch(/I skipped it\nWe don't know if this was saved\./);
    expect(words()).toContain("This may be out of date.\nTry again");
    expect(words()).not.toContain("couldn't load");
    // Nobody knows, and that is no mistake.
    const [message] = root().findAll(
      ({ type, props }) => String(type) === "Text" && /^We don't know/.test(props.children),
    );
    expect(message?.props.style.color).toBe(colors.text);
  });

  /** A mark fails, and the page asks again for so long that it doesn't follow by itself any more. */
  async function failSlowly(answer: () => MedicationDay) {
    await show(<TodayScreen />);
    let finish = () => {};
    api.markDose.mockRejectedValue(new Error("offline"));
    api.getMedicationDay.mockImplementation(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return answer();
    });
    moved.y = 700;
    await press("I took it: Metformin, 08:00");
    expect(moved.scrolledTo).toEqual([688]);
    vi.setSystemTime(Date.now() + 5000);
    return async () => {
      moved.y = 800;
      await act(async () => finish());
      await vi.waitFor(() =>
        expect(button("I took it: Metformin, 08:00").props.disabled).toBeFalsy(),
      );
      expect(words()).toContain("We don't know if this was saved.");
    };
  }

  it("don't move the page under their thumb if they touched it since a mark failed", async () => {
    const finish = await failSlowly(() => {
      throw new Error("offline");
    });
    // A drag begins with a touch, wherever it is on the screen: this is around all that scrolls.
    const touched = root().find(
      ({ type, props }) => String(type) === "View" && Boolean(props.onTouchStart),
    );
    expect(touched.findAll(({ type }) => String(type) === "ScrollView")).toHaveLength(1);
    await act(async () => touched.props.onTouchStart());
    await finish();
    expect(words()).toContain("This may be out of date.");
    expect(moved.scrolledTo).toEqual([688]);
  });

  it("don't move the page a second time if no line came above them", async () => {
    const finish = await failSlowly(() => today());
    await finish();
    expect(words()).not.toContain("This may be out of date.");
    expect(moved.scrolledTo).toEqual([688]);
  });

  it("show what was saved, and that it was undone, also if they can't be loaded again", async () => {
    await show(<TodayScreen />);
    api.getMedicationDay.mockRejectedValue(new Error("offline"));
    await press("I took it: Metformin, 08:00");
    expect(words()).toContain("This may be out of date.");
    expect(words()).toContain("1 of 1 marked");
    expect(words()).toContain("500 mg\nTaken\nUndo");
    expect(words()).not.toContain("I took it");
    later();
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).toHaveBeenCalledExactlyOnceWith("mark");
    expect(words()).toContain("0 of 1 marked");
    expect(words()).toContain("500 mg\nI took it\nI skipped it");
    later();
    await press("I skipped it: Metformin, 08:00");
    expect(words()).toContain("500 mg\nSkipped\nUndo");
    // The next answer counts again: it was undone on another phone.
    api.getMedicationDay.mockResolvedValue(today());
    await comeBack();
    expect(words()).toContain("500 mg\nI took it\nI skipped it");
    expect(words()).not.toContain("out of date");
  });

  it("don't show one as needed any more once it is undone, also without a new answer", async () => {
    const doses = [dose(), dose({ asNeeded: true, state: "taken", markId: "extra" })];
    api.getMedicationDay.mockResolvedValue(today({ doses }));
    await show(<TodayScreen />);
    expect(words()).toContain("Taken as needed");
    api.getMedicationDay.mockRejectedValue(new Error("offline"));
    await press("Undo: Metformin, 08:00");
    expect(words()).not.toContain("Taken as needed");
    expect(words()).toContain("I took it\nI skipped it");
  });

  it("say it in red if the mark was refused, and don't move the page if it was saved", async () => {
    await show(<TodayScreen />);
    const no = new FamiliaClient({
      ...{ baseUrl: "http://api.example.com", retry: 0 },
      fetch: async () => Response.json({}, { status: 422 }),
    });
    api.markDose.mockImplementationOnce((dose: never) => no.markDose(dose));
    await press("I took it: Metformin, 08:00");
    const [message] = root().findAll(
      ({ type, props }) => String(type) === "Text" && /^We couldn't save/.test(props.children),
    );
    expect(message?.props.style.color).toBe(colors.alarm);
    later();
    moved.scrolledTo = [];
    await press("I took it: Metformin, 08:00");
    expect(words()).not.toContain("We couldn't save");
    expect(moved.scrolledTo).toEqual([]);
  });

  it("say the name and what is saved in one breath", async () => {
    const taken = dose({ state: "taken", markId: "mark" });
    api.getMedicationDay.mockResolvedValue(today({ doses: [taken] }));
    await show(<TodayScreen />);
    const said = root().findAllByProps({ accessibilityLabel: "Metformin, 500 mg, Taken" });
    expect(said.length).toBeGreaterThan(0);
  });

  /** The line in which the name of a medication stands, and the name in it. */
  function lineOf(name: string, at = 0) {
    const names = root().findAll(
      ({ type, props }) => String(type) === "View" && props.accessibilityLabel?.startsWith(name),
    );
    const line = names[at]?.parent;
    return {
      name: StyleSheet.flatten(names[at]?.props.style) ?? {},
      line: StyleSheet.flatten(line?.props.style) ?? {},
    };
  }

  it("never squeeze a name: what stands beside it goes below if there is no room", async () => {
    const medications = [medication({ schedule: { kind: "as_needed" } })];
    const doses = [dose({ asNeeded: true, state: "taken", markId: "mark" })];
    api.getMedicationDay.mockResolvedValue(today({ doses, medications }));
    await show(<TodayScreen />);
    // The one that was taken, and the one to take now.
    for (const at of [0, 1]) {
      const { name, line } = lineOf("Metformin", at);
      expect(line).toMatchObject({ flexDirection: "row", flexWrap: "wrap" });
      expect(name).toMatchObject({ flexShrink: 0, maxWidth: "100%" });
    }
    // As Android says 130 %.
    for (const fontScale of [1.29999995, 2]) {
      await setPhone({ width: 360, fontScale });
      for (const at of [0, 1]) {
        expect(lineOf("Metformin", at).line).not.toHaveProperty("flexDirection");
      }
    }
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("don't say what it was about if they left the screen meanwhile", async () => {
    const said = vi.spyOn(notice, "show");
    let fail = (_: Error) => {};
    api.markDose.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await show(<TodayScreen />);
    await press("I took it: Metformin, 08:00");
    await close();
    await act(async () => fail(new Error("offline")));
    expect(said.mock.calls).toEqual([["We don't know if your change was saved."]]);
  });

  it("never name a sensitive one, in any part of the page", async () => {
    const refill = { kind: "date", on: "2026-05-16", refillOn: "2026-05-16", daysLeft: 2 } as const;
    const doses = [dose(), dose({ at: "2026-05-14T07:00", asNeeded: true, markId: "x" })];
    const medications = [
      { ...secret, refill: { ...refill, left: null } },
      { ...secret, id: "b", schedule: { kind: "as_needed" as const } },
    ];
    api.getMedicationDay.mockResolvedValue(today({ doses, medications }));
    await show(<TodayScreen />);
    await press("Your current medications, 2");
    // Two doses, as needed, refill soon, and both once more in the fold.
    expect(words().match(/^Sensitive medication$/gm)).toHaveLength(6);
    expect(words()).toMatch(/Refill soon\nSensitive medication\n/);
    expect(words()).toContain("Every day at 08:00, 20:00");
    expectNoName();
    expect(button("I took it: Sensitive medication, Added 1 May 2026, 08:00")).toBeTruthy();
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

  it("stand by their time, with now before the first one that is still to come", async () => {
    vi.setSystemTime(new Date(2026, 4, 14, 9, 30));
    const doses = [
      dose({ at: "2026-05-14T20:00" }),
      dose({ state: "skipped", markId: "m" }),
      dose({ medicationId: "b" }),
    ];
    const medications = [medication(), medication({ id: "b", name: "Vitamin D3" })];
    api.getMedicationDay.mockResolvedValue(today({ doses, medications }));
    await show(<TodayScreen />);
    const order = words().match(/^(08:00|20:00|09:30|Now|Metformin|Vitamin D3|Skipped)$/gm);
    expect(order?.slice(0, 8)).toEqual([
      ...["08:00", "Metformin", "Skipped", "Vitamin D3"],
      ...["Now", "09:30", "20:00", "Metformin"],
    ]);
    expect(words()).toContain("1 of 3 marked");
    expect(root().findAllByProps({ accessibilityLabel: "Now, 09:30" }).length).toBeGreaterThan(0);
    // After the last one, now is at the end.
    api.getMedicationDay.mockResolvedValue(today());
    await show(<TodayScreen />);
    expect(words()).toMatch(/I skipped it\nNow\n09:30/);
  });

  it("are read from the row that changed, because its button is gone", async () => {
    const read = vi.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await show(<TodayScreen />);
    const marked = dose({ state: "taken", markId: "mark" });
    api.getMedicationDay.mockResolvedValue(today({ doses: [marked] }));
    await press("I took it: Metformin, 08:00");
    expect(read).toHaveBeenCalledOnce();
  });

  it("can't be shown without dose times, and then those come first", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    api.getMedicationDay.mockResolvedValue(
      today({ doses: [], medications: [medication({ schedule: null })] }),
    );
    await show(<TodayScreen />);
    expect(words()).toMatch(/14 May 2026\nYour medications have no dose times yet\./);
    expect(words()).not.toContain("No doses today.");
    // Open by itself: it says of which one there are no times.
    expect(words()).toContain("Metformin\n500 mg\nNo dose times yet.");
    expect(words().match(/Set dose times/g)).toHaveLength(1);
    await press("Set dose times");
    expect(goTo).toHaveBeenCalledExactlyOnceWith("DoseTimes", { id: "a" });
  });

  it("stay, and say that they may be old, if they can't be loaded again", async () => {
    await show(<TodayScreen />);
    api.getMedicationDay.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).toContain("This may be out of date.");
    expect(words()).toContain("Metformin");
  });

  it("wrap below each other with large text on a narrow phone", async () => {
    await show(<TodayScreen />);
    await setPhone({ width: 360, fontScale: 2 });
    const row = partAround(partAround(button("I took it: Metformin, 08:00")));
    expect(lookOf(row)).toMatchObject({ flexWrap: "wrap" });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // Undo goes below the name, so that it leaves all of the line to it.
    api.getMedicationDay.mockResolvedValue(
      today({ doses: [dose({ state: "taken", markId: "mark" })] }),
    );
    await press("I took it: Metformin, 08:00");
    expect(lineOf("Metformin").line).not.toHaveProperty("flexDirection");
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
    // The phone knows the day all the same.
    expect(words()).toMatch(
      /^\w+, \d+ \w+ \d{4}\nWe couldn't load today's medications\.\nTry again\n/,
    );
    expect(words()).not.toContain("No doses today.");
    await press("Try again");
    expect(words()).toContain("Metformin");
  });
});

it("dose times on some days are said in words, without help that the phone lacks", () => {
  expect(Intl).not.toHaveProperty("ListFormat");
  const some = { kind: "times" as const, times: ["08:00"], weekdays: [1, 3] };
  expect(scheduleInWords("en-US", some)).toBe("Monday, Wednesday at 8:00\u00a0AM");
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
    const thisYear = new Date().getFullYear() === 2026;
    const day = thisYear ? "13 May" : "13 May 2026";
    expect(words()).toContain(
      `${day}\n0 of 1 marked\n08:00\nMetformin\nNot recorded\nI took it\nI skipped it`,
    );
    expect(words()).not.toMatch(/missed/i);
    expect(ticks()).toBe(0);
    await press("I took it: Metformin, 08:00");
    expect(api.markDose).toHaveBeenCalledWith(
      expect.objectContaining({ dueAt: "2026-05-13T08:00" }),
    );
  });

  it("leave out what is not due yet today", async () => {
    const day = "2026-05-14";
    const doses = [
      dose({ at: `${day}T08:00`, state: "open" }),
      dose({ at: `${day}T20:00`, state: "open" }),
      // Taken early: it is done, so it stays.
      dose({ at: `${day}T21:00`, state: "taken", markId: "early" }),
    ];
    api.getDoseHistory.mockResolvedValue({ ...history(day), days: [{ day, doses }] });
    await show(<PastDosesScreen />);
    expect(words()).toContain("1 of 2 marked\n08:00");
    expect(words()).not.toContain("20:00");
    expect(words()).toContain("21:00");
    // At eight in the morning only what comes later is there, and that is nothing past.
    api.getDoseHistory.mockResolvedValue({
      ...history(day),
      ...{ now: `${day}T07:00`, days: [{ day, doses: doses.slice(0, 2) }] },
    });
    await show(<PastDosesScreen />);
    expect(words()).toContain("There are no doses here yet.");
  });

  it("show what was saved also if they can't be loaded again, and in a fold", async () => {
    api.getDoseHistory.mockResolvedValue(history("2026-05-13"));
    await show(<PastDosesScreen />);
    api.getDoseHistory.mockRejectedValue(new Error("offline"));
    await press("I took it: Metformin, 08:00");
    expect(words()).toContain("This may be out of date.");
    expect(words()).toContain("1 of 1 marked\n08:00\nMetformin\nTaken\nUndo");
    // Closed and opened again.
    const fold = () =>
      root().find(
        ({ type, props }) =>
          String(type) === "Pressable" && /marked$/.test(props.accessibilityLabel),
      );
    await act(async () => fold().props.onPress());
    expect(words()).not.toContain("Undo");
    await act(async () => fold().props.onPress());
    expect(words()).toContain("Metformin\nTaken\nUndo");
    // Its day is over, so it is not open again.
    later();
    await press("Undo: Metformin, 08:00");
    expect(words()).toContain("Metformin\nNot recorded\nI took it\nI skipped it");
  });

  it("never name a sensitive one, also not in what a screen reader says", async () => {
    const day = "2026-05-13";
    const doses = [
      dose({ at: `${day}T08:00`, state: "taken", markId: "mark" }),
      dose({ at: `${day}T20:00`, state: "not_recorded" }),
    ];
    api.getDoseHistory.mockResolvedValue({
      ...history(day),
      ...{ days: [{ day, doses }], medications: [secret] },
    });
    await show(<PastDosesScreen />);
    expect(words().match(/^Sensitive medication$/gm)).toHaveLength(2);
    expectNoName();
    expect(button("I took it: Sensitive medication, Added 1 May 2026, 20:00")).toBeTruthy();
    await press("Undo: Sensitive medication, Added 1 May 2026, 08:00");
    expect(api.undoDoseMark).toHaveBeenCalledExactlyOnceWith("mark");
    // Also not in what is said once it is saved.
    expectNoName();
  });

  it("are folds, of which the newest is open, and a mark can be undone in each", async () => {
    const marked = (day: string, markId: string) => ({
      day,
      doses: [dose({ at: `${day}T08:00`, state: "skipped", markId })],
    });
    api.getDoseHistory.mockResolvedValue({
      ...history("2026-05-13"),
      days: [marked("2026-05-13", "new"), marked("2026-05-12", "old")],
    });
    await show(<PastDosesScreen />);
    const undos = () => words().match(/Skipped\nUndo/g)?.length;
    expect(undos()).toBe(1);
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).toHaveBeenLastCalledWith("new");
    // Close the newest, so that the older one is the only one that is open.
    const [newest, older] = root()
      .findAll(
        ({ type, props }) =>
          String(type) === "Pressable" && /marked$/.test(props.accessibilityLabel),
      )
      .map(({ props }) => String(props.accessibilityLabel));
    await press(newest ?? "");
    expect(undos()).toBeUndefined();
    await press(older ?? "");
    await press("Undo: Metformin, 08:00");
    expect(api.undoDoseMark).toHaveBeenLastCalledWith("old");
  });

  it("load what is saved also if their day was closed meanwhile", async () => {
    api.getDoseHistory.mockResolvedValue(history("2026-05-13"));
    let finish = () => {};
    api.markDose.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await show(<PastDosesScreen />);
    await press("I took it: Metformin, 08:00");
    const fold = root().find(
      ({ type, props }) => String(type) === "Pressable" && /marked$/.test(props.accessibilityLabel),
    );
    await act(async () => fold.props.onPress());
    await act(async () => finish());
    await vi.waitFor(() => expect(api.getDoseHistory).toHaveBeenCalledTimes(2));
  });

  it("go back in time, and Back of Android comes forward again", async () => {
    api.getDoseHistory.mockImplementation(async (_: string, until?: string) =>
      until ? history(until) : history("2026-05-13", "2026-04-30"),
    );
    await show(<PastDosesScreen />);
    await press("Show older days");
    expect(words()).toMatch(/^30 April/m);
    let handled = false;
    await act(async () => {
      handled = (BackHandler as unknown as { press: () => boolean }).press();
    });
    expect(handled).toBe(true);
    await vi.waitFor(() => expect(words()).toMatch(/^13 May/m));
    await press("Show older days");
    await press("Show the newest days");
    expect(words()).toMatch(/^13 May/m);
  });

  it("say so when there are none, or they can't be loaded", async () => {
    api.getDoseHistory.mockResolvedValue({ ...history("2026-05-13"), days: [] });
    await show(<PastDosesScreen />);
    expect(words()).toContain("There are no doses here yet.");
    api.getDoseHistory.mockRejectedValue(new Error("offline"));
    await show(<PastDosesScreen />);
    expect(words()).toContain("We couldn't load your past doses.");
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
