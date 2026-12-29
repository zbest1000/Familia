import { t } from "@familia/copy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { everyInWords, timesInWords } from "../src/lib/me/checkups";
import { datesIn } from "../src/lib/me/dates";
import { CheckupsScreen } from "../src/screens/me/CheckupsScreen";

import {
  close,
  comeBack,
  field,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  type,
  words,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { alone } from "./navigation";

import type { Checkup, Checkups } from "@familia/domain";

const { api } = vi.hoisted(() => ({
  api: {
    getCheckups: vi.fn(),
    addCheckup: vi.fn(),
    addCheckupDate: vi.fn(),
    changeCheckup: vi.fn(),
    chooseCheckups: vi.fn(),
    deleteCheckup: vi.fn(),
    deleteCheckupDate: vi.fn(),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));

const SOURCE = {
  organization: "A made up organization",
  title: "A made up text",
  url: "https://www.example.org/made-up",
  date: "2021-04-27",
};
const checkup = (some: Partial<Checkup>): Checkup => ({
  ...{ id: "own", rule: null, name: "Eye test", isSensitive: false, section: "own" },
  ...{ status: "no_schedule", next: null, nextFrom: null, every: null, done: [] },
  ...{ ownIntervalMonths: null, ownNextOn: null, isHidden: false, reasons: [], missing: [] },
  ...{ tests: [], sources: [], isReviewed: true },
  ...some,
});
const BY_RULE = checkup({
  ...{ id: "blood_pressure", rule: "blood_pressure" as never, name: null, section: "general" },
  ...{ status: "due", every: { from: 12, to: 12 }, sources: [SOURCE], isReviewed: false },
  missing: [{ fact: "bmi", answer: "not_answered" }],
});
const all = (checkups: Checkup[], some: Partial<Checkups> = {}): Checkups => ({
  suggestions: "shown",
  hasUnreviewed: true,
  sexualHealth: { isOn: false, isSexuallyActive: null, hasHigherChance: null },
  checkups,
  ...some,
});

beforeEach(() => void api.getCheckups.mockResolvedValue(all([BY_RULE, checkup({})])));
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

describe("the checkups", () => {
  it("say beside every rule where it is from, and that no doctor reviewed it", async () => {
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toMatch(/www\.example\.org\/made-up\nNot yet reviewed by a doctor\./);
    // Only as text: nothing leads to another site.
    expect(root().findAll((node) => node.props.accessibilityRole === "link")).toEqual([]);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    expect(words()).not.toMatch(/family|healthy/i);
  });

  it("without suggestions still have what the person added", async () => {
    api.getCheckups.mockResolvedValue(
      all([checkup({})], { suggestions: "not_reviewed", hasUnreviewed: false }),
    );
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toContain("Eye test");
    expect(words()).not.toContain("Not yet reviewed");
  });

  it("don't look empty when they can't be loaded", async () => {
    api.getCheckups.mockImplementation(offline);
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).not.toContain("Add a checkup");
    api.getCheckups.mockResolvedValue(all([checkup({})]));
    await press("Try again");
    expect(words()).toContain("Eye test");
  });

  it("lead to the question that is missing", async () => {
    const went = vi.spyOn(alone, "navigate");
    await show(<CheckupsScreen />, DETAILS);
    await press("Answer the question");
    expect(went).toHaveBeenCalledExactlyOnceWith("Health", undefined);
  });

  it("name a sensitive one only after they open it", async () => {
    const secret = checkup({ name: "Secret test", isSensitive: true });
    api.getCheckups.mockResolvedValue(all([secret]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).not.toContain("Secret test");
    await press("Show this checkup");
    expect(words()).toContain("Secret test");
  });
});

describe("a date", () => {
  const date = async (year: string, month = "", day = "") => {
    await type("When did you have it?: Year", year);
    await type("When did you have it?: Month", month);
    await type("When did you have it?: Day", day);
  };

  it("is saved with as much as they know, and not in the future", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await press("I had this done: Eye test");
    await press("Save");
    expect(api.addCheckupDate).not.toHaveBeenCalled();
    await date("2999");
    await press("Save");
    expect(api.addCheckupDate).not.toHaveBeenCalled();
    await date("2020", "03");
    const done = [{ id: "d", on: { value: "2020-03", precision: "month" as const }, test: null }];
    api.addCheckupDate.mockResolvedValue(all([checkup({ done })]));
    await press("Save");
    expect(api.addCheckupDate.mock.calls).toEqual([
      [
        {
          ...{ checkup: "own", on: { value: "2020-03", precision: "month" }, test: null },
          draftId: expect.any(String),
        },
      ],
    ]);
    expect(words()).toContain("March 2020");
  });

  it("says why the API refuses it, and keeps what was typed", async () => {
    api.addCheckupDate.mockImplementation(() => refuse(409, { error: "already_saved" }));
    await show(<CheckupsScreen />, DETAILS);
    await press("I had this done: Eye test");
    await date("2020");
    await press("Save");
    expect(words()).toContain(t("en", "checkups.done.already"));
    expect(words()).toContain("I had this done");
  });
});

it("a next date that changes elsewhere stays while they type how often", async () => {
  await show(<CheckupsScreen />, DETAILS);
  await press("More: Eye test, Show");
  await press("Change: Eye test");
  await type("Every how many months?", "6");
  const newer = checkup({ ownNextOn: "2090-01-02" });
  api.getCheckups.mockResolvedValue(all([newer]));
  await comeBack();
  expect(field("Every how many months?").props.value).toBe("6");
  api.changeCheckup.mockResolvedValue(all([{ ...newer, ownIntervalMonths: 6 }]));
  await press("Save");
  expect(api.changeCheckup).toHaveBeenCalledExactlyOnceWith({ checkup: "own", intervalMonths: 6 });
});

it("one of their own can be added, and only its name is needed", async () => {
  await show(<CheckupsScreen />, DETAILS);
  await press("Add a checkup");
  await press("Save");
  expect(api.addCheckup).not.toHaveBeenCalled();
  await type("Name", " Skin check ");
  await type("Every how many months?", "0");
  await press("Save");
  expect(api.addCheckup).not.toHaveBeenCalled();
  await type("Every how many months?", "12");
  api.addCheckup.mockResolvedValue(all([checkup({ name: "Skin check" })]));
  await press("Save");
  expect(api.addCheckup).toHaveBeenCalledExactlyOnceWith({
    ...{ name: "Skin check", intervalMonths: 12, nextOn: null, draftId: expect.any(String) },
  });
  expect(words()).toContain("Skin check");
});

it("sexual health is not there until they turn it on", async () => {
  const theirs = checkup({ id: "s", name: "Made up test", section: "sexual", status: "due" });
  api.getCheckups.mockResolvedValue(all([theirs]));
  await show(<CheckupsScreen />, DETAILS);
  expect(words()).not.toContain("Made up test");
  const sexualHealth = { isOn: true, isSexuallyActive: null, hasHigherChance: null };
  api.chooseCheckups.mockResolvedValue(all([theirs], { sexualHealth }));
  await press("Show sexual health checkups");
  expect(api.chooseCheckups).toHaveBeenLastCalledWith({ isOn: true });
  expect(words()).toContain("Made up test");
});

describe("the words", () => {
  const dates = datesIn("GB");
  it("say how often, and that a long time ago is no judgement", () => {
    expect(everyInWords(null, false)).toBeNull();
    expect(everyInWords({ from: 12, to: 12 }, false)).toMatch(/year/);
    expect(everyInWords({ from: 36, to: 60 }, false)).toMatch(/3.*5/);
  });
  it("say when it was last and when it is next", () => {
    const on = { value: "2019", precision: "year" as const };
    const lines = timesInWords(
      checkup({ done: [{ id: "a", on, test: null }], next: "2999-01-02", nextFrom: "own_date" }),
      dates,
    );
    expect(lines[0]).toContain("2019");
    expect(lines[1]).toContain("2 January 2999");
    expect(lines).toHaveLength(3);
    expect(timesInWords(checkup({ status: "not_applicable" }), dates)).toEqual([]);
  });
});
