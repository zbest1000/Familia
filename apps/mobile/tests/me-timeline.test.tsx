// The timeline, and the rows that lead to it and to the results.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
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
  return String(found[0].props.accessibilityLabel).replace(/\u00a0/g, " ");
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
    expect(words().match(/Written by a clinician, not verified/g)).toHaveLength(2);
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

  it("names a measurement and a check-in before what they say, like everything else", async () => {
    on("listMeasurements").mockResolvedValue([
      {
        ...{ id: "m", ...MADE, measuredOn: "2026-01-03", notes: null },
        reading: { kind: "blood_pressure", systolic: 118, diastolic: 76 },
      },
    ]);
    on("listCheckIns").mockResolvedValue([
      {
        ...{ id: "c", ...MADE, scoredAt: "2026-01-02T12:00:00.000Z", freeText: null },
        ...{ physical: 6, mental: 5, energy: 4, pain: 0, symptoms: ["back pain", "Hiccups"] },
      },
      {
        ...{ id: "n", ...MADE, scoredAt: "2026-01-01T12:00:00.000Z", freeText: "Slept badly" },
        ...{ physical: null, mental: null, energy: null, pain: null, symptoms: [] },
      },
    ]);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("Blood pressure\n3 January 2026\n118 over 76 mmHg\n");
    // In the order of the form. 0 is an answer.
    expect(words()).toContain(
      "Check-in\n2 January 2026\nPain 0, Mood 5, Energy 4, Body 6\nBack pain, Hiccups\n",
    );
    expect(words()).toContain("Check-in\n1 January 2026\nWith a note\n");
    // No line ends with a dot, and no number stands alone.
    const said = root().findAll(
      ({ type, props }) => String(type) === "Text" && /Mood/.test(String(props.children)),
    );
    expect(String(said[0]?.props.children)).toContain(", Mood\u00a05, ");
    await type("Search", "118 blood");
    expect(words()).toContain("1 found");
  });

  it("leaves out what is so for nearly every row, and keeps the other marks", async () => {
    fill();
    on("listVisits").mockResolvedValue([
      {
        ...{ id: "v", ...MADE, source: "manual", sensitivity: "standard", status: "planned" },
        ...{ type: "dental", reason: null, startTime: "2026-02-03T14:00:00.000Z", endTime: null },
      },
    ]);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).not.toMatch(/added by you/i);
    expect(words()).toMatch(/Dentist\nVisit · [^\n]+\nPlanned\n/);
    expect(words()).toContain("Cholesterol\nLab result · 2 January 2026\n5.1 mmol/L\n");
    // The filter says the kind.
    await press("Show: Lab results");
    expect(words()).toContain("Cholesterol\n2 January 2026\n5.1 mmol/L\n");
    expect(words()).toContain("Sensitive lab result\nAdded 2 January 2026\n");
    expect(words()).not.toMatch(/Secret test|777/);
  });

  it("never has the AM or PM of a visit alone in the next line", async () => {
    on("listVisits").mockResolvedValue([
      {
        ...{ id: "v", ...MADE, source: "manual", sensitivity: "standard", status: "planned" },
        ...{ type: "dental", reason: null, startTime: "2026-02-03T14:00:00.000Z", endTime: null },
      },
    ]);
    await show(<TimelineScreen />, { ...DETAILS, country: "US" });
    const said = root()
      .findAll(({ type }) => String(type) === "Text")
      .map(({ props }) => String(props.children));
    expect(said.filter((line) => line.includes("2:00\u00a0PM"))).toHaveLength(1);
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
        "Resting heart rate, 2 January 2026, 61 beats a minute",
        ...(["ChangeMeasurement", {}] as const),
      ],
      [
        "listCheckIns",
        { ...MADE, ...none, pain: null, scoredAt: day, symptoms: ["headache"] },
        "Check-in, 2 January 2026, Headache",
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
    // Before the list, and below the search and its filters: it would push them down when it comes.
    const shown = words();
    const hint = shown.indexOf(t("en", "timeline.sensitiveHint"));
    expect(hint).toBeGreaterThan(shown.indexOf("Everything"));
    expect(hint).toBeLessThan(shown.indexOf("January 2026"));
    on("listLabResults").mockResolvedValue([result("r")]);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).not.toContain(t("en", "timeline.sensitiveHint"));
  });

  it("has the search and the filters with the gray shapes, and nothing moves them", async () => {
    let come = (_: unknown[]) => {};
    fill();
    on("listLabResults").mockReturnValue(new Promise((resolve) => (come = resolve)));
    await show(<TimelineScreen />, DETAILS);
    // It may have nothing, and then they would only flash.
    expect(() => field("Search")).toThrow();
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 350));
    });
    expect(root().findAllByProps({ accessibilityRole: "progressbar" })).not.toEqual([]);
    const above = () => {
      const shown = words();
      return shown.slice(0, shown.indexOf("Documents") + "Documents".length);
    };
    const [before, search] = [above(), field("Search")];
    expect(before).toContain("Everything");
    await act(async () => come([SECRET]));
    expect(words()).toContain("Asthma");
    expect(above()).toBe(before);
    expect(field("Search")).toBe(search);
  });

  it("has the lab's mark below a result, as the list of results has it", async () => {
    on("listLabResults").mockResolvedValue([result("r", { flag: "High" })]);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("5.1 mmol/L\nHigh\n");
    expect(row("Cholesterol")).toBe(
      `Cholesterol, Lab result · 2 January 2026, 5.1 mmol/L, ${t("en", "field.testFlag")}: High`,
    );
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
    // One of them may be old, and it says so until it knows.
    expect(words()).toContain("This may be out of date.");
    const asked = on("listConditions").mock.calls.length;
    on("listLabResults").mockResolvedValue([result("r", { name: "Ferritin" })]);
    await press("Try again");
    expect(words()).toContain("Ferritin");
    expect(words()).not.toContain("This may be out of date.");
    expect(on("listConditions")).toHaveBeenCalledTimes(asked);
  });

  it("says that nothing is there only if it knows", async () => {
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("Nothing here yet.");
    for (const name of LISTS) on(name).mockImplementation(offline);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).not.toContain("Nothing here yet.");
    // Not a list of all kinds.
    expect(words()).toContain("We couldn't load your timeline.");
    expect(words()).not.toContain("This is missing");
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
