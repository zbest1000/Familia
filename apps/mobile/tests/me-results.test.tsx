// Lab results.

import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { t } from "@familia/copy";
import { Fragment, type ComponentType, type ReactNode } from "react";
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
import type * as ReactNavigation from "@react-navigation/native";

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
    .map(({ props }) => String(props.accessibilityLabel).replace(/\u00a0/g, " "));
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

/**
 * A stack with the rules of the real React Navigation, not those of `navigation.tsx`, which stands in
 * for it everywhere else. It shows only the screen in front.
 */
async function realStack(screens: Record<string, ComponentType<never>>, first: object) {
  const from = createRequire(import.meta.url).resolve("@react-navigation/native/package.json");
  const core = createRequire(from).resolve("@react-navigation/core");
  const { BaseNavigationContainer, createNavigatorFactory, useNavigationBuilder, ...real } =
    (await import(/* @vite-ignore */ pathToFileURL(core).href)) as typeof ReactNavigation;
  const ref = real.createNavigationContainerRef<Record<string, object | undefined>>();
  function InFront(given: { children: ReactNode }) {
    const { state, descriptors, NavigationContent } = useNavigationBuilder(
      real.StackRouter,
      given as never,
    );
    const { key = "" } = state.routes[state.index] ?? {};
    return (
      <NavigationContent>
        <Fragment key={key}>{Reflect.get(descriptors, key)?.render()}</Fragment>
      </NavigationContent>
    );
  }
  const Stack = createNavigatorFactory(InFront)() as unknown as {
    Navigator: ComponentType<{ children: ReactNode }>;
    Screen: ComponentType<{ name: string; component: ComponentType; initialParams: object }>;
  };
  return {
    stack: (
      <BaseNavigationContainer ref={ref}>
        <Stack.Navigator>
          {Object.entries(screens).map(([name, screen]) => (
            <Stack.Screen
              key={name}
              name={name}
              component={screen as ComponentType}
              initialParams={first}
            />
          ))}
        </Stack.Navigator>
      </BaseNavigationContainer>
    ),
    ways: {
      push: (name: string, params: object) => ref.dispatch(real.StackActions.push(name, params)),
      goBack: () => ref.goBack(),
      canGoBack: () => ref.canGoBack(),
    },
  };
}

const EARLIER = result("e", { value: "4.9", takenOn: { value: "2025-01-02", precision: "day" } });

describe("lab results", () => {
  it("names nothing of a sensitive one in the list", async () => {
    on("listLabResults").mockResolvedValue([result("r"), SECRET]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("Cholesterol\n2 January 2026\n5.1 mmol/L\nH\n");
    expect(words()).toContain("Sensitive lab result");
    expect(words()).not.toMatch(/Secret test|777/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has a chart of the test over time, and the same as a table, without a judgement", async () => {
    on("listLabResults").mockResolvedValue([result("r"), EARLIER, SECRET]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).toContain("This test over time");
    // With the unit, and with the whole date as everywhere on the page of a record.
    expect(chart()[0]?.props.accessibilityLabel).toMatch(
      /^Newest: 5\.1 mmol\/L, 2 January 2026\. Lowest: 4\.9 mmol\/L, 2 January 2025\./,
    );
    expect(words()).toMatch(/2 January 2025\n2 January 2026\n/);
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
    const push = vi.fn();
    Object.assign(alone, { push });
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
    // The way back is above the long table, and it didn't move.
    expect(words()).toMatch(/Newest: [^]*Show as a chart[^]*<4 mmol\/L/);
    expect(words()).toContain("You're looking at this one.");
    expect(row("2 January 2025")).toMatch(/^no row/);
    await press(row("2 January 2024"));
    expect(push).toHaveBeenCalledExactlyOnceWith("Result", { kind: "results", id: "u" });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("leads back from an older one to the one they came from", async () => {
    const all = [result("r"), EARLIER];
    on("listLabResults").mockResolvedValue(all);
    on("getLabResult").mockImplementation(async (id: string) => all.find((one) => one.id === id));
    const { stack, ways } = await realStack({ Result: ResultScreen }, { id: "r" });
    Object.assign(alone, { push: ways.push });
    await show(stack, DETAILS);
    expect(words()).toContain("5.1 mmol/L");
    expect(words()).not.toContain("4.9 mmol/L");
    await press("Show as a table");
    await press(row("2 January 2025"));
    expect(words()).toMatch(/Result\n4\.9 mmol\/L/);
    expect(words()).toContain("Newest: 5.1 mmol/L, 2 January 2026");
    await act(async () => ways.goBack());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(words()).toMatch(/Result\n5\.1 mmol\/L/);
    expect(ways.canGoBack()).toBe(false);
  });

  it("opens only one other if they press twice", async () => {
    const push = vi.fn();
    Object.assign(alone, { push });
    on("listLabResults").mockResolvedValue([result("r"), EARLIER]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultScreen {...at("r")} />, DETAILS);
    await press("Show as a table");
    // The other one is in front already.
    vi.spyOn(alone, "isFocused").mockReturnValueOnce(false);
    await press(row("2 January 2025"));
    expect(push).not.toHaveBeenCalled();
    await press(row("2 January 2025"));
    expect(push).toHaveBeenCalledOnce();
  });

  it("has the results of a chart as one row, with the newest", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    on("listLabResults").mockResolvedValue([EARLIER, result("r", { flag: "High" })]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("Cholesterol\n2 January 2026 · 2 results\n5.1 mmol/L\nHigh\n");
    // Who hears it knows whose word it is.
    expect(row("Cholesterol")).toBe(
      "Cholesterol, 2 January 2026 · 2 results, 5.1 mmol/L, The lab's mark: High",
    );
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

  it("has a result in words as it is, and those that don't count apart", async () => {
    on("listLabResults").mockResolvedValue([
      result("w", { name: "Strep test", value: "Negative", unit: null, flag: null }),
      // A unit beside words makes no sense.
      result("n", { name: "TSH", value: "Not enough blood", unit: "mIU/L", flag: null }),
      result("a", { name: "Ferritin", value: "About 5", unit: "ng/mL", flag: null }),
      result("m", { name: "Iron", value: null, takenOn: null }),
      result("x", { name: "Hemoglobin", status: "cancelled" }),
    ]);
    await show(<ResultsScreen />, DETAILS);
    // The day comes first in every row.
    expect(words()).toContain("Strep test\n2 January 2026\nNegative\n");
    expect(words()).toContain("TSH\n2 January 2026\nNot enough blood\n");
    expect(words()).toContain("About 5 ng/mL");
    // Without a result, the mark says what it is.
    expect(words()).toContain("Iron\nThe lab's mark: H\n");
    expect(words()).toMatch(/Your results[^]*Strep test[^]*Canceled, or[^]*Hemoglobin/);
    expect(words()).toContain("Hemoglobin\n2 January 2026\nCanceled\n5.1 mmol/L");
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
    expect(words()).toContain("5.1 mmol/L\nH\n");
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
    expect(words()).toContain("We couldn't load your lab results.");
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
