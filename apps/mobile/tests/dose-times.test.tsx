// When they take a medication, and when they need more of it: both are set on the phone.

import { t } from "@familia/copy";
import { FamiliaClient } from "@familia/sdk";
import { Linking } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { DoseRefillScreen } from "../src/screens/doses/DoseRefillScreen";
import { DoseTimesScreen } from "../src/screens/doses/DoseTimesScreen";
import { TodayScreen } from "../src/screens/doses/TodayScreen";

import {
  button,
  close,
  field,
  press,
  pressablesWithoutNameOrRoom,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { alone } from "./navigation";

import type { DayMedication, DayRefill, DoseSchedule } from "@familia/domain";

const { api } = vi.hoisted(() => ({
  api: {
    ...{ getMedicationDay: vi.fn(), setDoseTimes: vi.fn(), setRefill: vi.fn() },
    getHealthProfile: vi.fn(),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({
  api: new Proxy(api, { get: (all, call) => Reflect.get(all, call) ?? (async () => []) }),
  signOut: vi.fn(),
}));

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const TIMES: DoseSchedule = { kind: "times", times: ["08:00", "20:00"], weekdays: EVERY_DAY };
const medication = (some: Partial<DayMedication> = {}): DayMedication =>
  ({
    ...{ id: "a", name: "Metformin", sensitivity: "standard", createdAt: "2026-05-01T12:00:00Z" },
    ...{ doseText: "500 mg", doseValue: null, doseUnit: null, route: null, isCurrent: true },
    ...{ schedule: null, lastSchedule: null, refill: null },
    ...some,
  }) as DayMedication;
const has = (...medications: DayMedication[]) =>
  api.getMedicationDay.mockResolvedValue({ now: "2026-05-14T09:30", doses: [], medications });
const AMOUNT: DayRefill = {
  ...{ kind: "amount", onHand: 30, perDose: 1, refillOn: null, daysLeft: null, left: 12 },
};
const offline = async () => {
  throw new TypeError("Network request failed");
};
const refuse = (status: number) => () =>
  new FamiliaClient({
    ...{ baseUrl: "http://api.example.com", retry: 0 },
    fetch: async () => Response.json({}, { status }),
  }).listConditions();

const times = (id = "a") => <DoseTimesScreen route={{ params: { id } }} />;
const refill = (id = "a") => <DoseRefillScreen route={{ params: { id } }} />;
const HOW = t("en", "doses.set.when");
const SAVE = t("en", "doses.set.save");
const REMOVE = t("en", "doses.set.remove");
const goTo = vi.spyOn(alone, "navigate");
const goBack = vi.spyOn(alone, "goBack");
const isChosen = (label: string) => button(label).props.accessibilityState.checked;

beforeEach(() => {
  has(medication());
  api.setDoseTimes.mockResolvedValue(undefined);
  api.setRefill.mockResolvedValue(undefined);
  api.getHealthProfile.mockResolvedValue({ answers: {}, familyHistory: [] });
});
afterEach(async () => {
  await close();
  for (const mock of Object.values(api)) mock.mockReset();
  vi.clearAllMocks();
});

describe("the dose times", () => {
  it("at set times are sent for every day, unless they leave some out", async () => {
    await show(times());
    expect(words()).toContain("Metformin\n500 mg");
    expect(words()).toContain("Use what your doctor or pharmacist told you");
    await press(`${HOW}: At set times`);
    await type("Time", "8:00 am");
    await press("Add another time");
    await type("Time 2", "8 pm");
    for (const day of ["Monday", "Sunday"]) expect(isChosen(`On these days: ${day}`)).toBe(true);
    await press("On these days: Sunday");
    await press(SAVE);
    expect(api.setDoseTimes).toHaveBeenCalledExactlyOnceWith({
      ...{ medicationId: "a", timeZone: zone },
      schedule: { kind: "times", times: ["08:00", "20:00"], weekdays: [1, 2, 3, 4, 5, 6] },
    });
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("every few hours begin with a first dose", async () => {
    await show(times());
    await press(`${HOW}: Every few hours or days`);
    await type("Hours from one dose to the next", "48");
    await type("Day of the first dose: Day", "14");
    await type("Day of the first dose: Month", "5");
    await type("Day of the first dose: Year", "2026");
    await type("Time of the first dose", "9:30");
    await press(SAVE);
    expect(api.setDoseTimes.mock.lastCall?.[0].schedule).toEqual({
      ...{ kind: "interval", everyHours: 48, first: "2026-05-14T09:30" },
    });
  });

  it("only when needed asks for nothing more", async () => {
    await show(times());
    await press(`${HOW}: Only when I need it`);
    expect(() => field("Time")).toThrow();
    await press(SAVE);
    expect(api.setDoseTimes.mock.lastCall?.[0].schedule).toEqual({ kind: "as_needed" });
  });

  it("say at the field what is missing, and send nothing", async () => {
    await show(times());
    await press(SAVE);
    expect(words()).toContain("Choose how often you take it.");
    await press(`${HOW}: At set times`);
    await press(SAVE);
    expect(words()).toContain("Write a time, such as 20:30.");
    await type("Time", "8:00");
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) {
      await press(`On these days: ${day}`);
    }
    await press("On these days: Saturday");
    await press("On these days: Sunday");
    await press(SAVE);
    expect(words()).toContain("Choose at least one day.");
    await press(`${HOW}: Every few hours or days`);
    await type("Hours from one dose to the next", "700");
    await press(SAVE);
    expect(words()).toContain("Enter a whole number from 1 to 672.");
    await type("Hours from one dose to the next", "8");
    await press(SAVE);
    expect(words()).toContain("Enter the day of the first dose.");
    await type("Day of the first dose: Day", "30");
    await press(SAVE);
    expect(words()).toContain("Enter the day of the first dose.");
    await type("Day of the first dose: Month", "2");
    await type("Day of the first dose: Year", "2026");
    await press(SAVE);
    expect(words()).toContain(t("en", "date.noSuchDay"));
    await type("Day of the first dose: Day", "28");
    await press(SAVE);
    expect(words()).toContain("Write a time, such as 20:30.");
    expect(api.setDoseTimes).not.toHaveBeenCalled();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("show what is set, and offer the last ones after a pause", async () => {
    has(medication({ schedule: TIMES }));
    await show(times());
    expect(words()).toContain("Every day at 08:00, 20:00");
    expect(words()).toContain("A change counts from now on.");
    expect(field("Time 2").props.value).toBe("20:00");
    has(medication({ lastSchedule: TIMES }));
    await show(times());
    expect(words()).toContain("These are your last dose times.");
    expect(field("Time 2").props.value).toBe("20:00");
    // Nothing is there that could be removed.
    expect(() => button(REMOVE)).toThrow();
  });

  it("are removed only after asking, and what they marked stays", async () => {
    has(medication({ schedule: TIMES }));
    await show(times());
    await press(REMOVE);
    expect(words()).toContain("Remove these dose times?");
    expect(words()).toContain("Nothing more is planned for it. What you marked stays.");
    await press(t("en", "phone.doses.remove.no"));
    expect(api.setDoseTimes).not.toHaveBeenCalled();
    await press(REMOVE);
    await press(REMOVE);
    expect(api.setDoseTimes).toHaveBeenCalledExactlyOnceWith({
      ...{ medicationId: "a", schedule: null, timeZone: zone },
    });
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("keep what was typed if nobody knows whether it is saved, or it was refused", async () => {
    await show(times());
    await press(`${HOW}: At set times`);
    await type("Time", "8:15");
    api.setDoseTimes.mockImplementation(offline);
    await press(SAVE);
    expect(words()).toContain(t("en", "doses.unsure"));
    api.setDoseTimes.mockImplementation(refuse(400));
    await press(SAVE);
    expect(words()).toContain(t("en", "doses.failed"));
    api.setDoseTimes.mockImplementation(refuse(404));
    await press(SAVE);
    expect(words()).toContain(t("en", "doses.set.gone"));
    expect(field("Time").props.value).toBe("8:15");
    expect(goBack).not.toHaveBeenCalled();
  });

  it("wait while it loads, say if that failed, and if it isn't taken any more", async () => {
    api.getMedicationDay.mockRejectedValueOnce(new Error("offline"));
    await show(times());
    expect(words()).toContain(t("en", "phone.home.dosesFailed"));
    expect(words()).not.toContain(t("en", "doses.set.gone"));
    await press("Try again");
    expect(words()).toContain("Metformin");
    has(medication({ isCurrent: false }));
    await show(times());
    expect(words()).toContain(t("en", "doses.set.gone"));
  });

  it("don't name a sensitive medication", async () => {
    has(medication({ name: "Secretol", doseText: "77 mg", sensitivity: "highly_sensitive" }));
    await show(times());
    expect(words()).toContain("Sensitive medication\nAdded 1 May 2026");
    expect(words()).not.toMatch(/Secretol|77 mg/);
  });

  it("have room for the largest text on a small phone", async () => {
    has(medication({ schedule: TIMES, refill: AMOUNT }));
    await show(times());
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("a refill", () => {
  const WHAT = t("en", "doses.set.refill.kind");
  const KEEP = t("en", "doses.set.refill.save");

  it("is one row on the page with the times, with what is set", async () => {
    await show(times());
    await press("Refill, Not set yet");
    expect(goTo).toHaveBeenCalledWith("DoseRefill", { id: "a" });
    has(medication({ refill: AMOUNT }));
    await show(times());
    expect(words()).toContain("Refill\nAbout 12 left.");
  });

  it("is saved by its date", async () => {
    await show(refill());
    await press(KEEP);
    expect(words()).toContain("Choose what you want to enter.");
    await press(`${WHAT}: The refill date`);
    await press(KEEP);
    expect(words()).toContain("Enter the refill date.");
    await type("Refill date: Day", "1");
    await type("Refill date: Month", "6");
    await type("Refill date: Year", "2026");
    await press(KEEP);
    expect(api.setRefill).toHaveBeenCalledExactlyOnceWith({
      ...{ medicationId: "a", timeZone: zone, refill: { kind: "date", on: "2026-06-01" } },
    });
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("is saved by how many there are, beginning with what is left", async () => {
    has(medication({ refill: AMOUNT }));
    await show(refill());
    expect(field("How many do you have now?").props.value).toBe("12");
    await type("How many do you have now?", "a few");
    await press(KEEP);
    expect(words()).toContain("Enter a number.");
    await type("How many do you have now?", "28");
    await type("How many do you take each time?", "0,5");
    await press(KEEP);
    expect(api.setRefill.mock.lastCall?.[0].refill).toEqual({
      ...{ kind: "amount", onHand: 28, perDose: 0.5 },
    });
  });

  it("is removed only after asking", async () => {
    await show(refill());
    expect(() => button(t("en", "doses.set.refill.remove"))).toThrow();
    has(medication({ refill: AMOUNT }));
    await show(refill());
    await press(t("en", "doses.set.refill.remove"));
    expect(api.setRefill).not.toHaveBeenCalled();
    expect(words()).toContain(t("en", "phone.doses.refill.remove.title"));
    await press(t("en", "doses.set.refill.remove"));
    expect(api.setRefill).toHaveBeenCalledExactlyOnceWith({
      ...{ medicationId: "a", refill: null, timeZone: zone },
    });
  });

  it("keeps what was typed if it isn't saved", async () => {
    await show(refill());
    await press(`${WHAT}: How many I have`);
    await type("How many do you have now?", "28");
    await type("How many do you take each time?", "1");
    api.setRefill.mockImplementation(offline);
    await press(KEEP);
    expect(words()).toContain(t("en", "doses.unsure"));
    expect(field("How many do you have now?").props.value).toBe("28");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("the way there", () => {
  const open = vi.spyOn(Linking, "openURL");

  it("is each medication on the page of today, and never the website", async () => {
    has(medication({ schedule: TIMES }), medication({ id: "b", name: "Ibuprofen" }));
    await show(<TodayScreen />);
    expect(words()).toContain(t("en", "phone.doses.set.about"));
    await press("Ibuprofen, 500 mg, No dose times yet.");
    expect(goTo).toHaveBeenLastCalledWith("DoseTimes", { id: "b" });
    await press("Metformin, 500 mg, Every day at 08:00, 20:00");
    expect(goTo).toHaveBeenLastCalledWith("DoseTimes", { id: "a" });
    expect(words()).not.toContain("website");
    expect(open).not.toHaveBeenCalled();
  });

  it("is one button while the only one has no times", async () => {
    await show(<TodayScreen />);
    await press("Set dose times");
    expect(goTo).toHaveBeenLastCalledWith("DoseTimes", { id: "a" });
  });

  it("is a choice if several have none", async () => {
    has(medication(), medication({ id: "b", name: "Ibuprofen" }));
    await show(<TodayScreen />);
    expect(words()).toContain(t("en", "phone.doses.set.choose"));
    expect(() => button("Set dose times")).toThrow();
    expect(button("Ibuprofen, 500 mg, No dose times yet.")).toBeTruthy();
  });

  it("comes back to the day, which says what was saved", async () => {
    await show(<MainNavigator />);
    await press("Records");
    await press("Today's medications");
    await press("Set dose times");
    expect(words().trim().split("\n")[0]).toBe("Dose times and refill");
    await press(`${HOW}: At set times`);
    await type("Time", "8:00");
    has(medication({ schedule: TIMES }));
    await press(SAVE);
    expect(words().trim().split("\n")[0]).toBe("Today's medications");
    expect(words()).toContain("The dose times are saved.");
  });
});
