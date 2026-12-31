// Weight, blood pressure and resting heart rate: the list, the chart, the table, and the form.

import { t } from "@familia/copy";
import { addDays, partsOfDate, todayHere, type Measurement } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { StyleSheet } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notice } from "../src/lib/notice";
import { takeNext } from "../src/lib/say-next";
import { AddMeasurementScreen } from "../src/screens/measurements/AddMeasurementScreen";
import { ChangeMeasurementScreen } from "../src/screens/measurements/ChangeMeasurementScreen";
import {
  catchUp,
  changesIn,
  editOf,
  emptyFields,
  fieldsOf,
  numberIn,
  problemOf,
  type Fields,
} from "../src/screens/measurements/form";
import { MeasurementsScreen } from "../src/screens/measurements/MeasurementsScreen";
import { heightInWords } from "../src/screens/measurements/words";
import { colors, SaveFoot, Wrong } from "../src/ui";

import {
  button,
  close,
  comeBack,
  field,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  typeAtOnce,
  words,
} from "./helpers";
import { alone } from "./navigation";

const { api } = vi.hoisted(() => ({
  api: {
    listMeasurements: vi.fn(),
    getMeasurement: vi.fn(),
    addMeasurement: vi.fn(),
    updateMeasurement: vi.fn(),
    deleteMeasurement: vi.fn(),
    getHealthProfile: vi.fn(),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));

const kg = (value: number) => ({ kind: "weight", typed: { value, unit: "kg" } }) as const;
const measured = (some: Partial<Measurement> = {}): Measurement =>
  ({
    ...{ id: "one", reading: kg(70), measuredOn: "2026-05-14", notes: null },
    ...{ updatedAt: "2026-05-14T12:00:00.000Z", createdAt: "2026-05-14T12:00:00.000Z" },
    ...some,
  }) as Measurement;
const pressure = { kind: "blood_pressure", systolic: 121, diastolic: 79 } as const;
const height = (value: number) => ({
  answers: { heightCm: { state: "answered", value, typed: { value, unit: "cm" }, at: "x" } },
});
const refusal = (status: number, body: object) =>
  new FamiliaClient({
    ...{ baseUrl: "http://api.example.com", retry: 0 },
    fetch: async () => Response.json(body, { status }),
  })
    .getMeasurement("one")
    .catch((err: unknown) => err);
const goTo = vi.spyOn(alone, "navigate");
const goBack = vi.spyOn(alone, "goBack");

/** What a day is called depends on today. */
const TODAY = new Date(2026, 4, 14, 12);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: TODAY });
  api.listMeasurements.mockResolvedValue([]);
  api.getMeasurement.mockResolvedValue(measured());
  api.addMeasurement.mockResolvedValue({});
  api.updateMeasurement.mockResolvedValue({});
  api.deleteMeasurement.mockResolvedValue(undefined);
  api.getHealthProfile.mockResolvedValue({ answers: {} });
});
afterEach(async () => {
  await close();
  // Not all mocks: `comeBack` listens with one of its own.
  for (const call of Object.values(api)) call.mockReset();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("the measurements", () => {
  const three = [
    measured({ notes: "After breakfast" }),
    measured({ id: "two", reading: kg(71.5), measuredOn: "2026-05-01" }),
    measured({ id: "three", reading: pressure, measuredOn: "2026-04-01" }),
  ];

  it("lead with the newest, and have all values as rows below", async () => {
    api.listMeasurements.mockResolvedValue(three);
    api.getHealthProfile.mockResolvedValue(height(180));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("Newest\n70\nkg\nToday\n");
    expect(words()).toContain("All values");
    expect(words()).toContain("Today\nBMI 21.6 · After breakfast\n70 kg");
    expect(words()).toContain("1 May\nBMI 22.1\n71.5 kg");
    expect(words()).toContain("the height in your health answers, 180 cm.");
    expect(words()).not.toMatch(/normal|healthy|overweight/i);
    await press("What do you want to see?: Blood pressure");
    expect(words()).toContain("Newest\n121 over 79\nmmHg\n1 April\n");
    expect(words()).not.toContain("BMI");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("1 April, 121 over 79 mmHg");
    expect(goTo).toHaveBeenCalledWith("ChangeMeasurement", { id: "three" });
  });

  it("keep the line of kinds where it is when another one is pressed", async () => {
    api.listMeasurements.mockResolvedValue(three);
    await show(<MeasurementsScreen />);
    const line = () =>
      root().find(({ type, props }) => String(type) === "ScrollView" && props.horizontal);
    const [before, pressed] = [line(), button("What do you want to see?: Resting heart rate")];
    await press("What do you want to see?: Resting heart rate");
    // The same ones, so it is scrolled as before, and a screen reader is still on what they pressed.
    expect(line()).toBe(before);
    expect(button("What do you want to see?: Resting heart rate")).toBe(pressed);
    expect(pressed.props.accessibilityState).toEqual({ checked: true });
  });

  const kinds = () =>
    root().findAll(
      ({ type, props }) => String(type) === "Pressable" && props.accessibilityRole === "radio",
    );
  /** Until the gray shapes are there. */
  const waitForShapes = () =>
    act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 350));
    });
  const isWaiting = () => root().findAllByProps({ accessibilityRole: "progressbar" }).length > 0;

  it("have the kinds with the gray shapes, and none looks chosen until it is known", async () => {
    let come = (_: Measurement[]) => {};
    api.listMeasurements.mockReturnValue(new Promise((resolve) => (come = resolve)));
    await show(<MeasurementsScreen />);
    // It may have nothing, and then the kinds would only flash.
    expect(kinds()).toEqual([]);
    expect(isWaiting()).toBe(false);
    await waitForShapes();
    expect(isWaiting()).toBe(true);
    const chosen = () => kinds().map(({ props }) => props.accessibilityState.checked);
    expect(chosen()).toEqual([false, false, false]);
    const before = kinds()[1];
    await act(async () => come(three.slice(2)));
    expect(chosen()).toEqual([false, true, false]);
    expect(kinds()[1]).toBe(before);
  });

  it("keep the kinds if they can't be loaded, and with each new try", async () => {
    api.listMeasurements.mockRejectedValueOnce(new Error("offline"));
    await show(<MeasurementsScreen />);
    expect(kinds()).toHaveLength(3);
    await waitForShapes();
    const [before] = kinds();
    let fail = (_: unknown) => {};
    api.listMeasurements.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await press("Try again");
    expect(words()).not.toContain("We couldn't load your measurements.");
    expect(kinds()[0]).toBe(before);
    await act(async () => fail(new Error("offline")));
    expect(words()).toContain("We couldn't load your measurements.");
    expect(kinds()[0]).toBe(before);
    // Once we know that there are none, there is nothing to choose from.
    await press("Try again");
    expect(words()).toContain(t("en", "phone.num.none"));
    expect(kinds()).toEqual([]);
  });

  it("begin the form with the kind that they chose, also before the list is there", async () => {
    api.listMeasurements.mockReturnValue(new Promise(() => {}));
    await show(<MeasurementsScreen />);
    await waitForShapes();
    // Nothing is chosen for them.
    await press("Add a measurement");
    expect(goTo).toHaveBeenLastCalledWith("AddMeasurement", { fromList: true });
    await press("What do you want to see?: Blood pressure");
    await press("Add a measurement");
    expect(goTo).toHaveBeenLastCalledWith("AddMeasurement", {
      ...{ fromList: true, kind: "blood_pressure" },
    });
  });

  it("begin with the chart and with the newest again for another kind", async () => {
    const many = (reading: Measurement["reading"]) =>
      Array.from({ length: 34 }, (_, i) =>
        measured({ id: `${reading.kind}${i}`, reading, measuredOn: addDays("2026-05-14", -i) }),
      );
    api.listMeasurements.mockResolvedValue([...many(kg(70)), ...many(pressure)]);
    await show(<MeasurementsScreen />);
    await press("Show older ones");
    expect(() => button("Show older ones")).toThrow();
    await press("Show as a table");
    await press("What do you want to see?: Blood pressure");
    expect(button("Show as a table")).toBeTruthy();
    expect(button("Show older ones")).toBeTruthy();
  });

  it("show the kind that they just added, unless they chose another one meanwhile", async () => {
    api.listMeasurements.mockResolvedValue(three);
    await show(<MeasurementsScreen />);
    const isOn = (kind: string) =>
      button(`What do you want to see?: ${kind}`).props.accessibilityState.checked;
    await press("What do you want to see?: Blood pressure");
    const added = measured({ id: "four", measuredOn: "2026-02-01" });
    // One that came from somewhere else moves nothing.
    api.listMeasurements.mockResolvedValue([...three, added]);
    await comeBack();
    expect(isOn("Blood pressure")).toBe(true);
    await press("Add a measurement");
    api.listMeasurements.mockResolvedValue([...three, added, { ...added, id: "five" }]);
    await comeBack();
    expect(isOn("Weight")).toBe(true);
    await press("Add a measurement");
    await press("What do you want to see?: Resting heart rate");
    api.listMeasurements.mockResolvedValue([...three, added, { ...added, id: "six" }]);
    await comeBack();
    expect(isOn("Resting heart rate")).toBe(true);
  });

  it("show the kind that they added, also if the list came while they were on the form", async () => {
    let come = (_: Measurement[]) => {};
    api.listMeasurements.mockReturnValueOnce(new Promise((resolve) => (come = resolve)));
    await show(<MeasurementsScreen />);
    await press("Add a measurement");
    await act(async () => come(three));
    const added = measured({ id: "four", reading: pressure, measuredOn: "2026-02-01" });
    api.listMeasurements.mockResolvedValue([...three, added]);
    await comeBack();
    expect(
      button("What do you want to see?: Blood pressure").props.accessibilityState.checked,
    ).toBe(true);
  });

  it("have no chart of a single one", async () => {
    api.listMeasurements.mockResolvedValue(three.slice(2));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("121 over 79");
    expect(root().findAllByProps({ accessibilityRole: "image" })).toEqual([]);
    expect(() => button("Show as a table")).toThrow();
    // The other kinds have nothing yet, and say so.
    await press("What do you want to see?: Resting heart rate");
    expect(words()).toContain("You haven't added a resting heart rate yet.");
    // The form begins with the kind that they look at.
    await press("Add a measurement");
    expect(goTo).toHaveBeenLastCalledWith("AddMeasurement", { fromList: true, kind: "heart_rate" });
  });

  it("say which one came from a health app", async () => {
    api.listMeasurements.mockResolvedValue([measured({ source: "wearable" }), three[1]]);
    await show(<MeasurementsScreen />);
    expect(words().match(/From a health app/g)).toHaveLength(1);
  });

  it("say which one a clinician wrote, and that it is not verified", async () => {
    const source = "clinician_reported" as const;
    api.listMeasurements.mockResolvedValue([
      measured({ source, changedByUser: true }),
      measured({ id: "two", reading: kg(71.5), source: "manual", changedByUser: false }),
    ]);
    await show(<MeasurementsScreen />);
    expect(words()).toContain("Written by a clinician, not verified · changed by you");
    expect(words().match(/not verified/g)).toHaveLength(1);
  });

  it("ask for the height only beside a weight, and lead to it", async () => {
    api.listMeasurements.mockResolvedValue([three[2]]);
    await show(<MeasurementsScreen />);
    expect(api.getHealthProfile).not.toHaveBeenCalled();
    api.listMeasurements.mockResolvedValue(three);
    await show(<MeasurementsScreen />);
    await press("Go to your health questions");
    expect(goTo).toHaveBeenCalledWith("Health", undefined);
    // Without an answer nobody knows whether there is one.
    api.getHealthProfile.mockRejectedValue(new Error("offline"));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("We couldn't load your height");
    expect(words()).toContain("70 kg");
  });

  it("say so when there are none, or they can't be loaded", async () => {
    await show(<MeasurementsScreen />);
    expect(words()).toContain(t("en", "phone.num.none"));
    await press("Add a measurement");
    expect(goTo).toHaveBeenCalledWith("AddMeasurement", { fromList: true });
    api.listMeasurements.mockRejectedValueOnce(new Error("offline"));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("We couldn't load your measurements.");
    expect(words()).not.toContain("You haven't added");
    await press("Try again");
    expect(words()).toContain(t("en", "phone.num.none"));
  });

  it("are drawn as lines, which a screen reader hears about, and shown as a table", async () => {
    const other = { ...pressure, systolic: 130 };
    api.listMeasurements.mockResolvedValue([
      measured({ reading: pressure }),
      measured({ id: "two", reading: other, measuredOn: "2026-05-01" }),
    ]);
    await show(<MeasurementsScreen />);
    const image = root().find(
      ({ type, props }) => String(type) === "View" && props.accessibilityRole === "image",
    );
    const drawing = image.find(({ props }) => typeof props.onLayout === "function");
    await act(async () => drawing.props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    const lines = drawing.findAll(({ type, props }) => String(type) === "Path" && props.fill);
    expect(lines).toHaveLength(2);
    // They differ in more than the place. From the left to the right.
    expect(lines.map(({ props }) => Boolean(props.strokeDasharray))).toEqual([false, true]);
    expect(lines[0]?.props.d).toMatch(/^M7\.0 [\d.]+L293\.0 [\d.]+$/);
    expect(drawing.findAll(({ type }) => String(type) === "Circle")).toHaveLength(4);
    // One color, which says nothing about the numbers.
    const colorsOf = lines.map(({ props }) => props.stroke);
    expect(new Set(colorsOf)).toEqual(new Set([colors.text]));
    expect(image.props.accessibilityLabel).toContain(
      "Upper number. Newest: 121 mmHg, Today. Lowest: 121 mmHg, Today. Highest: 130 mmHg, 1 May.",
    );
    expect(image.props.accessibilityLabel).toContain("Lower number. Newest: 79 mmHg, Today.");
    await press("Show as a table");
    const row = "Today, Upper number (mmHg): 121, Lower number (mmHg): 79";
    expect(root().findAllByProps({ accessibilityLabel: row }).length).toBeGreaterThan(0);
    await press("Show as a chart");
    expect(words()).toContain("Show as a table");
  });

  it("are all in the table, in the unit that they used last", async () => {
    const many = Array.from({ length: 34 }, (_, i) =>
      measured({ id: `m${i}`, reading: kg(100 - i), measuredOn: addDays("2026-05-14", -i) }),
    );
    const pounds = { kind: "weight", typed: { value: 154.5, unit: "lb" } } as const;
    api.listMeasurements.mockResolvedValue([...many, measured({ id: "lb", reading: pounds })]);
    await show(<MeasurementsScreen />);
    await press("Show as a table");
    const inTable = () =>
      root()
        .findAll(({ type }) => String(type) === "View")
        .map(({ props }) => String(props.accessibilityLabel))
        .filter((label) => label.includes("Weight (kg): "));
    expect(inTable()).toHaveLength(30);
    await press("Show older ones");
    expect(inTable()).toHaveLength(35);
    expect(inTable()[0]).toBe("Today, Weight (kg): 100");
    expect(inTable().at(-1)).toMatch(/Weight \(kg\): 70\.0\d$/);
  });

  it("stand below each other with large text on a narrow phone", async () => {
    await setPhone({ width: 360, fontScale: 2 });
    api.listMeasurements.mockResolvedValue(three.map((one) => ({ ...one, reading: pressure })));
    // `show` begins with the normal phone again.
    await show(<MeasurementsScreen />);
    await setPhone({ width: 360, fontScale: 2 });
    await press("Show as a table");
    // Without columns, each number has its name. The unit is above them all, and a screen reader
    // hears it with each.
    const said = words().replace(/\u00a0/g, " ");
    expect(said).toContain("Today\nUpper number: 121\nLower number: 79\n");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("the numbers beside the chart", () => {
  type Box = { height: number; lineHeight: number; fontSize: number; gap: number };
  const styleOf = (node: ReactTestInstance | undefined) =>
    StyleSheet.flatten(node?.props.style) as unknown as Box;
  const partsOf = (node: ReactTestInstance | undefined, kind = "View") =>
    node?.findAll(({ type, parent }) => String(type) === kind && hostAbove(parent) === node) ?? [];
  const hostAbove = (node: ReactTestInstance | null): ReactTestInstance | null =>
    !node || typeof node.type === "string" ? node : hostAbove(node.parent);
  const textIn = (node: ReactTestInstance | undefined) =>
    styleOf(node?.findAll(({ type }) => String(type) === "Text")[0]);

  it.each([0.85, 1, 2, 3.1])("stand beside their lines with text of size %s", async (fontScale) => {
    api.listMeasurements.mockResolvedValue([
      measured({ reading: pressure }),
      measured({ id: "two", reading: { ...pressure, systolic: 130 }, measuredOn: "2026-05-01" }),
    ]);
    await show(<MeasurementsScreen />);
    await setPhone({ width: 390, fontScale });
    const chart = root().find(
      ({ type, props }) => String(type) === "View" && props.accessibilityRole === "image",
    );
    const [names, middle, dates] = partsOf(chart);
    const [column, drawing] = partsOf(middle);
    const lines = (drawing?.findAll(({ type }) => String(type) === "Path") ?? []).flatMap(
      ({ props }) => /^M0 ([\d.]+)H/.exec(String(props.d))?.[1] ?? [],
    );
    const boxes = partsOf(column, "Text");
    expect(lines).toHaveLength(3);
    expect(boxes).toHaveLength(3);
    const { height } = styleOf(column);
    expect(height).toBe(styleOf(drawing).height);

    // Each number stands in its own line of text, and they are spread from the top to the bottom.
    expect(styleOf(column)).toMatchObject({ justifyContent: "space-between" });
    const high = styleOf(boxes[0]).lineHeight * fontScale;
    const centers = boxes.map((_, i) => high / 2 + (i * (height - high)) / 2);
    const ofLines = lines.map(Number).sort((a, b) => a - b);
    centers.forEach((center, i) => expect(center).toBeCloseTo(ofLines.at(i) ?? NaN, 0));
    // None is cut by a box around it.
    boxes.forEach((box) => expect(styleOf(box).height).toBeUndefined());

    // Letters are at most as high as their size, and in the middle of a line. The phone makes both
    // larger with the text.
    const halfOf = (text: Box) => (text.fontSize * fontScale) / 2;
    const roomIn = (text: Box) => ((text.lineHeight - text.fontSize) * fontScale) / 2;
    const [first = NaN, second = NaN, last = NaN] = centers;
    const half = halfOf(styleOf(boxes[0]));
    expect(2 * half).toBeLessThan(Math.min(second - first, last - second));
    const { gap } = styleOf(chart);
    expect(first - half).toBeGreaterThan(-gap - roomIn(textIn(names)));
    expect(last + half).toBeLessThan(height + gap + roomIn(textIn(dates)));
  });
});

describe("adding one", () => {
  type Params = Parameters<typeof AddMeasurementScreen>[0]["route"]["params"];
  const Add = (params: Params) => <AddMeasurementScreen route={{ params }} />;

  it("sends what was measured today, in the unit that they use", async () => {
    await show(<Add />, { preferredUnits: "imperial" });
    await press("Save");
    expect(api.addMeasurement).not.toHaveBeenCalled();
    await type("Weight", "154,5");
    await press("Save");
    expect(api.addMeasurement.mock.calls).toEqual([
      [
        {
          reading: { kind: "weight", typed: { value: 154.5, unit: "lb" } },
          ...{ measuredOn: todayHere(), notes: null, draftId: expect.any(String) },
        },
      ],
    ]);
    // One title, and below it what was saved.
    expect(words()).toMatch(/^Your weight is saved\.\n154\.5 lb · Today\n/);
    await press("Add a measurement");
    expect(field("Weight").props.value).toBe("");
  });

  it("says which field is wrong, and goes there", async () => {
    await show(<Add kind="blood_pressure" />);
    await type("Upper number", "121");
    moved.y = 500;
    await press("Save");
    expect(words()).toMatch(/Lower number: Write/);
    expect(moved.focused).toEqual(["Lower number"]);
    expect(moved.scrolledTo).toHaveLength(1);
    expect(api.addMeasurement).not.toHaveBeenCalled();
    await type("Lower number", "79");
    expect(words()).not.toMatch(/Lower number: Write/);
    await press("Save");
    expect(api.addMeasurement.mock.lastCall?.[0].reading).toEqual(pressure);
  });

  it("keeps what two fields say before it is drawn again", async () => {
    await show(<Add kind="blood_pressure" />);
    await typeAtOnce(["Upper number", "121"], ["Lower number", "79"]);
    await press("Save");
    expect(api.addMeasurement.mock.lastCall?.[0].reading).toEqual(pressure);
  });

  it("takes yesterday with one press", async () => {
    await show(<Add />);
    await type("Weight", "70");
    await press("Date: Yesterday");
    expect(words()).toContain("Wednesday, 13 May 2026");
    await press("Save");
    expect(api.addMeasurement.mock.lastCall?.[0].measuredOn).toBe("2026-05-13");
  });

  it("has the two numbers of a blood pressure below each other with large text", async () => {
    await show(<Add kind="blood_pressure" />);
    const rowOf = () =>
      field("Upper number").findAllByType("TextInput" as never).length &&
      root()
        .findAll(({ type, props }) => String(type) === "View" && Boolean(props.style))
        .filter(
          (view) =>
            Reflect.get(StyleSheet.flatten(view.props.style), "flexDirection") === "row" &&
            view.findAll(({ type }) => String(type) === "TextInput").length === 2,
        ).length;
    expect(rowOf()).toBe(1);
    // Once for both.
    expect(words().match(/mmHg/g)).toHaveLength(1);
    await setPhone({ width: 360, fontScale: 2 });
    expect(rowOf()).toBe(0);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("goes back to the list if they came from there", async () => {
    await show(<Add fromList />);
    await press("What did you measure?: Resting heart rate");
    // The unit stands beside the number, and who hears the page knows it from the hint.
    expect(words()).toMatch(/\nbeats a minute\n/);
    expect(field("Resting heart rate").props.accessibilityHint).toContain("beats in a minute");
    await type("Resting heart rate", "61");
    await press("Save");
    expect(api.addMeasurement.mock.lastCall?.[0].reading).toEqual({
      ...{ kind: "heart_rate", perMinute: 61 },
    });
    expect(goBack).toHaveBeenCalledOnce();
    // The list says it at its top.
    expect(takeNext()).toBe("Your resting heart rate is saved.");
  });

  it("says over the whole line that the two numbers are the wrong way round", async () => {
    await show(<Add kind="blood_pressure" />);
    await type("Upper number", "76");
    await type("Lower number", "118");
    await press("Save");
    const message = t("en", "measurements.diastolic.order");
    expect(api.addMeasurement).not.toHaveBeenCalled();
    // Below both, and in the foot.
    expect(words().split(message)).toHaveLength(3);
    // Not in the half of the lower number.
    const wide = root().findAll(
      ({ type, props }) => String(type) === "View" && props.style?.flex === 1,
    );
    const inHalf = wide.flatMap((half) => half.findAll(({ props }) => props.children === message));
    expect(inHalf).toEqual([]);
    // Both are red, as it is about both.
    const red = root().findAll(
      ({ type, props }) =>
        String(type) === "TextInput" &&
        StyleSheet.flatten(props.style).borderColor === colors.alarm,
    );
    expect(red.map(({ props }) => props.value)).toEqual(["76", "118"]);
    expect(root().findAllByType(Wrong)).toHaveLength(1);
    // The page went to it, and says there what is wrong.
    expect(moved.focused).toEqual(["Lower number"]);
    await type("Lower number. " + message, "60");
    expect(words()).not.toContain(message);
    // What is wrong with one of them stands at that one.
    await type("Lower number", "6");
    await press("Save");
    expect(root().findAllByType(Wrong)).toHaveLength(1);
  });

  it("keeps what they typed if it can't be saved, and says why if there are too many", async () => {
    await show(<Add />);
    await type("Weight", "70");
    api.addMeasurement.mockRejectedValueOnce(new Error("offline"));
    await press("Save");
    expect(field("Weight").props.value).toBe("70");
    // Nobody knows if it arrived.
    expect(words()).toContain(t("en", "form.unsure"));
    api.addMeasurement.mockRejectedValueOnce(await refusal(409, { error: "too_many_entries" }));
    await press("Save");
    expect(words()).toContain("You have as many measurements as we can keep.");
    const [first, second] = api.addMeasurement.mock.calls.map(([sent]) => sent.draftId);
    expect(second).toBe(first);
  });
});

describe("changing one", () => {
  const one = { route: { params: { id: "one" } } };
  const later = "2026-05-15T12:00:00.000Z";

  it("sends only what they changed", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    expect(words()).not.toContain("What did you measure?");
    await type("Weight", "69.5");
    await press("Save");
    expect(api.updateMeasurement.mock.calls).toEqual([
      ["one", { reading: kg(69.5), ifUpdatedAt: measured().updatedAt }],
    ]);
    expect(goBack).toHaveBeenCalledOnce();
    expect(takeNext()).toBe("Your weight is saved.");
  });

  it("goes back without a word if they changed nothing", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    await press("Save");
    expect(api.updateMeasurement).not.toHaveBeenCalled();
    expect(goBack).toHaveBeenCalledOnce();
    expect(takeNext()).toBeNull();
  });

  it("says what it replaces if the same was changed somewhere else", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    await type("Weight", "69.5");
    const now = measured({ reading: kg(80), notes: "From the website", updatedAt: later });
    const refused = await refusal(409, { error: "changed_since", current: now });
    api.updateMeasurement.mockRejectedValueOnce(refused);
    await press("Save");
    expect(words()).toContain("If you save, you replace this:\n80 kg");
    // The answer is in the page, and there is no other button for it.
    expect(root().findAllByType(SaveFoot)).toEqual([]);
    expect(moved.scrolledTo).toHaveLength(1);
    expect(field("Weight").props.value).toBe("69.5");
    expect(field("Note (optional)").props.value).toBe("From the website");
    await press("Save");
    expect(api.updateMeasurement).toHaveBeenLastCalledWith("one", {
      ...{ reading: kg(69.5), ifUpdatedAt: later },
    });
  });

  it("can be added as a new one if it was removed somewhere else", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    await type("Weight", "69.5");
    api.updateMeasurement.mockRejectedValueOnce(await refusal(404, { error: "not_found" }));
    await press("Save");
    expect(words()).toContain("This one was removed somewhere else.");
    expect(words()).not.toContain("We couldn't save this.");
    await press("Add it as a new record");
    expect(api.addMeasurement).toHaveBeenCalledWith(
      expect.objectContaining({ reading: kg(69.5), measuredOn: "2026-05-14" }),
    );
  });

  it("keeps what they typed if it was changed somewhere else and they come back", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    await type("Weight", "69.5");
    api.getMeasurement.mockResolvedValue(measured({ notes: "From the website", updatedAt: later }));
    await comeBack();
    expect(words()).toContain("Nothing is saved yet.");
    expect(field("Weight").props.value).toBe("69.5");
    expect(field("Note (optional)").props.value).toBe("From the website");
    // While they type on, the button is at the lower edge again.
    await type("Weight", "69.6");
    expect(root().findAllByType(SaveFoot)).toHaveLength(1);
  });

  it("says of which kind it is, which stays", async () => {
    api.getMeasurement.mockResolvedValue(measured({ reading: pressure }));
    await show(<ChangeMeasurementScreen {...one} />);
    expect(words()).toMatch(/^Blood pressure\n/);
    expect(field("Upper number").props.value).toBe("121");
  });

  it("removes it after a question", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    await press("Remove");
    expect(words()).toContain("Remove this measurement?");
    expect(api.deleteMeasurement).not.toHaveBeenCalled();
    await press("Remove it for good");
    expect(api.deleteMeasurement).toHaveBeenCalledExactlyOnceWith("one");
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("says so if it could not be removed and they left the screen meanwhile", async () => {
    const said = vi.spyOn(notice, "show");
    async function leaveAndFail(err: unknown) {
      let fail = (_: unknown) => {};
      api.deleteMeasurement.mockReturnValue(new Promise((_, reject) => (fail = reject)));
      await show(<ChangeMeasurementScreen {...one} />);
      await press("Remove");
      await press("Remove it for good");
      await close();
      await act(async () => {
        fail(err);
        await new Promise<void>((resolve) => setTimeout(resolve, 5));
      });
    }
    await leaveAndFail(await refusal(403, { error: "forbidden" }));
    expect(said).toHaveBeenLastCalledWith("We couldn't remove the record. It's still there.");
    await leaveAndFail(new Error("offline"));
    expect(said).toHaveBeenLastCalledWith(
      "We don't know if the record was removed. Look at it again to be sure.",
    );
    expect(said).toHaveBeenCalledTimes(2);
  });

  it("says so when it isn't there, or can't be loaded", async () => {
    api.getMeasurement.mockRejectedValue(new Error("offline"));
    await show(<ChangeMeasurementScreen {...one} />);
    expect(words()).toContain("Try again");
    api.getMeasurement.mockRejectedValue(await refusal(404, { error: "not_found" }));
    await show(<ChangeMeasurementScreen {...one} />);
    expect(words()).not.toMatch(/^Save$/m);
  });
});

describe("the form", () => {
  const typed = (some: Partial<Fields>) => problemOf({ ...emptyFields("kg"), ...some })?.message;
  const pair = (systolic: string, diastolic: string) =>
    ({ kind: "blood_pressure", systolic, diastolic }) as const;

  it("takes a comma or a point, and at most two decimals", () => {
    expect(["70", " 70,5 ", "70.25"].map(numberIn)).toEqual([70, 70.5, 70.25]);
    for (const text of ["", "70.255", "1.000,5", "-70", "7e1", "70."]) {
      expect(numberIn(text)).toBeNull();
    }
  });

  it("refuses what can't be right", () => {
    expect(typed({ weight: "70" })).toBeUndefined();
    expect(typed({ weight: "7" })).toBeTruthy();
    expect(typed(pair("121", "79"))).toBeUndefined();
    expect(typed(pair("79", "121"))).toContain("Check both.");
    expect(typed({ kind: "heart_rate", perMinute: "60.5" })).toBeTruthy();
    const on = (value: string, precision: "day" | "month" = "day") =>
      typed({ weight: "70", date: partsOfDate({ value, precision }) });
    expect(on("2999-01-01")).toBeTruthy();
    expect(on("2026-05", "month")).toBe("Add the date when you measured it.");
  });

  it("leaves a weight with more decimals than it shows alone", () => {
    const saved = fieldsOf(measured({ reading: kg(70.12345) }));
    expect(saved.weight).toBe("70.12");
    expect(changesIn({ ...saved, notes: "Morning" }, saved)).toEqual({ notes: "Morning" });
  });

  it("keeps what they changed, and takes over the rest", () => {
    const before = measured();
    const edit = { ...editOf(fieldsOf(before), before.updatedAt), notes: "Mine" };
    const there = { updatedAt: "2026-05-15T12:00:00.000Z" };
    const now = catchUp(edit, measured({ ...there, reading: kg(80) }));
    expect(now).toMatchObject({ fields: { weight: "80", notes: "Mine" }, clashes: [] });
    const clash = catchUp(edit, measured({ ...there, notes: "Theirs" }));
    expect(clash).toMatchObject({ fields: { notes: "Mine" }, clashes: ["notes"] });
    // The same in both is no clash.
    expect(catchUp(edit, measured({ ...there, notes: "Mine" })).clashes).toEqual([]);
  });
});

it("a height is said as it was typed", () => {
  expect(heightInWords({ value: 180, unit: "cm" })).toBe("180 cm");
  expect(heightInWords({ value: 71, unit: "in" })).toBe("5 ft 11 in");
});
