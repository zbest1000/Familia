// The parts that every screen is built from, and what loads and keeps its data.

import { addDays, NO_DATE, todayHere, type DateParts } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { useState } from "react";
import { AccessibilityInfo, Animated, Platform, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reachable } from "../src/lib/address";
import {
  BehindClock,
  Button,
  DateField,
  Empty,
  Fade,
  clockOver,
  skyPartAt,
  ManyChoices,
  OneChoice,
  SaveButton,
  Screen,
  TextField,
  Sky,
  timeAt,
  useForm,
  useLoad,
  WhenLoaded,
  wholeDay,
  whyWrongDate,
  Foot,
} from "../src/ui";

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
  turnOn,
  type,
  words,
  keyboard,
} from "./helpers";

afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

const announced = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
const wait = (time: number) => act(async () => new Promise((resolve) => setTimeout(resolve, time)));

/** What a call to the API fails with when it answers like this. */
const answer =
  (status: number, body: object = {}) =>
  () =>
    new FamiliaClient({
      baseUrl: "http://api.example.com",
      retry: 0,
      fetch: async () => Response.json(body, { status }),
    }).listConditions();

describe("what is loaded", () => {
  function List({ load }: { load: () => Promise<string[]> }) {
    const list = useLoad(load, "We couldn't load the list.");
    return (
      <Screen>
        <WhenLoaded of={list}>
          {(names) => (names.length ? <Empty text={names.join()} /> : <Empty text="None yet." />)}
        </WhenLoaded>
      </Screen>
    );
  }

  it("shows nothing at first, and then still shapes with a name, until there is an answer", async () => {
    const waiting = () =>
      root().findAll(({ props }) => props.accessibilityRole === "progressbar" && props.accessible);
    let come = (_: string[]) => {};
    await show(<List load={() => new Promise((resolve) => (come = resolve))} />);
    expect(waiting()).toEqual([]);
    await wait(320);
    expect(waiting()[0]?.props.accessibilityLabel).toBe("Loading");
    expect(announced.mock.calls).toEqual([["Loading"]]);
    expect(words()).not.toContain("None yet.");
    await act(async () => come([]));
    expect(waiting()).toEqual([]);
    expect(words()).toContain("None yet.");
  });

  it("stays when it can't be loaded again, and says that it may be old", async () => {
    function Pulled({ load }: { load: () => Promise<string[]> }) {
      const list = useLoad(load, "We couldn't load the list.");
      return (
        <Screen>
          <Button label="Load" onPress={() => void list.refresh()} />
          <WhenLoaded of={list}>{(names) => <Empty text={names.join()} />}</WhenLoaded>
        </Screen>
      );
    }
    const load = vi.fn().mockResolvedValue(["one"]);
    await show(<Pulled load={load} />);
    load.mockRejectedValue(new Error("offline"));
    await press("Load");
    expect(words()).toContain("one");
    expect(words()).toContain("This may be out of date.");
    load.mockResolvedValue(["two"]);
    await press("Load");
    expect(words()).toContain("two");
    expect(words()).not.toContain("out of date");
  });

  it("never looks empty when it failed, and can try again", async () => {
    const load = vi.fn().mockRejectedValue(new Error("offline"));
    await show(<List load={load} />);
    expect(words()).toContain("We couldn't load the list.");
    expect(words()).not.toContain("None yet.");
    load.mockResolvedValue([]);
    await press("Try again");
    expect(words()).toContain("None yet.");
    expect(words()).not.toContain("couldn't");
  });

  it("is asked for again when they come back, and an old answer replaces nothing", async () => {
    const load = vi.fn().mockResolvedValue(["one"]);
    await show(<List load={load} />);
    let late = (_: string[]) => {};
    load.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    await comeBack();
    load.mockResolvedValue(["two"]);
    await comeBack();
    await act(async () => late(["old"]));
    expect(words()).toContain("two");
    load.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).toContain("two");
  });

  it.each([500, 503, 429, 408])("stays if nobody knows, as with a %i", async (status) => {
    const load = vi.fn().mockResolvedValue(["one"]);
    await show(<List load={load} />);
    load.mockImplementation(answer(status));
    await comeBack();
    expect(words()).toContain("one");
  });

  it.each([401, 403, 404, 409, 410])("goes if the API refuses it with a %i", async (status) => {
    const load = vi.fn().mockResolvedValue(["one"]);
    await show(<List load={load} />);
    load.mockImplementation(answer(status));
    await comeBack();
    expect(words()).not.toContain("one");
    expect(words()).toContain("We couldn't load the list.");
    // It doesn't come back when the connection is lost after that.
    load.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).not.toContain("one");
    expect(words()).toContain("We couldn't load the list.");
    load.mockResolvedValue(["one"]);
    await press("Try again");
    expect(words()).toContain("one");
  });

  it("doesn't spin for ever if they came back before a first answer that never came", async () => {
    let fail = (_: Error) => {};
    const load = vi.fn().mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    load.mockRejectedValue(new Error("offline"));
    await show(<List load={load} />);
    await comeBack();
    await act(async () => fail(new Error("offline")));
    expect(words()).toContain("We couldn't load the list.");
  });
});

describe("a form", () => {
  const save = vi.fn();
  const update = vi.fn();
  const onSaved = vi.fn();
  const start = { name: "", note: "" };

  function Form() {
    const form = useForm({
      name: "test",
      start,
      check: ({ name }) => (name ? null : { field: "name", message: "Write a name." }),
      save,
      update,
      onSaved,
    });
    return (
      <Screen>
        <TextField
          label="Name"
          value={form.values.name}
          onChange={(name) => form.set({ name })}
          problem={form.problemOf("name")}
          disabled={form.busy}
        />
        <SaveButton form={form} label="Save" />
        <Button look="second" label="Throw away" onPress={form.discard} />
      </Screen>
    );
  }
  /** The form can be left, and what is around it stays. */
  function Pages() {
    const [isOpen, setOpen] = useState(true);
    return (
      <>
        <Button label="Leave or come back" onPress={() => setOpen(!isOpen)} />
        {isOpen ? <Form /> : null}
      </>
    );
  }

  it("says what is missing at its field, also to a screen reader, and sends nothing", async () => {
    await show(<Form />);
    await press("Save");
    expect(words()).toContain("Write a name.");
    expect(field("Name").props.accessibilityHint).toBe("Write a name.");
    expect(announced).toHaveBeenCalledExactlyOnceWith("Write a name.");
    expect(save).not.toHaveBeenCalled();
    await type("Name", "A");
    expect(words()).not.toContain("Write a name.");
  });

  it("keeps what was typed while they look at other screens, until it is saved", async () => {
    save.mockResolvedValue(undefined);
    await show(<Pages />);
    await type("Name", "Ada's");
    await press("Leave or come back");
    await press("Leave or come back");
    expect(field("Name").props.value).toBe("Ada's");
    await press("Save");
    expect(save.mock.calls[0]?.[0]).toEqual({ name: "Ada's", note: "" });
    expect(onSaved).toHaveBeenCalledOnce();
    expect(field("Name").props.value).toBe("");
  });

  it("is empty for whoever signs in next", async () => {
    await show(<Form />);
    await type("Name", "Ada's");
    await show(<Form />, { id: "ben" });
    expect(field("Name").props.value).toBe("");
  });

  it("keeps everything if it can't be saved, and tries again under the same ID", async () => {
    save.mockImplementationOnce(answer(400));
    await show(<Form />);
    await type("Name", "A");
    await press("Save");
    expect(words()).toContain("We couldn't save this. What you typed is still here. Try again.");
    expect(onSaved).not.toHaveBeenCalled();
    await type("Name", "AB");
    save.mockResolvedValue(undefined);
    await press("Save");
    const [first, second] = save.mock.calls.map(([, tried]) => tried);
    expect(first.draftTry).toBe(1);
    expect(second).toEqual({ draftId: first.draftId, draftTry: 2 });
    // The next one is something else.
    await type("Name", "C");
    await press("Save");
    expect(save.mock.calls[2]?.[1].draftId).not.toBe(first.draftId);
  });

  it("can't be sent twice, also if they leave and come back meanwhile", async () => {
    let done = () => {};
    save.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    await show(<Pages />);
    await type("Name", "A");
    await press("Save");
    await press("Leave or come back");
    await press("Leave or come back");
    expect(button("Save").props.disabled).toBe(true);
    expect(field("Name").props.editable).toBe(false);
    await press("Leave or come back");
    await act(async () => done());
    // Its screen is gone, so nothing may move the person elsewhere.
    expect(onSaved).not.toHaveBeenCalled();
    await press("Leave or come back");
    expect(field("Name").props.value).toBe("");
    expect(save).toHaveBeenCalledOnce();
  });

  it("doesn't say that it isn't saved when the answer was lost", async () => {
    await show(<Form />);
    await type("Name", "A");
    for (const lost of [() => Promise.reject(new Error("offline")), answer(502)]) {
      save.mockImplementationOnce(lost);
      await press("Save");
      expect(words()).toContain("We don't know if this was saved.");
      expect(words()).not.toContain("We couldn't save this.");
    }
    save.mockImplementationOnce(answer(429));
    await press("Save");
    expect(words()).toContain("Try again in 60 seconds.");
  });

  it("is something else after they emptied it", async () => {
    save.mockRejectedValueOnce(new Error("offline"));
    await show(<Form />);
    await type("Name", "A");
    await press("Save");
    await type("Name", "");
    await type("Name", "B");
    save.mockResolvedValue(undefined);
    await press("Save");
    const [first, second] = save.mock.calls.map(([, tried]) => tried);
    expect(second.draftId).not.toBe(first.draftId);
    expect(second.draftTry).toBe(1);
  });

  describe("that was saved before, although the answer was lost", () => {
    const QUESTION = "The first one is saved already";
    /** The first try is saved without an answer, and then they type something else. */
    async function toQuestion() {
      save.mockRejectedValueOnce(new Error("offline"));
      await show(<Form />);
      await type("Name", "A");
      await press("Save");
      await type("Name", "B");
      save.mockImplementationOnce(answer(409, { error: "already_saved", id: "first" }));
      await press("Save");
      expect(words()).toContain(QUESTION);
      expect(words()).not.toContain("We couldn't save this.");
      expect(() => button("Save")).toThrow();
      expect(field("Name").props.value).toBe("B");
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    }

    it("can change the saved one", async () => {
      await toQuestion();
      update.mockImplementationOnce(answer(500));
      await press("Change that one");
      // The question stays, and so does what they typed.
      expect(words()).toContain("We don't know if this was saved.");
      expect(words()).toContain(QUESTION);
      update.mockResolvedValueOnce(undefined);
      await press("Change that one");
      expect(update.mock.calls).toEqual([
        ["first", { name: "B", note: "" }],
        ["first", { name: "B", note: "" }],
      ]);
      expect(save).toHaveBeenCalledTimes(2);
      expect(onSaved).toHaveBeenCalledOnce();
      expect(field("Name").props.value).toBe("");
    });

    it("can be saved as another one, under a new ID", async () => {
      await toQuestion();
      save.mockResolvedValueOnce(undefined);
      await press("Add as another");
      const [values, tried] = save.mock.lastCall ?? [];
      expect(values).toEqual({ name: "B", note: "" });
      expect(tried.draftTry).toBe(1);
      expect(tried.draftId).not.toBe(save.mock.calls[0]?.[1].draftId);
      expect(update).not.toHaveBeenCalled();
      expect(onSaved).toHaveBeenCalledOnce();
    });

    it("can be added if the saved one was removed meanwhile", async () => {
      await toQuestion();
      update.mockImplementationOnce(answer(404));
      await press("Change that one");
      expect(words()).toContain("The first one was removed.");
      save.mockResolvedValueOnce(undefined);
      await press("Save");
      expect(save.mock.lastCall?.[1].draftId).not.toBe(save.mock.calls[0]?.[1].draftId);
    });

    it("asks no more once they type again, until it is saved", async () => {
      await toQuestion();
      await type("Name", "C");
      expect(words()).not.toContain(QUESTION);
      expect(button("Save")).toBeTruthy();
    });

    it("isn't refused for ever if the API doesn't say which one it is", async () => {
      await show(<Form />);
      await type("Name", "A");
      save.mockImplementationOnce(answer(409, { error: "already_saved" }));
      await press("Save");
      save.mockResolvedValueOnce(undefined);
      await press("Save");
      expect(save.mock.calls[1]?.[1].draftId).not.toBe(save.mock.calls[0]?.[1].draftId);
    });
  });

  it("can be thrown away", async () => {
    await show(<Form />);
    await type("Name", "A");
    await press("Throw away");
    expect(field("Name").props.value).toBe("");
  });
});

describe("chips", () => {
  const choices = [
    { value: "a", label: "First" },
    { value: "b", label: "Second" },
  ];
  const checked = (label: string) => button(label).props.accessibilityState.checked;

  it("one of several: nothing is chosen for them, and an answer can be taken back", async () => {
    function One({ needed = false }) {
      const [value, setValue] = useState<string>();
      return <OneChoice label="Which?" {...{ choices, value, needed }} onChange={setValue} />;
    }
    await show(<One />);
    expect([checked("Which?: First"), checked("Which?: Second")]).toEqual([false, false]);
    await press("Which?: First");
    await press("Which?: Second");
    expect([checked("Which?: First"), checked("Which?: Second")]).toEqual([false, true]);
    await press("Which?: Second");
    expect(checked("Which?: Second")).toBe(false);
    await show(<One needed />);
    await press("Which?: First");
    await press("Which?: First");
    expect(checked("Which?: First")).toBe(true);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("any number of them", async () => {
    function Many() {
      const [values, setValues] = useState<string[]>([]);
      return <ManyChoices label="Which?" {...{ choices, values }} onChange={setValues} />;
    }
    await show(<Many />);
    await press("Which?: First");
    await press("Which?: Second");
    expect([checked("Which?: First"), checked("Which?: Second")]).toEqual([true, true]);
    await press("Which?: First");
    expect([checked("Which?: First"), checked("Which?: Second")]).toEqual([false, true]);
  });
});

describe("a date", () => {
  function When() {
    const [value, setValue] = useState<DateParts>(NO_DATE);
    return (
      <DateField
        label="When"
        value={value}
        onChange={setValue}
        canBeUnknown
        problem={whyWrongDate(value)}
      />
    );
  }

  it("is typed, and says in words what it is so far", async () => {
    await show(<When />);
    expect(words()).toContain("The year alone is fine.");
    await type("When: Year", "2019");
    await type("When: Month", "3.");
    expect(words()).toContain("\nMarch 2019");
    await type("When: Day", "4");
    expect(words()).toContain("\nMonday, 4 March 2019");
    await type("When: Month", "13");
    expect(words()).toContain("Write the month as a number from 1 to 12.");
    expect(words()).not.toContain("2019");
  });

  it("can be something that they don't know", async () => {
    await show(<When />);
    await type("When: Year", "2019");
    await press("When: I don't know");
    expect(field("When: Year").props.value).toBe("");
    expect(button("When: I don't know").props.accessibilityState.checked).toBe(true);
    await type("When: Year", "2020");
    expect(button("When: I don't know").props.accessibilityState.checked).toBe(false);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  const order = () =>
    root()
      .findAll(({ type }) => String(type) === "TextInput")
      .map(({ props }) => props.accessibilityLabel);

  it("is asked for in the order of their country, and goes on by itself while it is new", async () => {
    await show(<When />);
    expect(order()).toEqual(["When: Day", "When: Month", "When: Year"]);
    await type("When: Day", "0");
    expect(moved.focused).toEqual([]);
    await type("When: Day", "04");
    await type("When: Month", "03");
    expect(moved.focused).toEqual(["When: Month", "When: Year"]);
    await type("When: Year", "2019");
    // Someone who corrects a date stays where they are.
    await type("When: Day", "0");
    await type("When: Day", "05");
    expect(moved.focused).toHaveLength(2);
    await show(<When />, { country: "US" });
    expect(order()).toEqual(["When: Month", "When: Day", "When: Year"]);
  });

  it("stays in its field for someone who listens", async () => {
    await show(<When />);
    await turnOn("screenReaderChanged");
    await type("When: Day", "04");
    expect(field("When: Day").props.value).toBe("04");
    expect(moved.focused).toEqual([]);
  });

  it("offers today and yesterday where that is likely", async () => {
    const onChange = vi.fn();
    await show(<DateField label="When" value={NO_DATE} onChange={onChange} needsDay quick />);
    await press("When: Today");
    const today = onChange.mock.lastCall?.[0];
    await press("When: Yesterday");
    const [a, b] = [today, onChange.mock.lastCall?.[0]].map(wholeDay);
    expect(a).toBe(todayHere());
    expect(b).toBe(addDays(todayHere(), -1));
  });

  it("is a whole day only if all of it is there", () => {
    const day = { ...NO_DATE, year: "2027", month: "3", day: "4" };
    expect(wholeDay(day)).toBe("2027-03-04");
    expect(wholeDay({ ...day, day: "" })).toBeNull();
    expect(wholeDay({ ...day, month: "2", day: "30" })).toBeNull();
    expect(whyWrongDate(NO_DATE)).toBeNull();
    expect(whyWrongDate(NO_DATE, { needsDay: true })).toMatch(/^This isn't filled in/);
  });
});

it("a button that works can't be pressed again, and keeps its name", async () => {
  await show(<Button label="Save" busy onPress={() => {}} />);
  expect(button("Save").props).toMatchObject({
    disabled: true,
    accessibilityRole: "button",
    accessibilityState: { busy: true, disabled: true },
  });
});

it("on a tablet the button is as wide as the fields, in the column in the middle", async () => {
  await show(
    <Screen is="alone" foot={<Foot>{null}</Foot>}>
      <Button label="Send code" onPress={() => {}} />
    </Screen>,
  );
  await setPhone({ width: 820, height: 1180 });
  const { style } = button("Send code").props;
  const flat = (one: unknown) => StyleSheet.flatten(one as never) as Record<string, unknown>;
  expect(flat(style({ pressed: false }))).toMatchObject({
    alignSelf: "stretch",
    maxWidth: "100%",
  });
  const columns = root()
    .findAll(({ type }) => String(type) === "View")
    .map(({ props }) => flat(props.style))
    .filter(({ maxWidth }) => typeof maxWidth === "number");
  // The page has 16 at both sides inside of it, and the foot outside.
  expect(columns.map(({ maxWidth }) => maxWidth)).toEqual([640, 608]);
  for (const column of columns)
    expect(column).toMatchObject({ width: "100%", alignSelf: "center" });
});

it("makes room for the keyboard on both kinds of phone", async () => {
  await show(<Screen>{null}</Screen>);
  expect(root().findByType("KeyboardAvoidingView" as never).props.behavior).toBe("padding");
  const { keyboardShouldPersistTaps } = root().findByType("ScrollView" as never).props;
  expect(keyboardShouldPersistTaps).toBe("handled");
});

describe("on Android, where the keyboard only says where it will be", () => {
  const timing = vi.spyOn(Animated, "timing");
  /** The part that ends above the keyboard, on a phone 844 dp high, 47 dp below its top. */
  const room = () =>
    root().find(
      ({ type, props }) =>
        String(type) === "Animated.View" &&
        "paddingBottom" in (StyleSheet.flatten(props.style) as object),
    );
  const taken = () =>
    (StyleSheet.flatten(room().props.style) as unknown as { paddingBottom: { now: number } })
      .paddingBottom.now;
  const isLaidOut = (height: number) =>
    act(async () => room().props.onLayout({ nativeEvent: { layout: { x: 0, y: 47, height } } }));
  beforeEach(() => {
    Platform.OS = "android";
    timing.mockClear();
  });
  afterEach(() => {
    Platform.OS = "ios";
  });

  it("the foot goes up together with it, and down again", async () => {
    await show(<Screen foot={<Foot>{null}</Foot>}>{null}</Screen>);
    await isLaidOut(797);
    expect(taken()).toBe(0);
    await keyboard("there");
    expect(taken()).toBe(300);
    expect(timing.mock.lastCall?.[1]).toMatchObject({ duration: 200, useNativeDriver: false });
    await keyboard("gone");
    expect(taken()).toBe(0);
    expect(timing.mock.lastCall?.[1]).toMatchObject({ duration: 200 });
  });

  it("adds nothing where the phone has made room already", async () => {
    await show(<Screen>{null}</Screen>);
    await isLaidOut(797);
    await keyboard("there");
    await isLaidOut(497);
    expect(taken()).toBe(0);
  });

  it("is there at once for someone who wants nothing to move", async () => {
    await show(<Screen>{null}</Screen>);
    await isLaidOut(797);
    await turnOn("reduceMotionChanged");
    await keyboard("there");
    expect(taken()).toBe(300);
    expect(timing.mock.lastCall?.[1]).toMatchObject({ duration: 0 });
  });
});

it("keeps clear of the bars of the phone, where nothing else does", async () => {
  const room = async (is: "opened" | "tab" | "alone") => {
    await show(<Screen is={is}>{null}</Screen>);
    const { style, contentContainerStyle } = root().findByType("ScrollView" as never).props;
    // On what scrolls itself, the text would move behind the clock.
    expect(style).toBeUndefined();
    let frame = root().findByType("KeyboardAvoidingView" as never).parent;
    while (frame && String(frame.type) !== "View") frame = frame.parent;
    return [frame?.props.style[1].paddingTop, contentContainerStyle[1].paddingBottom - 32];
  };
  // 47 at the top and 34 at the bottom. The bar with the title and the five places have theirs.
  expect(await room("opened")).toEqual([0, 34]);
  expect(await room("tab")).toEqual([47, 0]);
  expect(await room("alone")).toEqual([47, 34]);
});

it("the sky follows the clock, as on the website", () => {
  expect([4, 5, 9, 10, 16, 17, 20, 21].map(timeAt)).toEqual([
    "night",
    "morning",
    "morning",
    "day",
    "day",
    "evening",
    "evening",
    "night",
  ]);
  const signs = (["morning", "day", "evening", "night"] as const).map(
    (time) => clockOver(time, "picture").signs,
  );
  expect(signs).toEqual(["dark", "dark", "light", "light"]);
});

describe("the clock over the sky, as the page moves", () => {
  // Where the hills begin at its left end, above the end of the picture. From their curves in `Sky`:
  // the dark one at 74 to 96 of 120, and the one behind it, on which white can be read, at 88.
  const [NEAR, MIDDLE] = [30, 32];

  it.each([
    [24, 200],
    [24, 120],
    [36, 160],
    [47, 200],
    [59, 120],
  ])("is never white on the pale hill: %s dp of clock, %s dp of sky", (clock, picture) => {
    const part = picture / 200;
    const parts = new Set<string>();
    const fades = 19;
    for (let scrolled = 0; scrolled < picture + 210; scrolled++) {
      const is = skyPartAt(scrolled, picture + clock + 200, clock, picture, fades);
      parts.add(is);
      const { signs, ground } = clockOver("day", is);
      // A dark fade never reaches below the lower end of the sky, on to the white page.
      const reaches = scrolled + clock + (ground?.fades ? fades : 0);
      if (ground && ground.color !== "#FFFFFF") {
        expect(reaches).toBeLessThanOrEqual(picture + clock + 200);
      }
      // The signs stand in the middle half of the bar.
      const [top, bottom] = [scrolled + clock / 4, scrolled + (clock * 3) / 4];
      const ends = clock + picture;
      if (signs === "light" && !ground) expect(top).toBeGreaterThanOrEqual(ends - MIDDLE * part);
      // Nor dark while all of them are on the dark one, but for the last bit of it.
      if (signs === "dark" && !ground) expect(top).toBeLessThan(ends - NEAR * part);
      if (ground) expect(bottom).toBeGreaterThan(ends - NEAR * part);
    }
    expect([...parts].slice(-3)).toEqual(["words", "edge", "gone"]);
  });
});

/** Where something is that is moved between two ends, as the phone would do it. */
type Moving = { of: number; inputRange: [number, number]; outputRange: [number, number] };
const placeOf = ({ of, inputRange: [from, to], outputRange: [start, end] }: Moving) =>
  start + (Math.min(1, Math.max(0, (of - from) / (to - from))) || 0) * (end - start);

it("the ground behind the clock ends with the round lower end of the sky", async () => {
  const [clock, fades, corner] = [47, 12, 24];
  for (const ends of [500, 90, 83, 70, 59, 50, 47]) {
    await show(<BehindClock color="#17474f" fades ends={new Animated.Value(ends)} />);
    const [foot, inside] = root()
      .findAll(({ type }) => String(type) === "Animated.View")
      .map(({ props }) => StyleSheet.flatten(props.style) as Record<string, never>);
    const by = (style: Record<string, never> | undefined) =>
      placeOf((style?.transform as unknown as { translateY: Moving }[])[0]!.translateY);
    expect(foot).toMatchObject({ overflow: "hidden", borderBottomLeftRadius: corner });
    expect(foot).toMatchObject({ borderBottomRightRadius: corner });
    // Its lower end is that of the sky, or is not seen at all.
    const lowerEnd = Number(foot?.height) + by(foot);
    expect(lowerEnd).toBeCloseTo(Math.min(ends, clock + fades + corner));
    // The ground in it stays where it is.
    expect(by(foot) + by(inside)).toBeCloseTo(0);
  }
});

it("every page without a header fades out below the clock once it has moved", async () => {
  const scrollTo = (y: number) =>
    act(async () =>
      root()
        .findByType("ScrollView" as never)
        .props.onScroll({ nativeEvent: { contentOffset: { y } } }),
    );
  const atTop = () =>
    root()
      .findAllByType(Fade)
      .map(({ props }) => props)
      .filter(({ edge }) => edge === "top");
  for (const [fontScale, fades] of [
    [1, 12],
    [2, 19.2],
  ] as const) {
    for (const is of ["tab", "alone"] as const) {
      await show(<Screen is={is}>{null}</Screen>);
      await setPhone({ fontScale });
      expect(atTop()).toEqual([]);
      await scrollTo(30);
      expect(atTop()).toEqual([{ edge: "top", solid: 47, fades: expect.closeTo(fades) }]);
    }
    // One with a header has its line there.
    await show(<Screen>{null}</Screen>);
    await scrollTo(30);
    expect(atTop()).toEqual([]);
  }
});

it("has neither the sun nor the moon behind the button in its corner", async () => {
  // The button is 48 wide, 16 from the side and 8 from the top, on a phone 360 wide.
  const [left, bottom] = [360 - 16 - 48, 8 + 48];
  for (const time of ["morning", "day", "evening", "night"] as const) {
    // The usual one, and the lowest.
    for (const height of [200, 120]) {
      await show(
        <Sky time={time} height={height}>
          {null}
        </Sky>,
      );
      const discs = root().findAll(({ props }) => typeof props.cx === "string" && props.r > 2);
      // The disc. The glow around it is bigger, and soft.
      const { cx, cy, r } = discs.map(({ props }) => props).sort((a, b) => a.r - b.r)[0]!;
      const isBeside = (parseFloat(cx) / 100) * 360 + r < left;
      // 47 is the bar of the phone.
      expect(isBeside || cy - 47 - r > bottom).toBe(true);
    }
  }
});

describe("the address of the computer in development", () => {
  afterEach(() => {
    Platform.OS = "ios";
  });

  it("is another one in an Android emulator", () => {
    expect(reachable("http://localhost:3000")).toBe("http://localhost:3000");
    Platform.OS = "android";
    expect(reachable("http://localhost:3000")).toBe("http://10.0.2.2:3000");
    expect(reachable("http://127.0.0.1:3001")).toBe("http://10.0.2.2:3001");
    for (const other of [
      "https://api.example.com",
      "http://192.168.1.5:3000",
      "http://localhost.example.com",
    ]) {
      expect(reachable(other)).toBe(other);
    }
  });
});
