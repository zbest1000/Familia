// The timeline, and the rows that lead to it and to the results.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { momentHere } from "../src/lib/me/timeline";
import { MainNavigator } from "../src/navigation/MainNavigator";
import { TimelineScreen } from "../src/screens/me/TimelineScreen";

import {
  close,
  comeBack,
  field,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { DETAILS, offline } from "./me";
import { haveNothing, LISTS, MADE, on, result, SECRET } from "./me-records";
import { alone } from "./navigation";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => (await import("./me-records")).asModule);
const opened = vi.spyOn(Linking, "openURL");

beforeEach(haveNothing);
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

/** The whole name of the row that begins with this. */
const row = (title: string): string => {
  const found = root().findAll(
    ({ type, props }): boolean =>
      String(type) === "Pressable" &&
      String(props.accessibilityLabel).startsWith(title) &&
      props.accessibilityRole !== "tab",
  );
  if (!found[0]) throw new Error(`no row "${title}" in:\n${words()}`);
  return String(found[0].props.accessibilityLabel);
};

describe("the timeline", () => {
  const condition = (id: string, some: object = {}) => ({
    ...{ id, name: "Asthma", status: "active", source: "manual", sensitivity: "standard" },
    ...{ onset: { value: "2019", precision: "year" }, resolved: null, severity: "mild" },
    ...{ notes: "Since the move", ...MADE, ...some },
  });
  const fill = () => {
    on("listConditions").mockResolvedValue([condition("c")]);
    on("listLabResults").mockResolvedValue([result("r"), SECRET]);
  };

  it("has everything, the newest first, and nothing of a sensitive record", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    const shown = words();
    expect(shown.indexOf("Cholesterol")).toBeLessThan(shown.indexOf("Asthma"));
    expect(shown).toContain("Start: 2019");
    expect(shown).toContain("Sensitive lab result");
    expect(shown).toContain(t("en", "timeline.sensitiveHint"));
    expect(shown).not.toMatch(/Secret test|777/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    expect(shown).not.toMatch(/family/i);
  });

  it("says what a clinician wrote and that it is not verified, also of a measurement", async () => {
    const written = { source: "clinician_reported", changedByUser: false };
    const weight = {
      ...{ id: "m", reading: { kind: "weight", typed: { value: 70, unit: "kg" } }, notes: null },
      ...{ measuredOn: "2026-01-03", ...MADE },
    };
    on("listConditions").mockResolvedValue([condition("c", written)]);
    on("listMeasurements").mockResolvedValue([
      { ...weight, ...written },
      { ...weight, id: "own", source: "manual", changedByUser: false },
    ]);
    await show(<TimelineScreen />, DETAILS);
    expect(words().match(/written by a clinician, not verified/g)).toHaveLength(2);
  });

  it("is searched on the phone, also in what a row doesn't show", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    const asked = LISTS.map((name) => on(name).mock.calls.length);
    await type("Search", "move");
    expect(words()).toContain("1 found");
    expect(words()).toContain("Found in: Notes");
    expect(words()).not.toContain("Cholesterol");
    // What a sensitive record says can't be found either.
    await type("Search", "777");
    expect(words()).toContain('Nothing found for "777".');
    expect(LISTS.map((name) => on(name).mock.calls.length)).toEqual(asked);
  });

  it("opens the screen of each kind", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    const base = { source: "manual", sensitivity: "sensitive", status: "active", ...MADE };
    const day = "2026-01-02T12:00:00.000Z";
    const none = { physical: null, mental: null, energy: null, freeText: null };
    const measured = { kind: "heart_rate", perMinute: 61 };
    const some: [string, object, string, string, object][] = [
      ["listConditions", base, "Sensitive condition", "Condition", { kind: "conditions" }],
      ["listMedications", base, "Sensitive medication", "Medication", { kind: "medications" }],
      ["listAllergies", base, "Sensitive allergy", "Allergy", { kind: "allergies" }],
      ["listImmunizations", base, "Sensitive vaccine", "Vaccine", { kind: "vaccines" }],
      ["listVisits", base, "Sensitive visit", "Visit", { kind: "visits" }],
      ["listLabResults", base, "Sensitive lab result", "Result", { kind: "results" }],
      ["listDocuments", base, t("en", "vault.sensitive"), "Document", {}],
      [
        "listMeasurements",
        { ...MADE, measuredOn: "2026-01-02", notes: null, reading: measured },
        t("en", "measurements.value.heart_rate", { value: 61 }),
        ...(["ChangeMeasurement", {}] as const),
      ],
      [
        "listCheckIns",
        { ...MADE, ...none, pain: null, scoredAt: day, symptoms: ["headache"] },
        t("en", "journal.symptom.headache"),
        ...(["OneCheckIn", {}] as const),
      ],
    ];
    for (const [list, one] of some) on(list).mockResolvedValue([{ id: list, ...one }]);
    await show(<TimelineScreen />, DETAILS);
    for (const [id, , name, route, params] of some) {
      await press(row(name));
      expect(goTo).toHaveBeenLastCalledWith(route, { ...params, id });
    }
  });

  it("has the months, and at the end of its year what has none", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toMatch(/January 2026\n[^]*Cholesterol\n[^]*2019, month not known\n[^]*Asthma/);
  });

  it("says by the search what it doesn't find: only if there is something sensitive", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    // Between the search and everything else.
    const shown = words();
    const hint = shown.indexOf(t("en", "timeline.sensitiveHint"));
    expect(hint).toBeGreaterThan(shown.indexOf("Search\n"));
    expect(hint).toBeLessThan(shown.indexOf("Everything"));
    on("listLabResults").mockResolvedValue([result("r")]);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).not.toContain(t("en", "timeline.sensitiveHint"));
  });

  it("says for what and where nothing was found, with a way on", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    await press("Show: Lab results");
    await type("Search", "move");
    expect(words()).toContain('Nothing found for "move" in Lab results.');
    await press("Search in everything");
    expect(words()).toContain("Asthma");
    await press("Clear the search");
    expect(field("Search").props.value).toBe("");
    expect(words()).toContain("Cholesterol");
  });

  it("can be read with large text on a narrow phone", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    await setPhone({ width: 360, fontScale: 2 });
    expect(words()).toMatch(/Cholesterol[^]*Asthma/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("can show one kind", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    await press("Show: Conditions");
    expect(words()).toContain("Asthma");
    expect(words()).not.toContain("Cholesterol");
    await press("Show: Visits");
    expect(words()).toContain("None added yet.");
  });

  it("says which kinds are missing, and keeps the rest", async () => {
    fill();
    on("listVisits").mockImplementation(offline);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("This is missing: Visits.");
    expect(words()).toContain("Asthma");
    on("listVisits").mockResolvedValue([]);
    await press("Try again");
    expect(words()).not.toContain("This is missing");
    expect(on("listConditions")).toHaveBeenCalledOnce();
  });

  it("asks again when they come back, and keeps what it has if that fails", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    on("listLabResults").mockImplementation(offline);
    on("listConditions").mockResolvedValue([condition("c", { name: "Hay fever" })]);
    await comeBack();
    expect(words()).toContain("Hay fever");
    expect(words()).toContain("Cholesterol");
    expect(words()).not.toContain("This is missing");
  });

  it("says that nothing is there only if it knows", async () => {
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("Nothing here yet.");
    for (const name of LISTS) on(name).mockImplementation(offline);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).not.toContain("Nothing here yet.");
  });

  it("puts a moment on the day of the phone", () => {
    expect(momentHere(new Date(2026, 0, 2, 3, 4).toISOString())).toBe("2026-01-02T03:04");
  });
});

it("their rows open screens of the app, and those of the website still lead there", async () => {
  on("listLabResults").mockResolvedValue([result("r")]);
  on("getLabResult").mockResolvedValue(result("r"));
  await show(<MainNavigator />, DETAILS);
  await press("Records");
  expect(row("Lab results")).not.toContain("On the website");
  expect(row("Connect")).toContain("On the website");
  await press(row("Timeline"));
  await press(row("Cholesterol"));
  // One title: the one of the page itself.
  expect(words().trim().split("\n")[0]).toBe("Cholesterol");
  await press("Change");
  expect(field("Result").props.value).toBe("5.1");
  expect(opened).not.toHaveBeenCalled();
});
