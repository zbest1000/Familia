// Lab results.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { groupsOf } from "../src/lib/me/records";
import { ResultScreen, ResultsScreen } from "../src/screens/me/ResultsScreens";

import {
  button,
  close,
  comeBack,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  words,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { at, haveNothing, on, result, SECRET } from "./me-records";
import { alone } from "./navigation";

import type { LabResult } from "@familia/domain";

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
  const names = root()
    .findAll(({ type }) => String(type) === "Pressable")
    .map(({ props }) => String(props.accessibilityLabel));
  return names.find((name) => name.startsWith(title)) ?? `no row "${title}" in ${names.join("; ")}`;
};
const chart = () =>
  root().findAll(
    ({ type, props }) => String(type) === "View" && props.accessibilityRole === "image",
  );
/** The chart draws only when it knows its width. */
async function draw(): Promise<{ x: number; y: number }[]> {
  const [box] = chart()[0]?.findAll(({ props }) => typeof props.onLayout === "function") ?? [];
  await act(async () => box?.props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
  return root()
    .findAll(({ type }) => String(type) === "Circle")
    .map(({ props }) => ({ x: Number(props.cx), y: Number(props.cy) }));
}
const JUDGES = /\b(good|bad|high|low|normal|healthy|better|worse)\b/i;

const EARLIER = result("e", { value: "4.9", takenOn: { value: "2025-01-02", precision: "day" } });

describe("lab results", () => {
  it("names nothing of a sensitive one in the list", async () => {
    on("listLabResults").mockResolvedValue([result("r"), SECRET]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("Cholesterol\n2 January 2026\n5.1 mmol/L · H");
    expect(words()).toContain("Sensitive lab result");
    expect(words()).not.toMatch(/Secret test|777/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has a chart of the test over time, and the same as a table, without a judgement", async () => {
    on("listLabResults").mockResolvedValue([result("r"), EARLIER, SECRET]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).toContain("This test over time");
    expect(chart()[0]?.props.accessibilityLabel).toMatch(/Newest: 5\.1.*Lowest: 4\.9.*2025/);
    expect(await draw()).toHaveLength(2);
    // As the report has them.
    expect(words()).toMatch(/The lab's range\n0 to 5/);
    expect(words()).not.toMatch(JUDGES);
    expect(words()).not.toMatch(/Secret test|777/);
    // They are looking at the newest.
    expect(words()).not.toContain("Newest:");
    await press("Show as a table");
    expect(words()).toContain("4.9 mmol/L");
    expect(words()).not.toMatch(JUDGES);
    await press("Show as a chart");
    expect(await draw()).toHaveLength(2);
  });

  it("puts the oldest at the left and the highest at the top", async () => {
    on("listLabResults").mockResolvedValue([result("r"), EARLIER]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultScreen {...at("r")} />, DETAILS);
    const [first, last] = (await draw()).sort((a, b) => a.x - b.x);
    // The first is 4.9 and the last is 5.1.
    expect(first?.x).toBeLessThan(last?.x ?? 0);
    expect(first?.y).toBeGreaterThan(last?.y ?? 999);
  });

  it("leads from the newest to each older one, also to one that can't be drawn", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    const under = result("u", {
      ...{ value: "<4", flag: null, takenOn: { value: "2024-01-02", precision: "day" } },
    });
    on("listLabResults").mockResolvedValue([result("r"), EARLIER, under]);
    on("getLabResult").mockResolvedValue(EARLIER);
    await show(<ResultScreen {...at("e")} />, DETAILS);
    expect(words()).toContain("Newest: 5.1 mmol/L, 2 January 2026");
    expect(words()).toContain(t("en", "trend.notDrawn"));
    await press("Show as a table");
    expect(words()).toContain("<4 mmol/L");
    expect(words()).toContain("You're looking at this one.");
    expect(row("2 January 2025")).toMatch(/^no row/);
    await press(row("2 January 2024"));
    expect(goTo).toHaveBeenLastCalledWith("Result", { kind: "results", id: "u" });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has the results of a chart as one row, with the newest", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    on("listLabResults").mockResolvedValue([EARLIER, result("r", { flag: "High" })]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("Cholesterol\n2 January 2026 · 2 results\n5.1 mmol/L\nHigh");
    expect(words()).not.toContain("4.9");
    await press(row("Cholesterol"));
    expect(goTo).toHaveBeenLastCalledWith("Result", { kind: "results", id: "r" });
  });

  it("puts together only what one chart draws", () => {
    const day = (value: string) => ({ takenOn: { value, precision: "day" } });
    const all = [
      result("new"),
      result("mg", { unit: "mg/dL", ...day("2025-12-01") }),
      result("words", { value: "Negative", unit: null, ...day("2025-11-01") }),
      result("under", { value: "<4", ...day("2025-10-01") }),
      SECRET,
      result("covered", { sensitivity: "sensitive", ...day("2025-06-01") }),
      EARLIER,
      result("other", { name: "Ferritin", ...day("2024-01-01") }),
    ] as unknown as LabResult[];
    expect(groupsOf(all).map((group) => group.map(({ id }) => id))).toEqual([
      ["new", "e"],
      ...[["mg"], ["words"], ["under"], ["s"], ["covered"], ["other"]],
    ]);
  });

  it("has a result in words below the name, and those that don't count apart", async () => {
    on("listLabResults").mockResolvedValue([
      result("w", { name: "Strep test", value: "Negative", unit: null, flag: null }),
      result("x", { name: "Hemoglobin", status: "cancelled" }),
    ]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("Strep test\nNegative\n2 January 2026\n");
    expect(words()).toMatch(/Your results[^]*Strep test[^]*Cancelled[^]*Hemoglobin/);
  });

  it("have the sensitive ones in their own part, which says only when they were added", async () => {
    on("listLabResults").mockResolvedValue([SECRET, result("r")]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toMatch(/Cholesterol[^]*Sensitive results[^]*Sensitive lab result/);
    expect(row("Sensitive lab result")).toMatch(/^Sensitive lab result, Added 2 January 2026/);
  });

  it("can be read with large text on a narrow phone", async () => {
    on("listLabResults").mockResolvedValue([result("r"), EARLIER, SECRET]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultsScreen />, DETAILS);
    await setPhone({ width: 360, fontScale: 2 });
    expect(words()).toContain("5.1 mmol/L · H");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await show(<ResultScreen {...at("r")} />, DETAILS);
    await setPhone({ width: 360, fontScale: 2 });
    await press("Show as a table");
    expect(words()).toContain("4.9 mmol/L");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("say that they couldn't be loaded, and not that there are none", async () => {
    on("listLabResults").mockImplementation(offline);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).not.toContain("No lab results yet.");
    on("listLabResults").mockResolvedValue([result("r")]);
    await press("Try again");
    expect(words()).toContain("Cholesterol");
  });

  it("has no chart of a single one, and says if the others can't be loaded", async () => {
    on("getLabResult").mockResolvedValue(result("r"));
    on("listLabResults").mockResolvedValue([result("r")]);
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).not.toContain("This test over time");
    on("listLabResults").mockImplementation(offline);
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).toContain(t("en", "trend.loadFailed"));
    expect(words()).toContain("5.1 mmol/L");
  });

  it("are added in the app", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("No lab results yet.");
    await press("Add a lab result");
    expect(goTo).toHaveBeenLastCalledWith("AddResult", { kind: "results" });
    expect(opened).not.toHaveBeenCalled();
  });

  it("say nothing of a sensitive one on its own screen until they press Show", async () => {
    on("listLabResults").mockResolvedValue([SECRET, { ...SECRET, id: "s2", value: "778" }]);
    on("getLabResult").mockResolvedValue(SECRET);
    await show(<ResultScreen {...at("s")} />, DETAILS);
    expect(words()).toContain("Sensitive lab result");
    expect(words()).not.toMatch(/Secret test|77[78]|over time/);
    await press("Show, Sensitive lab result");
    expect(words()).toMatch(/Secret test[^]*777[^]*over time/);
    await comeBack();
    expect(words()).not.toMatch(/Secret test|77[78]/);
  });
});

it("says so if a result is not there any more", async () => {
  on("getLabResult").mockImplementation(() => refuse(404));
  await show(<ResultScreen {...at("x")} />, DETAILS);
  expect(words()).toContain("We can't find this");
  expect(() => button("Try again")).toThrow();
});
