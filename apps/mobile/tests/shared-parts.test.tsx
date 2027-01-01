// The shared parts that say how things stand: what was just done, what may be old, a notice of the
// app, a question that must be answered, and what a wrong field is called.

import { NO_DATE } from "@familia/domain";
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { act } from "react-test-renderer";
import { describe, expect, it, vi, afterEach } from "vitest";

import { nearDayInWords } from "../src/lib/dates";
import { emailToRead } from "../src/lib/email";
import { notice } from "../src/lib/notice";
import { sayNext, takeNext } from "../src/lib/say-next";
import { useSaid } from "../src/navigation/use-said";
import { CountryField } from "../src/screens/me/parts";
import {
  AskSheet,
  Button,
  DateField,
  Empty,
  Filters,
  Fold,
  Loading,
  Notices,
  Row,
  SaveFoot,
  Screen,
  Sheet,
  Switch,
  TextField,
  useForm,
  useSkyHeight,
  whichField,
  WhenLoaded,
} from "../src/ui";
import { Around } from "../src/ui/page";

import {
  button,
  close,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  words,
} from "./helpers";
import { createNativeStackNavigator, useNavigation } from "./navigation";

import type { ReactTestInstance } from "react-test-renderer";

const nothing = () => {};
const ofType = (name: string) => root().findAll((node) => String(node.type) === name);
const styleOf = ({ props }: ReactTestInstance) =>
  StyleSheet.flatten(props.style) as Record<string, unknown>;

afterEach(async () => {
  await act(async () => notice.clear());
  await close();
  vi.restoreAllMocks();
});

describe("a notice of the app", () => {
  it("shows one after the other, and none to the next person", async () => {
    await show(<Notices />);
    await act(async () => {
      notice.show("First", "Why");
      notice.show("Second");
    });
    expect(words()).toContain("First\nWhy\n");
    expect(words()).not.toContain("Second");
    await press("Close");
    expect(words()).toContain("Second");
    await act(async () => notice.clear());
    expect(words()).toBe("");
  });

  it("covers nothing: it stands below the app, which gets lower for it", async () => {
    const dismissed = vi.spyOn(Keyboard, "dismiss");
    let bottom = 0;
    const Page = () => {
      ({ bottom } = useSafeAreaInsets());
      return <Button label="Call 911" onPress={nothing} />;
    };
    await show(
      <Notices>
        <Page />
      </Notices>,
    );
    expect(bottom).toBe(34);
    await act(async () => notice.show("This phone can't call.", "The number is 911."));
    expect(ofType("Modal")).toEqual([]);
    expect(ofType("View").filter((view) => styleOf(view).position === "absolute")).toEqual([]);
    // The page can still be used, and the card keeps clear of the lower edge in its place.
    expect(button("Call 911")).toBeDefined();
    expect(words()).toBe("Call 911\nThis phone can't call.\nThe number is 911.\nClose\n");
    expect(bottom).toBe(0);
    expect(dismissed).toHaveBeenCalledOnce();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // Pressed once more, it is read again, and is still only one.
    await act(async () => notice.show("This phone can't call.", "The number is 911."));
    expect(dismissed).toHaveBeenCalledTimes(2);
    await press("Close");
    expect(words()).toBe("Call 911\n");
    expect(bottom).toBe(34);
  });

  it("waits until no sheet is open, because it would be behind it", async () => {
    const page = (isOpen: boolean) => (
      <>
        <Sheet isOpen={isOpen} title="A question" onClose={nothing} />
        <Notices />
      </>
    );
    await show(page(true));
    await act(async () => notice.show("Signed out"));
    expect(words()).not.toContain("Signed out");
    await show(page(false));
    expect(words()).toContain("Signed out");
  });
});

describe("a question over the page", () => {
  it("keeps its buttons in sight, below what scrolls", async () => {
    await show(
      <AskSheet
        isOpen
        title="Delete?"
        yes="Delete it"
        no="Keep it"
        onYes={nothing}
        onNo={nothing}
      />,
    );
    const [scrolls] = ofType("ScrollView");
    expect(scrolls?.findAll((node) => String(node.type) === "Pressable")).toEqual([]);
    expect(button("Delete it")).toBeDefined();
  });

  it("offers to look first when nobody knows whether it worked", async () => {
    await show(
      <AskSheet
        {...{ isOpen: true, title: "Delete?", yes: "Try again", no: "Keep it" }}
        problem="We don't know if it's deleted."
        again={{ label: "Look again", onPress: nothing }}
        onYes={nothing}
        onNo={nothing}
      />,
    );
    const names = ofType("Pressable").map(({ props }) => props.accessibilityLabel);
    expect(names.slice(-3)).toEqual(["Look again", "Try again", "Not now"]);
    // It may be gone already, or still go.
    expect(words()).not.toContain("Keep it");
    expect(words()).toContain("We don't know if it's deleted.");
  });
});

describe("what was just done", () => {
  it("is said for the next page only, and only at once", () => {
    vi.spyOn(Date, "now").mockReturnValue(10_000);
    sayNext("It's deleted.");
    expect(takeNext()).toBe("It's deleted.");
    expect(takeNext()).toBeNull();
    sayNext("It's deleted.");
    vi.spyOn(Date, "now").mockReturnValue(20_000);
    expect(takeNext()).toBeNull();
  });

  it("stands at the top of the page that they come back to, until they leave it", async () => {
    const Stack = createNativeStackNavigator();
    const List = () => {
      const said = useSaid();
      const { navigate } = useNavigation();
      return (
        <Around value={{ said }}>
          <Screen title="Visits">
            <Button label="Open" onPress={() => navigate("One")} />
          </Screen>
        </Around>
      );
    };
    const One = () => {
      const { goBack } = useNavigation();
      const remove = () => {
        sayNext("The visit is removed.");
        goBack();
      };
      return (
        <>
          <Button label="Remove" onPress={remove} />
          <Button label="Back" onPress={goBack} />
        </>
      );
    };
    const aloud = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    await show(
      <Stack.Navigator>
        <Stack.Screen name="List" component={List} />
        <Stack.Screen name="One" component={One} />
      </Stack.Navigator>,
    );
    await press("Open");
    await press("Remove");
    expect(words()).toContain("Visits\nThe visit is removed.\n");
    expect(aloud).toHaveBeenCalledExactlyOnceWith("The visit is removed.");
    expect(moved.scrolledTo.at(-1)).toBe(0);
    await press("Open");
    await press("Back");
    expect(words()).not.toContain("The visit is removed.");
  });
});

describe("what is there, and may be old", () => {
  const loaded = { data: "Aspirin", reload: async () => {} };

  it("says so once, also if it failed twice", async () => {
    const page = (some: object) => (
      <WhenLoaded of={{ ...loaded, failed: null, ...some } as never}>
        {(data) => <Row title={String(data)} />}
      </WhenLoaded>
    );
    for (const some of [
      { isOld: true },
      { failed: "No answer." },
      { isOld: true, failed: "No answer." },
    ]) {
      await show(page(some));
      expect(words().split("may be out of date")).toHaveLength(2);
      expect(words().split("Try again")).toHaveLength(2);
      expect(words()).toContain("Aspirin");
    }
    await show(page({}));
    expect(words()).toBe("Aspirin\n");
  });

  it("waits in the shape of what comes, and says nothing false meanwhile", async () => {
    const shapes: number[] = [];
    for (const as of ["cells", "lines"] as const) {
      await show(<Loading as={as} bare />);
      await act(async () => new Promise((resolve) => setTimeout(resolve, 350)));
      expect(words()).toBe("");
      shapes.push(ofType("View").filter((view) => view.children.length === 0).length);
    }
    expect(shapes).toEqual([6, 5]);
  });
});

describe("a part that opens", () => {
  it("says what is in it only while it is closed, and how it stands always", async () => {
    await show(
      <>
        <Fold title="Notes" summary="Two lines">
          <Row title="Inside" />
        </Fold>
        <Fold title="Week 12" state="Around now">
          <Row title="Below" />
        </Fold>
      </>,
    );
    await press("Notes, Two lines");
    await press("Week 12, Around now");
    expect(words()).toContain("Inside");
    expect(words()).not.toContain("Two lines");
    expect(words()).toContain("Around now");
  });
});

describe("an empty page", () => {
  it("doesn't show the sign that stands at its title a second time", async () => {
    const signs = async (kind: "visits" | "medications") => {
      await show(
        <Screen title="Visits" kind="visits">
          <Empty kind={kind} text="Nothing yet." />
        </Screen>,
      );
      return ofType("Svg").length;
    };
    expect(await signs("medications")).toBe((await signs("visits")) + 1);
  });
});

it("an empty page offers to add something once, and a full one in its head", async () => {
  const page = (isEmpty: boolean) => (
    <Screen title="Visits" kind="visits" action={<Button label="Add" onPress={nothing} />}>
      {isEmpty ? (
        <Empty kind="visits" text="Nothing yet.">
          <Button label="Add a visit" onPress={nothing} />
        </Empty>
      ) : null}
    </Screen>
  );
  await show(page(true));
  expect(button("Add a visit")).toBeDefined();
  expect(() => button("Add")).toThrow();
  await show(page(false));
  expect(button("Add")).toBeDefined();
});

describe("a switch on Android", () => {
  afterEach(() => void Object.assign(Platform, { OS: "ios" }));

  it("is drawn by the app, with an edge that can be seen when it is off", async () => {
    Object.assign(Platform, { OS: "android" });
    const track = () => styleOf(ofType("Animated.View")[0]?.parent as ReactTestInstance);
    await show(<Switch label="Remind me" isOn={false} onChange={nothing} />);
    expect(ofType("Switch")).toEqual([]);
    const off = track();
    expect(off).toMatchObject({ width: 52, height: 32, borderWidth: 2 });
    expect(off.borderColor).not.toBe(off.backgroundColor);
    await show(<Switch label="Remind me" isOn onChange={nothing} />);
    expect(track().backgroundColor).not.toBe(off.backgroundColor);
    expect(button("Remind me").props.accessibilityState.checked).toBe(true);
  });
});

describe("a wrong field", () => {
  it.each([
    ["Kind of visit", "Choose the kind of visit.", "Choose the kind of visit."],
    ["Name", "Write a name.", "Write a name."],
    ["Name of the doctor", "Write a name.", "Name of the doctor: Write a name."],
    ["Did it happen?", "Choose an answer.", "Did it happen? Choose an answer."],
  ])("%s is named once: %s", (field, problem, said) => {
    expect(whichField(field, problem)).toBe(said);
  });

  it.each([
    [{ year: "19" }, ["Year"]],
    [{ year: "2020", month: "13" }, ["Month"]],
    [{ year: "2020", month: "2", day: "31" }, ["Day"]],
  ])("in a date only the wrong part is red: %o", async (some, red) => {
    await show(
      <DateField
        label="Began"
        value={{ ...NO_DATE, ...some }}
        problem="Wrong"
        onChange={nothing}
      />,
    );
    const edges = ofType("TextInput").map((input) => [
      String(input.props.accessibilityLabel).split(": ").at(-1),
      styleOf(input).borderColor,
    ]);
    const usual = edges.find(([name]) => !red.includes(String(name)))?.[1];
    expect(edges.filter(([, color]) => color !== usual).map(([name]) => name)).toEqual(red);
  });

  it("for the country gets the keyboard when they ask for another one", async () => {
    await show(
      <Screen title="Your details">
        <CountryField label="Country" value="GB" onChange={nothing} />
      </Screen>,
    );
    expect(moved.focused).toEqual([]);
    await press("Choose another country, Country: United Kingdom");
    expect(moved.focused).toEqual(["Country"]);
    await press("Keep United Kingdom");
    expect(words()).toContain("United Kingdom");
  });
});

it("an answer to an earlier press goes once they look for a country, but not one about a field", async () => {
  const Form = ({ field }: { field: "country" | null }) => {
    const form = useForm({
      ...{ name: `profile:${field}`, start: { country: "GB" as const }, save: async () => {} },
      check: () => ({ field, message: "You haven't changed anything." }),
    });
    return (
      <Screen title="Profile" foot={<SaveFoot form={form} label="Save" />}>
        <CountryField
          label="Country"
          value="GB"
          onChange={nothing}
          onSearching={(now) => now && form.moveOn()}
        />
      </Screen>
    );
  };
  for (const [field, stays] of [
    [null, false],
    ["country", true],
  ] as const) {
    await show(<Form field={field} />);
    await press("Save");
    expect(words()).toContain("You haven't changed anything.");
    await press("Choose another country, Country: United Kingdom");
    expect(words().includes("You haven't changed anything.")).toBe(stays);
  }
});

it("a filter that is chosen is moved into view", async () => {
  const CHOICES = ["All", "Records", "Family", "Account"].map((label) => ({ value: label, label }));
  await show(<Filters label="Shows" choices={CHOICES} value="Account" onChange={nothing} />);
  const measured = (x: number, width: number) => ({ nativeEvent: { layout: { x, width } } });
  await act(async () => ofType("ScrollView")[0]?.props.onLayout(measured(0, 300)));
  expect(moved.scrolledTo).toEqual([]);
  await act(async () => button("Shows: Account").props.onLayout(measured(340, 100)));
  // Its end, and the side of the page beside it.
  expect(moved.scrolledTo).toEqual([340 + 100 + 16 - 300]);
});

it("a row that leaves the app says that it is a link", async () => {
  await show(<Row role="link" title="Write to us" onPress={nothing} />);
  expect(button("Write to us").props.accessibilityRole).toBe("link");
});

describe("the sky of Home", () => {
  let sky = 0;
  const Looks = () => {
    sky = useSkyHeight();
    return null;
  };
  const on = async (height: number, top: number, bottom: number) => {
    await show(
      <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
        <Looks />
      </SafeAreaInsetsContext.Provider>,
    );
    await setPhone({ height });
    return sky;
  };

  it("is whole on a high phone, and never lower than the button in its corner needs", async () => {
    expect(await on(923, 24, 24)).toBe(200);
    expect(await on(667, 20, 0)).toBe(120);
    expect(await on(360, 0, 0)).toBe(120);
  });

  // The phones: how high, the bar with the clock, the lower edge, and how many times fit.
  it.each([
    [808, 24, 24, 5],
    [812, 50, 34, 4],
    [844, 47, 34, 5],
    [852, 59, 34, 5],
    [874, 62, 34, 5],
    [923, 24, 24, 5],
  ])("leaves room for the button of the day: %s dp", async (height, top, bottom, times) => {
    // Measured on the phone of 808 dp: the words of the sky, and "Today" with its times and now.
    const [greeting, today, line, bar] = [174, 99, 48, 72];
    const ends = top + (await on(height, top, bottom)) + greeting + today + (times + 1) * line;
    expect(ends).toBeLessThanOrEqual(height - bottom - bar);
  });
});

it("a record page goes to a field below its header, where no clock is in the way", async () => {
  const errors = { name: "Write a name." };
  const Form = ({ is }: { is: "opened" | "tab" }) => {
    const form = useForm({
      ...{ name: `one:${is}`, start: { name: "" }, save: async () => {} },
      check: () => ({ field: "name" as const, message: errors.name }),
    });
    return (
      <Screen is={is} head="own" top={<View />} foot={<SaveFoot form={form} label="Save" />}>
        <TextField name="name" label="Name" value="" onChange={nothing} />
      </Screen>
    );
  };
  for (const [is, to] of [
    ["opened", 900 - 12],
    ["tab", 900 - 12 - 47],
  ] as const) {
    await show(<Form is={is} />);
    moved.y = 900;
    await press("Save");
    expect(moved.scrolledTo.at(-1)).toBe(to);
  }
});

it("a day has its year only if it isn't near", () => {
  expect(nearDayInWords("en-US", "2027-01-09", "2026-12-29")).toBe("January 9");
  expect(nearDayInWords("en-US", "2028-01-09", "2026-12-29")).toBe("January 9, 2028");
});

it("an email address goes on in the next line only after the @", () => {
  const shown = emailToRead("ada.long-name@mail.example.com");
  expect(shown.replace(/[\u200b\u2060]/g, "")).toBe("ada.long-name@mail.example.com");
  expect(shown.split("\u200b")).toEqual([
    expect.stringMatching(/@$/),
    expect.not.stringMatching(/@/),
  ]);
});
