// Weight, blood pressure and resting heart rate: the list, the chart, the table, and the form.

import { partsOfDate, todayHere, type Measurement } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import * as native from "react-native";
import { Alert, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import {
  close,
  field,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  type,
  words,
} from "./helpers";
import { alone } from "./navigation";

import type { ReactTestInstance } from "react-test-renderer";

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

beforeEach(() => {
  api.listMeasurements.mockResolvedValue([]);
  api.getMeasurement.mockResolvedValue(measured());
  api.addMeasurement.mockResolvedValue({});
  api.updateMeasurement.mockResolvedValue({});
  api.deleteMeasurement.mockResolvedValue(undefined);
  api.getHealthProfile.mockResolvedValue({ answers: {} });
});
afterEach(async () => {
  await close();
  vi.resetAllMocks();
});

describe("the measurements", () => {
  const three = [
    measured({ notes: "After breakfast" }),
    measured({ id: "two", reading: kg(71.5), measuredOn: "2026-05-01" }),
    measured({ id: "three", reading: pressure, measuredOn: "2026-04-01" }),
  ];

  it("have the BMI beside a weight when the height is known", async () => {
    api.listMeasurements.mockResolvedValue(three);
    api.getHealthProfile.mockResolvedValue(height(180));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("70 kg\nBMI 21.6\n14 May 2026\nAfter breakfast");
    expect(words()).toContain("the height in your health answers, 180 cm.");
    expect(words()).not.toMatch(/normal|healthy|overweight/i);
    await press("What do you want to see?: Blood pressure");
    expect(words()).toContain("121 over 79 mmHg");
    expect(words()).not.toContain("BMI");
    expect(words()).toContain("The chart starts when there are two.");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Change 121 over 79 mmHg, 1 April 2026");
    expect(goTo).toHaveBeenCalledWith("ChangeMeasurement", { id: "three" });
  });

  it("say which one a clinician wrote, and that it is not verified", async () => {
    const source = "clinician_reported" as const;
    api.listMeasurements.mockResolvedValue([
      measured({ source, changedByUser: true }),
      measured({ id: "two", reading: kg(71.5), source: "manual", changedByUser: false }),
    ]);
    await show(<MeasurementsScreen />);
    expect(words()).toContain("written by a clinician, not verified · changed by you");
    expect(words().match(/not verified/g)).toHaveLength(1);
  });

  it("ask for the height only beside a weight, and lead to it", async () => {
    api.listMeasurements.mockResolvedValue([three[2]]);
    await show(<MeasurementsScreen />);
    expect(api.getHealthProfile).not.toHaveBeenCalled();
    api.listMeasurements.mockResolvedValue(three);
    await show(<MeasurementsScreen />);
    await press("Go to your health answers");
    expect(goTo).toHaveBeenCalledWith("Health", undefined);
    // Without an answer nobody knows whether there is one.
    api.getHealthProfile.mockRejectedValue(new Error("offline"));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("We couldn't load your height");
    expect(words()).toContain("70 kg");
  });

  it("say so when there are none, or they can't be loaded", async () => {
    await show(<MeasurementsScreen />);
    expect(words()).toContain("You haven't added a weight yet.");
    await press("Add a measurement");
    expect(goTo).toHaveBeenCalledWith("AddMeasurement", { fromList: true });
    api.listMeasurements.mockRejectedValueOnce(new Error("offline"));
    await show(<MeasurementsScreen />);
    expect(words()).toContain("We couldn't load your measurements.");
    expect(words()).not.toContain("You haven't added");
    await press("Try again");
    expect(words()).toContain("You haven't added a weight yet.");
  });

  it("are drawn as lines, which a screen reader hears about, and shown as a table", async () => {
    const other = { ...pressure, systolic: 130 };
    api.listMeasurements.mockResolvedValue([
      measured({ reading: pressure }),
      measured({ id: "two", reading: other, measuredOn: "2026-05-01" }),
    ]);
    await show(<MeasurementsScreen />);
    const drawing = root()
      .findAll(({ props }) => typeof props.onLayout === "function")
      .at(-1);
    await act(async () => drawing?.props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    const lines = drawing?.findAll(({ type, props }) => String(type) === "Path" && props.fill);
    expect(lines).toHaveLength(2);
    // They differ in more than the color. From the left to the right.
    expect(lines?.map(({ props }) => Boolean(props.strokeDasharray))).toEqual([false, true]);
    expect(lines?.[0]?.props.d).toMatch(/^M6\.0 [\d.]+L294\.0 [\d.]+$/);
    expect(drawing?.findAll(({ type }) => String(type) === "Circle")).toHaveLength(4);
    const image = root().find(
      ({ type, props }) => String(type) === "View" && props.accessibilityRole === "image",
    );
    expect(image.props.accessibilityLabel).toMatch(/from 1 May 2026 to 14 May 2026. It has 2/);
    await press("Show it as a table");
    const row = "14 May 2026, Upper number (mmHg): 121, Lower number (mmHg): 79";
    expect(root().findAllByProps({ accessibilityLabel: row }).length).toBeGreaterThan(0);
    await press("Show it as a chart");
    expect(words()).toContain("Show it as a table");
  });
});

describe("the numbers beside the chart", () => {
  const styleOf = (node: ReactTestInstance | undefined) =>
    StyleSheet.flatten(node?.props.style) as { height: number; lineHeight: number };

  it.each([0.85, 1, 2, 3.1])("stand beside their lines with text of size %s", async (fontScale) => {
    const size = { width: 390, height: 844, scale: 3, fontScale };
    vi.spyOn(native, "useWindowDimensions").mockReturnValue(size);
    // From 60 to 80 in steps of 5: five numbers.
    api.listMeasurements.mockResolvedValue([
      measured({ reading: kg(80) }),
      measured({ id: "two", reading: kg(60), measuredOn: "2026-05-01" }),
    ]);
    await show(<MeasurementsScreen />);
    const drawing = root()
      .findAll(({ props }) => typeof props.onLayout === "function")
      .at(-1);
    await act(async () => drawing?.props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    const lines = (
      drawing?.findAll(({ type, props }) => String(type) === "Path" && !props.fill) ?? []
    ).map(({ props }) => Number(/^M0 ([\d.]+)H/.exec(String(props.d))?.[1]));
    const column = drawing?.parent?.children[0] as ReactTestInstance;
    const boxes = column.findAll(
      ({ type, props }) => String(type) === "View" && props.style !== column.props.style,
    );
    expect(boxes).toHaveLength(5);
    expect(lines).toHaveLength(5);
    const { height } = styleOf(column);
    expect(height).toBe(styleOf(drawing).height);
    const box = styleOf(boxes[0]).height;
    // The phone makes the text this high.
    const { lineHeight } = styleOf(boxes[0]?.find(({ type }) => String(type) === "Text"));
    expect(box).toBeGreaterThanOrEqual(lineHeight * fontScale);
    expect(5 * box).toBeLessThanOrEqual(height);
    // They are spread evenly from the top to the bottom.
    lines.forEach((line, i) => expect(line).toBeCloseTo(box / 2 + (i * (height - box)) / 4, 0));
  });
});

describe("adding one", () => {
  const Add = ({ fromList }: { fromList?: boolean }) => (
    <AddMeasurementScreen route={{ params: fromList ? { fromList } : {} }} />
  );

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
    expect(words()).toContain("Your measurement is saved.");
    await press("Add a measurement");
    expect(field("Weight").props.value).toBe("");
  });

  it("goes back to the list if they came from there", async () => {
    await show(<Add fromList />);
    await press("What did you measure?: Resting heart rate");
    await type("Beats a minute", "61");
    await press("Save");
    expect(api.addMeasurement.mock.lastCall?.[0].reading).toEqual({
      ...{ kind: "heart_rate", perMinute: 61 },
    });
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("keeps what they typed if it can't be saved, and says why if there are too many", async () => {
    await show(<Add />);
    await type("Weight", "70");
    api.addMeasurement.mockRejectedValueOnce(new Error("offline"));
    await press("Save");
    expect(field("Weight").props.value).toBe("70");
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
  });

  it("says what it replaces if the same was changed somewhere else", async () => {
    await show(<ChangeMeasurementScreen {...one} />);
    await type("Weight", "69.5");
    const now = measured({ reading: kg(80), notes: "From the website", updatedAt: later });
    const refused = await refusal(409, { error: "changed_since", current: now });
    api.updateMeasurement.mockRejectedValueOnce(refused);
    await press("Save");
    expect(words()).toContain("If you save, you replace this:\n80 kg");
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
    const said = vi.spyOn(Alert, "alert");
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
