// Lab results.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResultScreen, ResultsScreen } from "../src/screens/me/ResultsScreens";
import { placesOf } from "../src/screens/me/TrendChart";

import {
  button,
  close,
  comeBack,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  words,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { at, haveNothing, on, result, SECRET } from "./me-records";
import { alone } from "./navigation";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => (await import("./me-records")).asModule);
const opened = vi.spyOn(Linking, "openURL");

beforeEach(haveNothing);
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

const EARLIER = result("e", { value: "4.9", takenOn: { value: "2025-01-02", precision: "day" } });

describe("lab results", () => {
  it("names nothing of a sensitive one in the list", async () => {
    on("listLabResults").mockResolvedValue([result("r"), SECRET]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("5.1 mmol/L · 2 January 2026");
    expect(words()).toContain("Sensitive lab result");
    expect(words()).not.toMatch(/Secret test|777/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has a chart of the test over time, and the same as a table, without a judgement", async () => {
    on("listLabResults").mockResolvedValue([result("r"), EARLIER, SECRET]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).toContain("This test over time");
    const [chart] = root().findAll((node) => node.props.accessibilityRole === "image");
    expect(chart?.props.accessibilityLabel).toMatch(/2.*2 January 2025.*2 January 2026/);
    expect(root().findAllByType("Circle" as never)).toHaveLength(2);
    // As the report has them.
    expect(words()).toMatch(/The lab's range\n0 to 5/);
    expect(words()).not.toMatch(/\b(good|bad|high|normal|healthy)\b/i);
    expect(words()).not.toMatch(/Secret test|777/);
    await press("Show as a table");
    expect(words()).toContain("4.9 mmol/L");
    await press("Show as a chart");
    expect(root().findAllByType("Circle" as never)).toHaveLength(2);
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

  it("puts the oldest at the left and the highest at the top", () => {
    const points = [
      { id: "a", day: "2025-01-01", number: 0 },
      { id: "b", day: "2025-01-02", number: 10 },
    ];
    const [a, b] = placesOf(points, { low: 0, high: 10, width: 100 });
    expect(a?.x).toBeLessThan(b?.x ?? 0);
    expect(a?.y).toBeGreaterThan(b?.y ?? 999);
    const same = placesOf([{ id: "a", day: "2025-01-01", number: 5 }], {
      ...{ low: 0, high: 10, width: 100 },
    });
    expect(same[0]?.x).toBe(50);
  });
});

it("says so if a result is not there any more", async () => {
  on("getLabResult").mockImplementation(() => refuse(404));
  await show(<ResultScreen {...at("x")} />, DETAILS);
  expect(words()).toContain("We can't find this");
  expect(() => button("Try again")).toThrow();
});
