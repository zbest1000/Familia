// What must not be cut, crooked or hidden: words at the edge of the phone, a name above what belongs to
// it, a field above the keyboard, and the lines of a list.

import { NO_DATE } from "@familia/domain";
import { useRef } from "react";
import { Keyboard, Platform, StyleSheet, View, type TextInput } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { keepNumber } from "../src/lib/one-line";
import { TimeField } from "../src/records/TimeField";
import { CountryField } from "../src/screens/me/parts";
import {
  AskSheet,
  Button,
  CallPhone,
  DateField,
  Fact,
  Facts,
  focusInput,
  Fold,
  IntoView,
  KeepsPlace,
  KindIcon,
  ManyChoices,
  MaybeOld,
  OneChoice,
  Row,
  Rows,
  Said,
  SaveButton,
  SaveFoot,
  Screen,
  SettledLine,
  Text,
  TextField,
  useForm,
  Whole,
} from "../src/ui";
import { colors } from "../src/ui/looks";
import { grownBy } from "../src/ui/phone";

import {
  button,
  close,
  field,
  keyboard,
  moved,
  press,
  root,
  setPhone,
  show,
  words,
  around,
} from "./helpers";
import { sayTyping } from "./react-native";

import type { ReactTestInstance } from "react-test-renderer";

const nothing = () => {};
const ofType = (name: string) => root().findAll((node) => String(node.type) === name);
const styleOf = ({ props }: ReactTestInstance) =>
  StyleSheet.flatten(
    typeof props.style === "function" ? props.style({ pressed: false }) : props.style,
  ) as Record<string, unknown>;
const saying = (text: string) =>
  ofType("Text").find((node) => node.props.children === text) as ReactTestInstance;

afterEach(async () => {
  await close();
  vi.restoreAllMocks();
});

describe("words that need two lines", () => {
  it("what was just done stays inside the margins of the page", async () => {
    await show(<Said text="All numbers from your phone are deleted, and everything is off." />);
    const [box] = ofType("View").filter(({ props }) => props.accessible);
    expect(box && styleOf(box)).toMatchObject({ alignSelf: "flex-start", maxWidth: "100%" });
  });

  it("a phone number is never broken, unless it has no room in one line", async () => {
    const LABEL = "Call +1 555 010 0142";
    await show(<Button look="call" label={LABEL} onPress={nothing} />);
    expect(saying("Call +1\u00a0555\u00a0010\u00a00142")).toBeTruthy();
    await setPhone({ fontScale: 2 });
    expect(saying("Call +1 555 010\u00a00142")).toBeTruthy();
  });

  it("the number to call stands above its button with very large text", async () => {
    const call = vi.fn();
    const NUMBER = "+1\u00a0555\u00a0010\u00a00142";
    await show(<CallPhone phone="+1 555 010 0142" onPress={call} />);
    expect(words()).toBe(`Call ${NUMBER}\n`.replaceAll("\u00a0", " "));
    expect(saying(`Call ${NUMBER}`)).toBeTruthy();
    await setPhone({ width: 360, fontScale: 2 });
    expect(saying(NUMBER)).toBeTruthy();
    expect(saying("Call")).toBeTruthy();
    // Who only hears the button hears the number too.
    await press("Call +1 555 010 0142");
    expect(call).toHaveBeenCalledOnce();
  });

  it.each([
    ["(555) 010-0142 at home", "(555)\u00a0010-0142 at home"],
    ["112", "112"],
    ["Open 2 of 10", "Open 2 of 10"],
    ["In 2026 and 2027", "In 2026 and 2027"],
    ["+44 20 7946 0958, then 911", "+44\u00a020\u00a07946\u00a00958, then 911"],
    ["", ""],
  ])("only a phone number is kept together: %s", (text, kept) => {
    expect(keepNumber(text)).toBe(kept);
  });
});

describe("letters that Android makes larger", () => {
  afterEach(() => Object.assign(Platform, { OS: "ios", Version: 26 }));

  it("grow less the larger they are, from Android 14 on", () => {
    // The numbers of Android itself.
    Object.assign(Platform, { OS: "android", Version: 34 });
    expect([14, 16, 24, 30].map((sp) => grownBy(2, sp))).toEqual([26, 28, 36, 38]);
    expect(grownBy(1.3, 24)).toBeCloseTo(26.4);
    // Between two sizes of text that it has numbers for.
    expect(grownBy(1.9, 24)).toBeCloseTo((32.8 + 36) / 2);
    expect(grownBy(1, 24)).toBe(24);
    expect(grownBy(0.85, 24)).toBeCloseTo(20.4);
    Object.assign(Platform, { Version: 33 });
    expect(grownBy(2, 24)).toBe(48);
    Object.assign(Platform, { OS: "ios", Version: 26 });
    expect(grownBy(3, 24)).toBe(72);
  });

  it("the tick of what was done is as high as the first line beside it", async () => {
    const tick = () =>
      ofType("View").find(
        (one) =>
          one.findAllByType("Svg" as never).length > 0 &&
          !one.props.accessible &&
          styleOf(one).height,
      )?.props.style[1].height;
    await show(<Said text="Saved." />);
    await setPhone({ fontScale: 2 });
    expect(tick()).toBe(48);
    await close();
    Object.assign(Platform, { OS: "android", Version: 36 });
    await show(<Said text="Saved." />);
    await setPhone({ fontScale: 2 });
    // Any higher, and the box would be higher than its one line, with the words at its top.
    expect(tick()).toBe(36);
  });

  it("leave room for a whole date in one line of a small phone", async () => {
    for (const phone of [
      { OS: "ios", Version: 26 },
      { OS: "android", Version: 36 },
    ]) {
      Object.assign(Platform, phone);
      await show(<DateField label="When" value={NO_DATE} onChange={nothing} />);
      const boxAround = (one: ReactTestInstance | null): ReactTestInstance | null =>
        one === null || String(one.type) === "View" ? one : boxAround(one.parent);
      const boxes = () =>
        ofType("TextInput").map((one) => Number(styleOf(boxAround(one) as never).width));
      expect(boxes().sort()).toEqual([64, 64, 88]);
      await setPhone({ width: 360, fontScale: 2 });
      const all = boxes();
      // With 16 at both sides and 8 between them.
      expect(all.reduce((sum, one) => sum + one, 2 * 8)).toBeLessThanOrEqual(360 - 2 * 16);
      // Four digits, and the sides of the box.
      expect(Math.max(...all)).toBeGreaterThan(4 * 0.6 * grownBy(2, 16) + 2 * 12);
      await setPhone({});
      await close();
    }
  });
});

describe("a row", () => {
  const row = (some: object = {}) => (
    <Rows>
      <Row
        kind="measurements"
        title="Blood pressure"
        note="Today"
        value="118 over 76 mmHg"
        onPress={nothing}
        {...some}
      />
    </Rows>
  );
  const wordsBox = () => saying("Blood pressure").parent?.parent as ReactTestInstance;
  /** Whatever is around it that has a style of its own. */
  const around = (node: ReactTestInstance): Record<string, unknown> => {
    let up = node.parent;
    while (up && String(up.type) !== "View") up = up.parent;
    return up ? (styleOf(up) ?? {}) : {};
  };
  const measured = (height: number) =>
    act(async () => {
      const [middle] = ofType("View").filter(
        ({ props }) => props.onLayout && styleOf({ props } as ReactTestInstance).flex === 1,
      );
      middle?.props.onLayout({ nativeEvent: { layout: { height, x: 0 } } });
    });

  it("breaks no word of a name to make room for a value", async () => {
    await show(row());
    expect(around(saying("Blood pressure"))).toMatchObject({ minWidth: 124, flexBasis: "55%" });
    await setPhone({ fontScale: 1.15 });
    expect(around(saying("Blood pressure")).minWidth).toBeCloseTo(142.6);
    // Without a value there is nothing to make room for.
    await show(row({ value: undefined }));
    expect(around(saying("Blood pressure")).minWidth).toBeUndefined();
    expect(wordsBox()).toBeTruthy();
  });

  it("has its icon and its arrow at one height, beside few lines and beside many", async () => {
    const places = () =>
      [root().findByType(KindIcon), ofType("Svg").at(-1) as ReactTestInstance].map(
        (node) => around(node).alignSelf,
      );
    await show(row());
    expect(places()).toEqual([undefined, undefined]);
    await measured(120);
    expect(places()).toEqual(["flex-start", "flex-start"]);
    // A tag stands in the middle, and so does the arrow behind it.
    await show(row({ tag: { text: "Planned" }, value: undefined }));
    await measured(120);
    expect(places()).toEqual([undefined, undefined]);
    // With very large text always at the first line, so that all rows of a list are alike.
    await setPhone({ fontScale: 2 });
    for (const height of [96, 240]) {
      await measured(height);
      expect(places()).toEqual(["flex-start", "flex-start"]);
    }
  });
});

it("a button beside a tag stands in the middle of it, and not at the top of its line", async () => {
  await show(
    <SettledLine tag={{ text: "Done" }}>
      <Button look="quiet" label="Undo" onPress={nothing} />
    </SettledLine>,
  );
  const line = ofType("View").find((view) => styleOf(view)?.flexWrap === "wrap");
  expect(line && styleOf(line).alignItems).toBe("center");
  // The button is not in that line itself: by itself it asks for the top.
  const parent = button("Undo").parent?.parent;
  expect(parent).not.toBe(line);
});

it("what may be old says so on one line, with its button", async () => {
  await show(<MaybeOld onRetry={nothing} />);
  const line = ofType("View").find((view) => styleOf(view)?.flexWrap === "wrap");
  expect(line && styleOf(line)).toMatchObject({ flexDirection: "row", alignItems: "center" });
  expect(styleOf(button("Try again")).alignSelf).toBe("center");
});

it("a question that may be answered already doesn't say any more what will happen", async () => {
  const ask = (isStillThere: boolean) => (
    <AskSheet
      isOpen
      title="Remove it?"
      text="It's deleted for good."
      yes="Remove it"
      no="Keep it"
      problem={isStillThere ? "It isn't removed yet." : "We don't know if it was removed."}
      again={{ label: "Look again", onPress: nothing, isStillThere }}
      onYes={nothing}
      onNo={nothing}
    />
  );
  await show(ask(false));
  expect(words()).not.toContain("deleted for good");
  // Once they looked and it is there, the warning counts again.
  await show(ask(true));
  expect(words()).toContain("deleted for good");
  // All of its buttons are as wide as each other.
  expect(around(button("Not now")).alignSelf).toBe("stretch");
  expect(styleOf(button("Not now")).minHeight).toBe(52);
});

it("facts that are alike have one layout", async () => {
  const facts = (alike: boolean) => (
    <Facts alike={alike}>
      <Fact name="Cycle" value="28 days" />
      <Fact name="The length of a period" value="After two whole cycles" />
    </Facts>
  );
  const isBeside = () => styleOf(saying("28 days")).textAlign === "right";
  await show(facts(false));
  expect(isBeside()).toBe(true);
  await show(facts(true));
  expect(isBeside()).toBe(false);
});

it("keeps the place of a card while it loads again, and none for one that isn't there", async () => {
  let last = { current: 0 };
  function Card({ isLoading, has }: { isLoading: boolean; has: boolean }) {
    last = useRef(80);
    return (
      <KeepsPlace last={last} isLoading={isLoading}>
        {has ? <Text>Here</Text> : null}
      </KeepsPlace>
    );
  }
  await show(<Card isLoading has={false} />);
  expect(ofType("View").map((view) => styleOf(view)?.height)).toEqual([80]);
  await show(<Card isLoading={false} has />);
  await act(async () =>
    ofType("View")[0]?.props.onLayout({ nativeEvent: { layout: { height: 96 } } }),
  );
  expect(last.current).toBe(96);
  await show(<Card isLoading={false} has={false} />);
  expect(ofType("View")).toEqual([]);
  expect(last.current).toBe(0);
});

describe("a page that goes to something", () => {
  /** How much of the page is seen at once. */
  const seen = (height: number) =>
    act(async () =>
      ofType("ScrollView")[0]?.props.onLayout({ nativeEvent: { layout: { height } } }),
    );
  const isQuestion = (props: Record<string, unknown>) => "onFocus" in props;
  const typeIn = async () => {
    sayTyping(true);
    const question = ofType("View").find(({ props }) => isQuestion(props));
    await act(async () => question?.props.onFocus());
  };
  const Page = ({ comes = false }: { comes?: boolean }) => (
    <Screen head="own">
      <Whole>
        <Text>Hearing test</Text>
        {comes ? (
          <IntoView>
            <Said text="Saved." />
          </IntoView>
        ) : null}
        <TextField name="code" label="Code" value="" onChange={nothing} />
      </Whole>
    </Screen>
  );

  it("begins at the name of what it belongs to, if both have room", async () => {
    for (const [height, to] of [
      [600, 700 - 12],
      // Not if what they are to see would be out of sight then.
      [200, 900 - 12],
    ] as const) {
      await show(<Page />);
      moved.placeOf = ({ children }) => (Array.isArray(children) ? [700, 400] : [900, 48]);
      await seen(height);
      moved.scrolledTo = [];
      await show(<Page comes />);
      moved.placeOf = ({ children }) => (Array.isArray(children) ? [700, 400] : [900, 48]);
      await seen(height);
      expect(moved.scrolledTo.at(-1)).toBe(to);
    }
  });

  it("keeps all of a field in sight above the keyboard, with what is wrong and its button", async () => {
    await show(<Page />);
    moved.placeOf = (props) => (isQuestion(props) ? [500, 120] : [460, 240]);
    // Before they type nothing moves.
    await seen(720);
    expect(moved.scrolledTo).toEqual([]);
    await typeIn();
    expect(moved.scrolledTo).toEqual([]);
    // The keyboard comes: now the end of the button is 8 dp above it.
    await seen(320);
    expect(moved.scrolledTo).toEqual([460 + 240 + 8 - 320]);
    // If there is no room for the button too, then it is the field.
    moved.scrolledTo = [];
    moved.placeOf = (props) => (isQuestion(props) ? [500, 120] : [100, 900]);
    await seen(300);
    expect(moved.scrolledTo).toEqual([500 + 120 + 8 - 300]);
    // They move it themselves, and then it stays where they want it.
    moved.scrolledTo = [];
    await act(async () => ofType("ScrollView")[0]?.props.onScrollBeginDrag());
    await seen(280);
    expect(moved.scrolledTo).toEqual([]);
  });

  it("keeps the hour and the minute in sight too, with what is wrong with them", async () => {
    await show(
      <Screen head="own">
        <TimeField
          name="when"
          label="When"
          value={NO_DATE}
          onChange={nothing}
          problem="Check the time."
          wrongPart="minute"
          hasHalves={false}
          disabled={false}
        />
      </Screen>,
    );
    const [, time] = ofType("View").filter(({ props }) => isQuestion(props));
    // The date is a question of its own, above the line with the time. Both are higher than the room.
    moved.placeOf = (props) => (props.onFocus === time?.props.onFocus ? [700, 120] : [400, 420]);
    await seen(320);
    sayTyping(true);
    await act(async () => time?.props.onFocus());
    expect(moved.scrolledTo).toEqual([700 + 120 + 8 - 320]);
  });

  it("doesn't move for a field that they left", async () => {
    await show(<Page />);
    moved.placeOf = () => [900, 120];
    await seen(700);
    await typeIn();
    sayTyping(false);
    moved.scrolledTo = [];
    await seen(500);
    expect(moved.scrolledTo).toEqual([]);
  });

  it("shows the end of a question that is higher than the room there is", async () => {
    await show(
      <Screen head="own">
        <DateField label="When" value={NO_DATE} onChange={nothing} problem="Write a year." />
      </Screen>,
    );
    moved.placeOf = () => [100, 500];
    await seen(300);
    await typeIn();
    expect(moved.scrolledTo).toEqual([600 + 8 - 300]);
  });
});

describe("a field that is wrong after Save, with the keyboard", () => {
  const PROBLEM = "This date is too far away. Check the year.";
  const seen = (height: number) =>
    act(async () =>
      ofType("ScrollView")[0]?.props.onLayout({ nativeEvent: { layout: { height } } }),
    );
  function Form() {
    const form = useForm({
      name: "third:date",
      start: { when: NO_DATE },
      check: () => ({ field: "when" as const, message: PROBLEM }),
      save: async () => {},
    });
    return (
      <Screen head="own" foot={<SaveFoot form={form} label="Save" />}>
        <DateField
          name="when"
          label="When"
          value={form.values.when}
          onChange={(when) => form.set({ when })}
          problem={form.problemOf("when")}
        />
      </Screen>
    );
  }
  const saveWith = async (place: [number, number]) => {
    await show(<Form />);
    moved.placeOf = () => place;
    await seen(700);
    await press("Save");
    sayTyping(true);
    await keyboard("there");
    await seen(348);
  };

  it("shows its end with the reason, if there is no room for all of it", async () => {
    await saveWith([700, 500]);
    // The foot leaves the reason to the field, so it has to be in sight there.
    expect(words().split(PROBLEM)).toHaveLength(2);
    expect(moved.scrolledTo.at(-1)).toBe(700 + 500 + 8 - 348);
  });

  it("begins at the question, if there is room", async () => {
    await saveWith([700, 300]);
    expect(moved.scrolledTo.at(-1)).toBe(700 - 12);
  });

  it("stays in sight after the page has followed it, also if it had the focus already", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await saveWith([700, 500]);
    vi.setSystemTime(Date.now() + 2000);
    moved.scrolledTo = [];
    await seen(320);
    expect(moved.scrolledTo).toEqual([700 + 500 + 8 - 320]);
    vi.useRealTimers();
  });
});

describe("the end of a form", () => {
  const PROBLEM = "Choose one of these, or say that you don't know.";
  function Form({ err }: { err?: Error }) {
    const form = useForm({
      name: `third:${String(err)}`,
      start: { kind: "" },
      check: () => (err ? null : { field: "kind" as const, message: PROBLEM }),
      save: async () => Promise.reject(err),
    });
    return (
      <Screen head="own" foot={<SaveFoot form={form} label="Save" />}>
        <OneChoice
          name="kind"
          label="Kind"
          choices={[{ value: "a", label: "A" }]}
          value={undefined}
          onChange={nothing}
          problem={form.problemOf("kind")}
        />
        {err ? <SaveButton form={form} label="Save here" /> : null}
      </Screen>
    );
  }

  it("says no reason twice while they type, and never half of one", async () => {
    await show(<Form />);
    await press("Save");
    expect(saying(`Kind: ${PROBLEM}`).props.numberOfLines).toBe(2);
    await keyboard("there");
    expect(words()).not.toContain(`Kind: ${PROBLEM}`);
    // The field still says it.
    expect(words()).toContain(PROBLEM);
    await keyboard("gone");
    await setPhone({ fontScale: 2 });
    expect(saying("Look at: Kind").props.numberOfLines).toBeUndefined();
  });

  it("says the reason once: in the field while that is in sight, and else in the foot", async () => {
    const scroll = () => ofType("ScrollView")[0]?.props;
    const see = (height: number) =>
      act(async () => scroll()?.onLayout({ nativeEvent: { layout: { height } } }));
    const moveTo = (y: number) =>
      act(async () => scroll()?.onScroll({ nativeEvent: { contentOffset: { y } } }));
    const inFoot = () => saying(`Kind: ${PROBLEM}`) !== undefined;
    await show(<Form />);
    moved.placeOf = () => [900, 200];
    await see(600);
    await press("Save");
    // The page is on its way there.
    expect(moved.scrolledTo.at(-1)).toBe(900 - 12);
    expect(inFoot()).toBe(false);
    await moveTo(888);
    expect(inFoot()).toBe(false);
    // They look at something else, with the keyboard and without it.
    await act(async () => scroll()?.onScrollBeginDrag());
    await moveTo(300);
    expect(inFoot()).toBe(true);
    await keyboard("there");
    expect(inFoot()).toBe(true);
    await moveTo(520);
    expect(inFoot()).toBe(false);
    // Its lower end is under the clock.
    await moveTo(1095);
    expect(inFoot()).toBe(true);
    await setPhone({ fontScale: 2 });
    expect(saying("Look at: Kind")).toBeDefined();
    await moveTo(888);
    expect(saying("Look at: Kind")).toBeUndefined();
  });

  it("isn't red when nobody knows whether it was saved", async () => {
    await show(<Form err={new Error("offline")} />);
    await press("Save");
    const unsure = ofType("Text").filter(({ props }) => /^We don't know/.test(props.children));
    expect(unsure).toHaveLength(2);
    for (const one of unsure) expect(styleOf(one).color).toBe(colors.text);
  });
});

describe("a field that has the focus while the keyboard is closed", () => {
  it("gets the keyboard back", () => {
    const calls: string[] = [];
    const input = {
      current: {
        isFocused: () => true,
        blur: () => void calls.push("blur"),
        focus: () => void calls.push("focus"),
      } as unknown as TextInput,
    };
    focusInput(input);
    vi.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    focusInput(input);
    expect(calls).toEqual(["blur", "focus", "focus"]);
    focusInput(undefined);
  });
});

describe("looking for a country", () => {
  const country = (some: object = {}) => (
    <Screen head="own">
      <CountryField label="Country" value={null} onChange={nothing} {...some} />
      <View />
    </Screen>
  );

  it("begins in the field only if they asked for it", async () => {
    await show(country());
    expect(moved.focused).toEqual([]);
    await show(country({ startsInField: true }));
    expect(moved.focused).toEqual(["Country"]);
  });

  it("moves the field to the top once they type, so that what is found has room", async () => {
    await show(country());
    moved.y = 700;
    await act(async () => field("Country").props.onChangeText("Mex"));
    expect(words()).toContain("Mexico");
    expect(moved.scrolledTo).toEqual([700 - 12]);
  });

  it("tells the form when the search begins, and when it ends in either way", async () => {
    const heard: boolean[] = [];
    await show(country({ value: "GB", onSearching: (now: boolean) => heard.push(now) }));
    await press("Choose another country, Country: United Kingdom");
    await press("Keep United Kingdom");
    expect(heard).toEqual([true, false]);
    await press("Choose another country, Country: United Kingdom");
    await act(async () => field("Country").props.onChangeText("Mex"));
    await press("Mexico");
    expect(heard).toEqual([true, false, true, false]);
  });
});

describe("a quiet button that is busy", () => {
  it("keeps its words in their place, unseen, with the spinner over them", async () => {
    await show(<Button look="quiet" label="Undo" onPress={nothing} />);
    const opacity = () =>
      ofType("View").some((node) => styleOf(node).opacity === 0 && node.children.length > 0);
    expect(opacity()).toBe(false);
    await show(<Button look="quiet" label="Undo" busy onPress={nothing} />);
    // Still there, so that the button is as wide as before.
    expect(words()).toContain("Undo");
    expect(opacity()).toBe(true);
    const [spinner] = ofType("ActivityIndicator");
    expect(spinner && styleOf(spinner).position).toBe("absolute");
    expect(button("Undo").props.accessibilityState).toEqual({ busy: true, disabled: true });
  });
});

describe("an answer with a word about it", () => {
  it("shows it as a tag, and a screen reader says it", async () => {
    await show(
      <ManyChoices
        label="Medications"
        stacked
        choices={[
          { value: "a", label: "Iron", tag: "New" },
          { value: "b", label: "Metformin" },
        ]}
        values={[]}
        onChange={nothing}
      />,
    );
    expect(words()).toContain("Iron\nNew\nMetformin");
    expect(button("Medications: Iron, New")).toBeTruthy();
    expect(button("Medications: Metformin")).toBeTruthy();
  });
});

describe("a fold with very large text", () => {
  const sides = () => styleOf(button("More")).paddingHorizontal;
  const fold = (
    <Fold title="More">
      <Text>Inside</Text>
    </Fold>
  );

  it("keeps its sides in a frame of its own, and has those of the rows among them", async () => {
    await setPhone({ width: 360, fontScale: 1.6 });
    await show(fold);
    expect(sides()).toBe(16);
    await press("More");
    const inside = () =>
      ofType("View")
        .concat(ofType("Animated.View"))
        .map(styleOf)
        .find((one) => one?.paddingBottom === 16);
    expect(inside()?.paddingHorizontal).toBe(16);
    await show(<Rows>{fold}</Rows>);
    expect(sides()).toBe(12);
  });
});
