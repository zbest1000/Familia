// How the shared parts look and behave: their letters, colors and sizes, large text, a phone that
// should not move, and a page that goes to the field that is wrong.

import { readdirSync, readFileSync } from "node:fs";

import { ink, kind } from "@familia/tokens";
import { FONTS, LETTERS, Text } from "@familia/ui-mobile";
import { useState, type ReactElement } from "react";
import { AccessibilityInfo, Animated, BackHandler, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dayInWords } from "../src/lib/dates";
import { AskFirst } from "../src/screens/me/parts";
import {
  Add,
  AskSheet,
  Button,
  Buttons,
  Card,
  Checkbox,
  Closing,
  colors,
  DayCell,
  Empty,
  Fact,
  Facts,
  Filters,
  fitsWeek,
  Fold,
  Foot,
  LineChart,
  LoadFailed,
  ManyChoices,
  MonthHead,
  OneChoice,
  RoundButton,
  Row,
  Rows,
  SavedAlready,
  SaveFoot,
  Scale,
  Screen,
  Sheet,
  Sky,
  SkyStrip,
  TitleLine,
  Switch,
  Tag,
  TextField,
  useForm,
  ICONS,
} from "../src/ui";
import { threeTicks } from "../src/ui/LineChart";
import { tagColors } from "../src/ui/looks";
import { Around } from "../src/ui/page";

import {
  button,
  close,
  field,
  keyboard,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  turnOn,
  type,
  words,
  around,
} from "./helpers";

import type { ReactTestInstance } from "react-test-renderer";

const announced = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
const readAt = vi.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

const nothing = () => {};
const styleOf = ({ props }: ReactTestInstance, pressed = false): Record<string, unknown> =>
  StyleSheet.flatten(
    typeof props.style === "function" ? props.style({ pressed }) : props.style,
  ) as Record<string, unknown>;
const ofType = (name: string) => root().findAll((node) => String(node.type) === name);
const textSaying = (text: string) =>
  ofType("Text").find((node) => node.props.children === text) as ReactTestInstance;

const CHOICES = [
  { value: "a", label: "First" },
  { value: "b", label: "Second" },
];

/** One of each. */
const EVERYTHING = (
  <>
    <Card>
      <TextField label="Name" value="" onChange={nothing} hint="As written" problem="Wrong" />
    </Card>
    {(["main", "second", "light", "quiet", "danger", "call"] as const).map((look) => (
      <Button key={look} look={look} label={look} onPress={nothing} />
    ))}
    <Button compact label="compact" onPress={nothing} />
    <Add label="Add" name="Add a medication" onPress={nothing} />
    <RoundButton icon="M0 0" label="Call" onPress={nothing} />
    <OneChoice label="One" choices={CHOICES} value="a" onChange={nothing} />
    <ManyChoices label="Many" choices={CHOICES} values={["b"]} onChange={nothing} />
    <Filters label="Shows" choices={CHOICES} value="a" onChange={nothing} />
    <Scale label="Pain" from={0} low="No pain" high="Worst" value={7} onChange={nothing} />
    <Switch label="Remind me" isOn onChange={nothing} />
    <Checkbox label="Yes" isOn onChange={nothing} />
    <Fold title="More" summary="Notes" startsOpen>
      <Facts>
        <Fact name="Dose" value="5 mg" />
      </Facts>
    </Fold>
    <Rows>
      <Row
        title="Row"
        note="Note"
        value="5"
        tag={{ text: "Due", look: "soon" }}
        onPress={nothing}
      />
      <Row
        title="Reminder"
        onPress={nothing}
        beside={<Switch hidesLabel label="Reminder" isOn onChange={nothing} />}
      />
    </Rows>
    <LoadFailed message="We couldn't load it." onRetry={nothing} />
    <Empty kind="visits" text="Nothing yet." />
    <Closing>You added this.</Closing>
    <DayCell day={4} label="4 March" look={{ isToday: true, period: "first" }} onPress={nothing} />
    <MonthHead
      title="March"
      before={{ label: "Before", onPress: nothing }}
      after={{ label: "After", onPress: nothing }}
      today={{ label: "Go to today", onPress: nothing }}
    />
  </>
);

describe("letters", () => {
  it("have one file for each weight, and no weight beside it", async () => {
    await show(<Screen title="All">{EVERYTHING}</Screen>);
    const drawn = [...ofType("Text"), ...ofType("TextInput")].map((node) => styleOf(node));
    expect(drawn.length).toBeGreaterThan(40);
    for (const style of drawn) {
      expect(Object.values(FONTS)).toContain(style.fontFamily);
      expect(style).not.toHaveProperty("fontWeight");
    }
  });

  it("take the file for a weight that an older screen still writes", async () => {
    const weights = [undefined, "400", "500", "600", "700", "bold"] as const;
    await show(
      <>
        {weights.map((weight) => (
          <Text key={String(weight)} {...(weight && { style: { fontWeight: weight } })}>
            {String(weight)}
          </Text>
        ))}
        <Text variant="h2">title</Text>
        <Text strong>strong</Text>
      </>,
    );
    expect(ofType("Text").map((node) => styleOf(node).fontFamily)).toEqual([
      ...[FONTS.regular, FONTS.regular, FONTS.medium],
      ...[FONTS.semibold, FONTS.semibold, FONTS.semibold],
      ...[FONTS.medium, FONTS.semibold],
    ]);
    expect(ofType("Text").some((node) => "fontWeight" in styleOf(node))).toBe(false);
  });

  it("are a step bolder where the phone asks for bold text", async () => {
    await show(
      <>
        <Text>words</Text>
        <Text variant="h2">title</Text>
        <Text strong>strong</Text>
      </>,
    );
    await turnOn("boldTextChanged");
    expect(ofType("Text").map((node) => styleOf(node).fontFamily)).toEqual([
      ...[FONTS.medium, FONTS.semibold, FONTS.semibold],
    ]);
  });

  it("are as large as the design says, and lines are not too long", () => {
    const sizes = Object.entries(LETTERS).map(([name, of]) => [name, of.fontSize, of.lineHeight]);
    expect(sizes).toEqual([
      ["display", 30, 37],
      ["h1", 27, 34],
      ["h2", 20, 27],
      ["h3", 17, 24],
      ["body", 16, 24],
      ["bodySmall", 14, 21],
      ["label", 13, 18],
      ["legal", 13, 19],
      ["number", 36, 42],
      ["value", 16, 24],
    ]);
  });

  it("draws digits alike in words, times and values: those of equal width look like code", () => {
    for (const looks of Object.values(LETTERS)) expect(looks).not.toHaveProperty("fontVariant");
  });

  it("no part of ui writes a weight, or a color that has no name", () => {
    const folder = new URL("../src/ui/", import.meta.url);
    const files = readdirSync(folder).filter((name) => /\.tsx?$/.test(name));
    expect(files.length).toBeGreaterThan(20);
    for (const name of files) {
      const code = readFileSync(new URL(name, folder), "utf8");
      expect(code, name).not.toMatch(/fontWeight\s*:/);
      // The picture of the sky has colors of its own.
      if (name !== "looks.ts" && name !== "Sky.tsx") {
        expect(code, name).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      }
    }
  });
});

describe("colors", () => {
  /** By WCAG 2. */
  function light(hex: string): number {
    const [r = 0, g = 0, b = 0] = [1, 3, 5]
      .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
      .map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const contrast = (a: string, b: string) => {
    const [dark = 0, bright = 0] = [light(a), light(b)].sort((x, y) => x - y);
    return (bright + 0.05) / (dark + 0.05);
  };
  const { page, soft } = colors;

  it.each([
    ["text", colors.text, page, 4.5],
    ["notes", colors.textSoft, soft, 4.5],
    ["closing lines", colors.textFaint, soft, 4.5],
    ["the main button", colors.onAct, colors.act, 4.5],
    ["the main button, pressed", colors.onAct, colors.actPressed, 4.5],
    ["the emergency call", colors.onAct, colors.alarm, 4.5],
    ["the emergency call, pressed", colors.onAct, colors.alarmPressed, 4.5],
    ["what is wrong", colors.alarm, page, 4.5],
    ["a button that is off", colors.offText, colors.off, 4.5],
    ["a chosen answer", colors.text, colors.chosen, 4.5],
    ["its edge", colors.chosenEdge, page, 3],
    ["the edge of a field", colors.edge, page, 3],
    ["the sun", colors.sunRing, colors.sun, 3],
    ...Object.entries(tagColors).map(([name, { ground, text }]) => [name, text, ground, 4.5]),
    ...Object.entries(kind).map(([name, { soft: on, deep }]) => [name, deep, on, 4.5]),
  ] as [string, string, string, number][])("%s can be read", (_, a, b, least) => {
    expect(contrast(a, b)).toBeGreaterThanOrEqual(least);
  });

  it("an answer never looks like the button that saves", async () => {
    await show(<OneChoice label="One" choices={CHOICES} value="a" onChange={nothing} />);
    const [on, off] = ["One: First", "One: Second"].map((label) => styleOf(button(label)));
    expect(on?.backgroundColor).toBe(colors.chosen);
    expect(on?.backgroundColor).not.toBe(ink[900]);
    // It has a tick too, and is as wide as before: both edges, both sides, and the tick.
    const widthOf = (style: Record<string, unknown> | undefined) =>
      2 * (Number(style?.borderWidth) + Number(style?.paddingHorizontal));
    expect(widthOf(on) + 16 + 4).toBe(widthOf(off));
    expect(button("One: First").findAllByType("Svg" as never)).toHaveLength(1);
    expect(button("One: Second").findAllByType("Svg" as never)).toHaveLength(0);
  });
});

describe("what can be pressed", () => {
  it("is 48 dp high, and has a name and a role", async () => {
    await show(<Screen>{EVERYTHING}</Screen>);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("is at least 44 dp wide in a scale and in a calendar", async () => {
    await show(<Scale label="Pain" low="None" high="Worst" value={1} onChange={nothing} />);
    expect(styleOf(button("Pain: 1 None")).minWidth).toBe(44);
    expect(fitsWeek(360, 1)).toBe(true);
    expect(fitsWeek(320, 1)).toBe(false);
    expect(fitsWeek(360, 2.5)).toBe(false);
  });

  it("the main button is as wide as the page, and the second one as its words", async () => {
    await show(
      <>
        <Button label="Save" onPress={nothing} />
        <Button compact label="Mark" onPress={nothing} />
        <Button look="call" label="Call 999" onPress={nothing} />
      </>,
    );
    expect(around(button("Save")).alignSelf).toBe("stretch");
    expect(styleOf(button("Save")).minHeight).toBe(52);
    expect(around(button("Mark")).alignSelf).toBe("flex-start");
    expect(styleOf(button("Mark")).minHeight).toBe(48);
    expect(styleOf(button("Call 999"))).toMatchObject({
      ...{ minHeight: 64, backgroundColor: colors.alarm },
    });
  });

  it("keeps its words while it works, and doesn't fade", async () => {
    await show(<Button label="Save" busy onPress={nothing} />);
    expect(words()).toContain("Save");
    expect(ofType("ActivityIndicator")).toHaveLength(1);
    expect(styleOf(button("Save"))).not.toHaveProperty("opacity");
  });

  it("a row that acts here has a sign and no arrow, and looks off while it can't be pressed", async () => {
    const act = vi.fn();
    const row = (some: object = {}) => (
      <Row title="Take a photo" icon={ICONS.camera} actsHere onPress={act} {...some} />
    );
    await show(row());
    expect(ofType("Svg")).toHaveLength(1);
    await press("Take a photo");
    expect(act).toHaveBeenCalledOnce();
    await show(row({ disabled: true }));
    expect(button("Take a photo").props).toMatchObject({
      ...{ disabled: true, accessibilityState: { disabled: true } },
    });
    expect(styleOf(textSaying("Take a photo")).color).toBe(colors.offText);
    await show(<Row title="Weight" onPress={act} />);
    expect(ofType("Svg")).toHaveLength(1);
  });

  it("a switch in a row is a button of its own", async () => {
    const [open, change] = [vi.fn(), vi.fn()];
    await show(
      <Row
        title="Ibuprofen"
        onPress={open}
        beside={<Switch hidesLabel label="Remind me of Ibuprofen" isOn onChange={change} />}
      />,
    );
    await press("Remind me of Ibuprofen");
    expect(change).toHaveBeenCalledWith(false);
    expect(open).not.toHaveBeenCalled();
    const inside = button("Ibuprofen").findAll((node) => String(node.type) === "Pressable");
    expect(inside).toHaveLength(1);
    expect(button("Remind me of Ibuprofen").props).toMatchObject({
      ...{ accessibilityRole: "switch", accessibilityState: { checked: true } },
    });
  });
});

describe("a scale", () => {
  function Pain() {
    const [value, setValue] = useState<number>();
    return (
      <Scale label="Pain" from={0} low="No pain" high="Worst" value={value} onChange={setValue} />
    );
  }
  const lines = () =>
    ofType("View")
      .map((view) => view.children.filter((one) => typeof one !== "string"))
      .filter(
        (all) => all.length > 1 && all.every((one) => one.props.accessibilityRole === "radio"),
      )
      .map((all) => all.length);

  it("has two lines, says what is chosen, and can be cleared", async () => {
    await show(<Pain />);
    expect(lines()).toEqual([6, 5]);
    expect(words()).not.toContain("of 10");
    await press("Pain: 7");
    expect(words()).toContain("7 of 10");
    expect(button("Pain: 7").props.accessibilityState.checked).toBe(true);
    await press("Clear your answer about Pain");
    expect(words()).not.toContain("of 10");
    // All the others look the same: none is good or bad.
    const grounds = ["0 No pain", "5", "10 Worst"].map(
      (score) => styleOf(button(`Pain: ${score}`)).backgroundColor,
    );
    expect(new Set(grounds).size).toBe(1);
  });

  it("has as many lines as it needs with very large text", async () => {
    await show(<Pain />);
    await setPhone({ width: 360, fontScale: 1.6 });
    // Four of the same width in each, also in the last one.
    const wide = () =>
      ofType("View").filter(
        ({ children }) =>
          children.length === 4 &&
          (children[0] as ReactTestInstance).props.accessibilityRole === "radio",
      );
    expect(wide()).toHaveLength(3);
    await setPhone({ width: 600, fontScale: 1.6 });
    expect(lines()[0]).toBe(6);
  });
});

describe("large text", () => {
  it("puts the value below the name", async () => {
    const middle = () => textSaying("5 mg").parent?.parent as ReactTestInstance;
    await show(
      <Facts>
        <Fact name="Dose" value="5 mg" />
        <Fact name="Nothing" value={null} />
      </Facts>,
    );
    expect(words()).not.toContain("Nothing");
    expect(styleOf(middle()).flexDirection).toBe("row");
    await setPhone({ fontScale: 1.3 });
    expect(styleOf(middle()).flexDirection).toBeUndefined();
  });

  it("shows all of a note, and the value of a row below it", async () => {
    await show(<Row title="Weight" note="A long note" value="72 kg" onPress={nothing} />);
    const middle = () => textSaying("72 kg").parent?.parent as ReactTestInstance;
    expect(textSaying("A long note").props.numberOfLines).toBe(2);
    expect(styleOf(middle()).flexDirection).toBe("row");
    // At the right as the rows above and below it, unless it had no room there.
    expect(styleOf(textSaying("72 kg")).textAlign).toBe("right");
    await act(async () =>
      textSaying("72 kg").props.onLayout({ nativeEvent: { layout: { x: 0 } } }),
    );
    expect(styleOf(textSaying("72 kg")).textAlign).toBeUndefined();
    await setPhone({ fontScale: 2 });
    expect(textSaying("A long note").props.numberOfLines).toBeUndefined();
    expect(styleOf(middle()).flexDirection).toBe("column");
  });
});

describe("a fold and a sheet", () => {
  it("says whether it is open, and opens by itself for what needs them", async () => {
    function Notes() {
      const [must, setMust] = useState(false);
      return (
        <>
          <Button label="Something is wrong" onPress={() => setMust(true)} />
          <Fold title="More" summary="Notes" mustOpen={must}>
            <Text>Inside</Text>
          </Fold>
        </>
      );
    }
    await show(<Notes />);
    const isOpen = () => button("More, Notes").props.accessibilityState.expanded;
    expect(isOpen()).toBe(false);
    expect(words()).not.toContain("Inside");
    await press("Something is wrong");
    expect(isOpen()).toBe(true);
    expect(words()).toContain("Inside");
    await press("More, Notes");
    expect(words()).not.toContain("Inside");
  });

  const goBack = () =>
    act(async () => void (BackHandler as unknown as { press: () => boolean }).press());

  function Ask({ busy = false, onYes = nothing }) {
    const [isOpen, setOpen] = useState(true);
    return (
      <>
        <Button label="Delete" onPress={() => setOpen(true)} />
        <AskSheet
          {...{ isOpen, busy, onYes }}
          title="Delete this?"
          yes="Delete it"
          no="Keep it"
          onNo={() => setOpen(false)}
        />
      </>
    );
  }

  it("is read from its title, and Back, Close and No all keep the thing", async () => {
    const onYes = vi.fn();
    await show(<Ask onYes={onYes} />);
    expect(readAt.mock.calls[0]?.[0]).toMatchObject({ says: "Delete this?" });
    expect(styleOf(button("Delete it")).backgroundColor).toBe(colors.alarm);
    for (const keep of [goBack, () => press("Close"), () => press("Keep it")]) {
      expect(words()).toContain("Delete this?");
      await keep();
      expect(words()).not.toContain("Delete this?");
      await press("Delete");
    }
    expect(onYes).not.toHaveBeenCalled();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has buttons as wide as each other, also if what asks stands beside something", async () => {
    await show(
      <Buttons>
        <Ask />
      </Buttons>,
    );
    for (const label of ["Delete it", "Keep it"]) {
      expect(around(button(label)).alignSelf).toBe("stretch");
      expect(styleOf(button(label)).minHeight).toBe(52);
    }
  });

  it("can't be closed while it works", async () => {
    await show(<Ask busy />);
    await goBack();
    expect(words()).toContain("Delete this?");
    for (const label of ["Close", "Keep it", "Delete it"]) {
      expect(button(label).props.disabled).toBe(true);
    }
  });
});

it("what stays at the lower edge is close to a keyboard that was there before it", async () => {
  const roomBelow = () =>
    root()
      .findByType(Foot)
      .findAll(({ type }) => String(type) === "View")[0]?.props.style[1].paddingBottom;
  const page = (hasFoot: boolean) => (
    <Screen foot={hasFoot ? <Foot>{null}</Foot> : null}>
      <TextField label="Name" value="" onChange={nothing} />
    </Screen>
  );
  await show(page(true));
  expect(roomBelow()).toBe(12 + 34);
  let come: () => void = nothing;
  function Later() {
    const [hasFoot, setFoot] = useState(false);
    come = () => setFoot(true);
    return page(hasFoot);
  }
  await show(<Later />);
  await keyboard("there");
  await act(async () => come());
  expect(roomBelow()).toBe(12);
});

describe("the button that asks first", () => {
  const moves = vi.spyOn(Animated, "timing");
  const ask = (some: Partial<Parameters<typeof AskFirst>[0]> = {}) => (
    <AskFirst
      {...{ open: "End it", title: "End this?", yes: "Yes", no: "No" }}
      why={() => "Not now."}
      onYes={async () => {}}
      {...some}
    />
  );

  /** Opens it, and says from where it moves to 1, which is where it is seen. */
  async function open(): Promise<number> {
    let from = Number.NaN;
    moves.mockImplementationOnce((value) => {
      from = (value as unknown as { now: number }).now;
      return { start: () => {}, stop: () => {} } as never;
    });
    await press("End it");
    return from;
  }

  it("is red and moves, unless it only ends something, or the page is a still one", async () => {
    await show(ask());
    expect(await open()).toBe(0);
    expect(styleOf(button("Yes")).backgroundColor).toBe(colors.alarm);
    await show(ask({ look: "main", still: true }));
    expect(await open()).toBe(1);
    expect(styleOf(button("Yes")).backgroundColor).toBe(colors.act);
  });

  it("stays and says why if it did not work", async () => {
    await show(ask({ onYes: () => Promise.reject(new Error("offline")) }));
    await press("End it");
    await press("Yes");
    expect(words()).toContain("End this?");
    expect(words()).toContain("Not now.");
  });
});

describe("a phone that should not move", () => {
  const moves = vi.spyOn(Animated, "timing");
  function All() {
    const [isOpen, setOpen] = useState(false);
    return (
      <>
        <Fold title="More">
          <Text>Inside</Text>
        </Fold>
        <Button label="Ask" onPress={() => setOpen(true)} />
        <Sheet title="Sheet" isOpen={isOpen} onClose={nothing}>
          <Text>Words</Text>
        </Sheet>
      </>
    );
  }
  /** How long each move takes, when both are opened. */
  async function open() {
    moves.mockClear();
    await press("More");
    await press("Ask");
    expect(words()).toContain("Inside");
    expect(words()).toContain("Words");
    return moves.mock.calls.map(([, { duration }]) => duration);
  }

  it("shows everything at once", async () => {
    await show(<All />);
    await turnOn("reduceMotionChanged");
    expect(await open()).toEqual([]);
  });

  it("moves a little on other phones", async () => {
    await show(<All />);
    expect(await open()).toEqual([200, 300]);
  });
});

describe("a form that is wrong", () => {
  type Values = { name: string; kind: string; note: string };
  const save = vi.fn();
  /** The first of the three that is empty is the one that is wrong. */
  function Form({ again = false }: { again?: boolean }) {
    const form = useForm<Values>({
      name: "test",
      start: { name: "", kind: "", note: "" },
      check: ({ name, kind: which, note }) => {
        if (!name) return { field: "name", message: "Write a name." };
        if (!which) return { field: "kind", message: "Choose one." };
        return note ? null : { field: "note", message: "Write a note." };
      },
      labels: { note: "The note" },
      save,
    });
    const { values, set, problemOf } = form;
    return (
      <Screen head="compact" title="New" foot={<SaveFoot form={form} label="Save" />}>
        <TextField
          name="name"
          next="note"
          label="Name (optional)"
          value={values.name}
          onChange={(name) => set({ name })}
          problem={problemOf("name")}
        />
        <OneChoice
          name="kind"
          label="Which?"
          choices={CHOICES}
          value={values.kind}
          onChange={(which = "") => set({ kind: which })}
          problem={problemOf("kind")}
        />
        <Fold title="More" holds={["note"]}>
          <TextField
            name="note"
            label="Note"
            value={values.note}
            onChange={(note) => set({ note })}
            problem={problemOf("note")}
          />
        </Fold>
        {again ? null : <SavedAlready form={form} />}
      </Screen>
    );
  }
  const wait = () => act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

  it("goes to a field where they type, says which one it is, and says it once", async () => {
    await show(<Form />);
    moved.y = 900;
    await press("Save");
    // 12 dp below the header: less than there is between two questions.
    expect(moved.scrolledTo).toEqual([888]);
    expect(moved.focused).toEqual(["Name (optional)"]);
    // Said at the field and at the button, which doesn't say the name twice.
    expect(words().split("\nWrite a name.")).toHaveLength(3);
    // The field says it itself when it gets the focus.
    expect(field("Name (optional)").props.accessibilityHint).toBe("Write a name.");
    expect(announced).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    // The same mistake again leads there again.
    await press("Save");
    expect(moved.focused).toHaveLength(2);
    // Nothing moves while they only type.
    await type("Name (optional)", "A");
    expect(moved.scrolledTo).toHaveLength(2);
    expect(words()).not.toContain("Write a name.");
  });

  it("leads a screen reader to a question that has no keyboard", async () => {
    await show(<Form />);
    await type("Name (optional)", "A");
    moved.y = 500;
    await press("Save");
    expect(moved.scrolledTo).toEqual([488]);
    expect(moved.focused).toEqual([]);
    expect(readAt.mock.calls).toEqual([[expect.objectContaining({ says: "Which?" }), "focus"]]);
    // And it says there what is wrong.
    expect(textSaying("Which?").props.accessibilityLabel).toBe("Which? Choose one.");
    expect(announced).not.toHaveBeenCalled();
  });

  it("opens the fold that the field is in", async () => {
    await show(<Form />);
    await type("Name (optional)", "A");
    await press("Which?: First");
    expect(() => field("Note")).toThrow();
    await press("Save");
    await wait();
    expect(moved.focused).toEqual(["Note"]);
    expect(words().split("\nWrite a note.")).toHaveLength(3);
  });

  it("goes from field to field with Return", async () => {
    await show(<Form />);
    await press("More");
    expect(field("Name (optional)").props).toMatchObject({
      ...{ returnKeyType: "next", submitBehavior: "submit" },
    });
    await act(async () => field("Name (optional)").props.onSubmitEditing({}));
    expect(moved.focused).toEqual(["Note"]);
  });

  it("is said aloud if the page doesn't show that field", async () => {
    function Bare() {
      const form = useForm({
        ...{ name: "bare", start: { name: "" }, save },
        check: () => ({ field: "name" as const, message: "Write a name." }),
      });
      return (
        <Screen foot={<SaveFoot form={form} label="Save" />}>
          <Text>Nothing to fill in</Text>
        </Screen>
      );
    }
    await show(<Bare />);
    await press("Save");
    expect(announced.mock.calls).toEqual([["Write a name."]]);
    expect(words()).toContain("Write a name.\nSave");
  });

  it("says in the foot if there was no connection, and loses nothing", async () => {
    await show(<Form />);
    await type("Name (optional)", "A");
    await press("Which?: First");
    await press("More");
    await type("Note", "Words");
    save.mockRejectedValueOnce(new Error("offline"));
    await press("Save");
    expect(words()).toContain("We don't know if this was saved.");
    expect(announced).toHaveBeenCalledOnce();
    expect(moved.scrolledTo).toEqual([]);
    expect(field("Note").props.value).toBe("Words");
  });

  it("has its button above the keyboard, and clear of the lower edge without it", async () => {
    await show(<Form />);
    const foot = () =>
      ofType("View").find((view) => styleOf(view).borderTopWidth === 1) as ReactTestInstance;
    expect(styleOf(foot()).paddingBottom).toBe(12 + 34);
    const { contentContainerStyle } = root().findByType("ScrollView" as never).props;
    expect(contentContainerStyle[1].paddingBottom).toBe(32);
    await keyboard("there");
    expect(styleOf(foot()).paddingBottom).toBe(12);
    await keyboard("gone");
    expect(styleOf(foot()).paddingBottom).toBe(12 + 34);
  });
});

describe("the head of a page", () => {
  const headers = () =>
    ofType("Text")
      .filter(({ props }) => props.accessibilityRole === "header")
      .map(({ props }) => props.children);

  it("has the title of the route once, unless the page has its own or none", async () => {
    const page = (head: "page" | "own" | "none") => (
      <Around value={{ title: "Medications", kind: "medications" }}>
        <Screen head={head} action={<Add label="Add" name="Add a medication" onPress={nothing} />}>
          <Text>Words</Text>
        </Screen>
      </Around>
    );
    await show(page("page"));
    expect(headers()).toEqual(["Medications"]);
    expect(button("Add a medication")).toBeTruthy();
    for (const head of ["own", "none"] as const) {
      await show(page(head));
      expect(headers()).toEqual([]);
    }
  });

  it("gives a long title the whole line with large text", async () => {
    await show(
      <Screen title="Measurements" action={<Add label="Add" name="Add one" onPress={nothing} />}>
        {null}
      </Screen>,
    );
    const line = () =>
      styleOf(
        root()
          .findByType(TitleLine)
          .findAllByType("View" as never)[0] as never,
      );
    // Beside it, or below if the title needs all of it: a word is never broken for a button.
    expect(line()).toMatchObject({ flexDirection: "row", flexWrap: "wrap" });
    await setPhone({ fontScale: 1.29999995 });
    expect(line().flexDirection).toBeUndefined();
  });

  it("says when the title is under the header, once", async () => {
    const onUnderHeader = vi.fn();
    await show(
      <Around value={{ title: "Medications", onUnderHeader }}>
        <Screen>{null}</Screen>
      </Around>,
    );
    const { onScroll } = root().findByType("ScrollView" as never).props;
    moved.y = 16;
    await act(async () => root().findByProps({ accessibilityRole: "header" }).props.onLayout({}));
    // As soon as half of its first line is gone, or there would be neither of them.
    for (const y of [0, 20, 40, 60, 10]) onScroll({ nativeEvent: { contentOffset: { y } } });
    expect(onUnderHeader.mock.calls).toEqual([["Medications"], [null]]);
  });

  it("takes the title out of the header if the page begins anew, or loses its title", async () => {
    // As the navigator: it stays, whatever becomes of the page.
    let headerTitle = "";
    const around = {
      title: "Medications",
      onUnderHeader: (gone: string | null) => void (headerTitle = gone ?? ""),
    };
    const page = (key: string, head: "page" | "own" = "page") => (
      <Around value={around}>
        <Screen key={key} head={head}>
          {null}
        </Screen>
      </Around>
    );
    let turn = (_: ReactElement) => {};
    function Pages() {
      const [now, setNow] = useState(page("1"));
      turn = setNow;
      return now;
    }
    const scrollDown = () =>
      act(async () => {
        const { onScroll, onContentSizeChange } = root().findByType("ScrollView" as never).props;
        onContentSizeChange();
        onScroll({ nativeEvent: { contentOffset: { y: 100 } } });
      });
    await show(<Pages />);
    for (const next of [page("2"), page("2", "own")]) {
      await scrollDown();
      expect(headerTitle).toBe("Medications");
      await act(async () => turn(next));
      expect(headerTitle).toBe("");
    }
    // One that has its own title never says it.
    await scrollDown();
    expect(headerTitle).toBe("");
  });

  it("begins at the top and is read from its title when it becomes another page", async () => {
    function Steps() {
      const [step, setStep] = useState(1);
      return (
        <Screen title={`Step ${step}`} resetOn={step}>
          <Button label="Go on" onPress={() => setStep(step + 1)} />
        </Screen>
      );
    }
    await show(<Steps />);
    expect(moved.scrolledTo).toEqual([]);
    await press("Go on");
    expect(moved.scrolledTo).toEqual([0]);
    expect(readAt).toHaveBeenCalledOnce();
  });
});

describe("a chart", () => {
  const POINTS = [
    { at: "2025-01-02", values: [120, 80] },
    { at: "2025-02-02", values: [135, 85] },
    { at: "2025-03-02", values: [118, 79] },
  ];
  const chart = () => ofType("View").find(({ props }) => props.accessibilityRole === "image");

  it("says the newest, the lowest and the highest with their days, and no opinion", async () => {
    await show(<LineChart points={POINTS} names={["Upper", "Lower"]} />);
    expect(chart()?.props.accessibilityLabel).toBe(
      "Upper. Newest: 118, 2 March 2025. Lowest: 118, 2 March 2025. Highest: 135, 2 February 2025. " +
        "Lower. Newest: 79, 2 March 2025. Lowest: 79, 2 March 2025. Highest: 85, 2 February 2025.",
    );
    // One color for both lines, and the second one is dashed.
    const drawn = ofType("Path").filter(({ props }) => props.strokeWidth === 2);
    expect(new Set(drawn.map(({ props }) => props.stroke))).toEqual(new Set([colors.text]));
    expect(drawn.filter(({ props }) => props.strokeDasharray)).toHaveLength(2);
  });

  it("is not there for one value", async () => {
    await show(<LineChart points={POINTS.slice(0, 1)} />);
    expect(chart()).toBeUndefined();
  });

  it.each([
    [[118, 135], 0],
    [[72.4, 72.6], 5],
    [[5, 5], 0],
    [[0, 0], 0],
    [[0, 0], 5],
    [[0.001, 0.0042], 0],
    [[-3, 4], 0],
    [[12_000, 480_000], 0],
  ])("%j have three even lines around them", (values, span) => {
    const [low, middle, high] = threeTicks(values, span);
    expect(low).toBeLessThanOrEqual(Math.min(...values));
    expect(high).toBeGreaterThanOrEqual(Math.max(...values) - 1e-9);
    expect(high - low).toBeGreaterThanOrEqual(span);
    expect(middle - low).toBeCloseTo(high - middle, 9);
    if (Math.min(...values) >= 0) expect(low).toBeGreaterThanOrEqual(0);
  });

  it("has lines close to the numbers, at the first round ones that have room for all", () => {
    // Also those at half of a step, so that the line lies in the middle.
    expect(threeTicks([150.8, 159.4], 20)).toEqual([145, 155, 165]);
    expect(threeTicks([149.6, 159.4], 20)).toEqual([145, 155, 165]);
    expect(threeTicks([67, 76], 20)).toEqual([60, 70, 80]);
    expect(threeTicks([118, 142])).toEqual([110, 130, 150]);
  });

  it("has numbers beside it that can be read if all values are 0", async () => {
    expect(threeTicks([0, 0])).toEqual([0, 1, 2]);
    const none = POINTS.map(({ at }) => ({ at, values: [0] }));
    await show(<LineChart points={none} />);
    expect(words()).toMatch(/^2\n1\n0\n/);
  });
});

it("a day is Today, Tomorrow or Yesterday, and has its year if that is another one", () => {
  const say = (day: string) => dayInWords("en-GB", day, "2026-12-31");
  expect(["2026-12-31", "2027-01-01", "2026-12-30", "2026-03-04", "2025-03-04"].map(say)).toEqual([
    ...["Today", "Tomorrow", "Yesterday", "4 March", "4 March 2025"],
  ]);
});

it("the sky says nothing, and has few and still stars at night", async () => {
  const pictures: [ReactElement, number][] = [
    [
      <Sky key="1" time="night">
        {null}
      </Sky>,
      7,
    ],
    [<SkyStrip key="2" time="night" />, 7],
    [<SkyStrip key="3" time="day" />, 0],
  ];
  for (const [picture, stars] of pictures) {
    await show(picture);
    expect(words().trim()).toBe("");
    expect(ofType("Circle").filter(({ props }) => props.r <= 1)).toHaveLength(stars);
    expect(ofType("RadialGradient")).toHaveLength(1);
  }
});

it("a tag has its word", async () => {
  await show(<Tag text="Taken" look="done" />);
  expect(words()).toContain("Taken");
});
