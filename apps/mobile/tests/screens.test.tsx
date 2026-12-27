import { Alert, AppState, Linking } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFamilyEnabled } from "../src/lib/family-enabled";
import { CheckInScreen } from "../src/screens/CheckInScreen";
import { FamilyScreen } from "../src/screens/FamilyScreen";
import { HomeScreen } from "../src/screens/HomeScreen";

import type { ReactElement, ReactNode } from "react";

const { api, signOut } = vi.hoisted(() => ({
  api: { me: vi.fn(), listMedications: vi.fn(), submitCheckIn: vi.fn() },
  signOut: vi.fn(),
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, setSession: vi.fn(), signOut }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let shown: ReactTestRenderer;

async function show(screen: ReactElement): Promise<void> {
  await act(async () => {
    shown = create(screen);
  });
}

function textOf(node: ReactNode | ReturnType<ReactTestRenderer["toJSON"]>): string {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "children" in node) {
    return `${textOf(node.children as ReactNode)}\n`;
  }
  return typeof node === "string" ? node : "";
}
const words = () => textOf(shown.toJSON());

async function press(label: string): Promise<void> {
  const [button] = shown.root.findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      node.findAll((inner) => inner.props.children === label).length > 0,
  );
  if (!button) throw new Error(`no button "${label}" in:\n${words()}`);
  await act(async () => button.props.onPress());
}

const me = { firstName: "Ada", familyEnabled: false };
const medication = {
  id: "1",
  name: "Levothyroxine",
  status: "active",
  source: "manual",
  sensitivity: "standard",
  doseText: null,
  doseValue: null,
  doseUnit: null,
  route: null,
};
/** Everything a person could take for "I have none of these". */
const EMPTY = /none yet|\bno \w+|\(0\)/i;

beforeEach(() => {
  api.me.mockResolvedValue(me);
  api.listMedications.mockResolvedValue([medication]);
});
afterEach(async () => {
  await act(async () => shown.unmount());
  vi.clearAllMocks();
});

describe("the home screen", () => {
  it("says so if the server doesn't know of the sign-out, and nothing if it does", async () => {
    const said = vi.spyOn(Alert, "alert");
    await show(<HomeScreen />);
    let done = (_: boolean) => {};
    signOut.mockReturnValue(new Promise<boolean>((resolve) => (done = resolve)));
    await press("Sign out");
    // It takes a moment, and can't be tapped twice.
    const busy = shown.root.find(
      (node) => String(node.type) === "Pressable" && node.props.accessibilityState?.busy === true,
    );
    expect(busy.props.disabled).toBe(true);
    expect(words()).toContain("Signing out…");
    await act(async () => done(true));
    expect(said).not.toHaveBeenCalled();
    signOut.mockResolvedValue(false);
    await press("Sign out");
    expect(said).toHaveBeenCalledWith("Sign out", expect.stringMatching(/"Signed-in devices"/));
  });

  it("lists the medications", async () => {
    await show(<HomeScreen />);
    expect(words()).toContain("Hello, Ada");
    expect(words()).toContain("Current medications (1)");
    expect(words()).toContain("Levothyroxine");
  });

  it("shows a dose that is only a number, a unit and a route", async () => {
    const coded = { ...medication, doseValue: 10, doseUnit: "mg", route: "oral" };
    api.listMedications.mockResolvedValue([coded]);
    await show(<HomeScreen />);
    expect(words()).toContain("Levothyroxine  ·  10 mg · oral");
  });

  it("only counts sensitive ones, and says nothing else of them", async () => {
    const hidden = (id: string, name: string, sensitivity: string) => ({
      ...medication,
      ...{ id, name, sensitivity, source: "fhir_import", status: "unknown", doseText: "3 drops" },
    });
    const sensitive = [
      hidden("2", "Secretol", "sensitive"),
      hidden("3", "Hiddenine", "highly_sensitive"),
    ];
    api.listMedications.mockResolvedValue([...sensitive, medication]);
    await show(<HomeScreen />);
    expect(words()).toContain("Current medications (3)");
    expect(words()).toContain("Levothyroxine");
    expect(words()).toContain("And 2 more on the website.");
    expect(words()).not.toMatch(/Secretol|Hiddenine|3 drops|status/i);
    // Nor that they are sensitive.
    expect(words()).not.toMatch(/sensitive/i);
    await act(async () => shown.unmount());

    api.listMedications.mockResolvedValue(sensitive);
    await show(<HomeScreen />);
    expect(words()).toContain("Current medications (2)");
    expect(words()).toContain("Your medications are on the website.");
    expect(words()).not.toMatch(/Secretol|Hiddenine|3 drops|None yet/);
  });

  it("counts a paused one as current and says so, but not of a sensitive one", async () => {
    api.listMedications.mockResolvedValue([
      { ...medication, status: "paused" },
      { ...medication, id: "2", name: "Secretol", sensitivity: "sensitive", status: "paused" },
      { ...medication, id: "3", name: "Overol", status: "completed" },
    ]);
    await show(<HomeScreen />);
    expect(words()).toContain("Current medications (2)");
    expect(words()).toMatch(/Levothyroxine[^•]*·  paused/);
    expect(words().match(/paused/g)).toHaveLength(1);
    expect(words()).toContain("And 1 more on the website.");
    expect(words()).not.toMatch(/Secretol|Overol/);
  });

  it("names five, and says how many more there are", async () => {
    const some = (count: number) =>
      Array.from({ length: count }, (_, n) => ({ ...medication, id: `${n}`, name: `Med ${n}.` }));
    api.listMedications.mockResolvedValue(some(7));
    await show(<HomeScreen />);
    expect(words().match(/Med \d\./g)).toHaveLength(5);
    expect(words()).toContain("And 2 more on the website.");
    await act(async () => shown.unmount());
    api.listMedications.mockResolvedValue(some(5));
    await show(<HomeScreen />);
    expect(words().match(/Med \d\./g)).toHaveLength(5);
    expect(words()).not.toMatch(/more on the website/);
  });

  it("asks again when the app comes back to the front, and keeps what it has if that fails", async () => {
    let hear = (_: string) => {};
    const stop = vi.fn();
    vi.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: typeof hear) => {
      hear = fn;
      return { remove: stop };
    }) as never);
    const comeBack = () =>
      act(async () => {
        hear("background");
        hear("active");
      });
    await show(<HomeScreen />);
    // Changed on the website meanwhile.
    api.listMedications.mockResolvedValue([{ ...medication, name: "Metformin" }]);
    await comeBack();
    expect(words()).toContain("Metformin");
    expect(words()).not.toContain("Levothyroxine");
    api.listMedications.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).toContain("Metformin");
    expect(words()).not.toContain("We couldn't load your data.");
    // An old answer that is late replaces nothing.
    let late = (_: unknown[]) => {};
    api.listMedications.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    await comeBack();
    api.listMedications.mockResolvedValue([]);
    await comeBack();
    await act(async () => late([medication]));
    expect(words()).toContain("Current medications (0)");
    await act(async () => shown.unmount());
    expect(stop).toHaveBeenCalledOnce();
  });

  it("says that there are none only when that is so", async () => {
    api.listMedications.mockResolvedValue([]);
    await show(<HomeScreen />);
    expect(words()).toContain("Current medications (0)");
    expect(words()).toContain("None yet.");
  });

  it.each(["me", "listMedications"] as const)(
    "doesn't look empty when %s fails, and can try again",
    async (call) => {
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
      api[call].mockRejectedValue(new Error("offline"));
      await show(<HomeScreen />);
      expect(words()).toContain("We couldn't load your data.");
      expect(words()).not.toMatch(EMPTY);

      // Still offline.
      await press("Try again");
      expect(words()).toContain("We couldn't load your data.");
      expect(words()).not.toMatch(EMPTY);

      api.me.mockResolvedValue(me);
      api.listMedications.mockResolvedValue([medication]);
      await press("Try again");
      expect(words()).not.toContain("We couldn't load your data.");
      expect(words()).toContain("Levothyroxine");
    },
  );

  it("doesn't say that there are no alerts, which it doesn't know", async () => {
    api.me.mockResolvedValue({ ...me, familyEnabled: true });
    await show(<HomeScreen />);
    expect(words()).toContain("You can see your alerts on the website.");
    expect(words()).not.toMatch(EMPTY);
  });
});

describe("the Family tab", () => {
  let family: ReturnType<typeof useFamilyEnabled>;
  function Tabs() {
    family = useFamilyEnabled();
    return null;
  }
  const ask = () => act(async () => family.ask());

  it("is there unless the server says that it has no family features", async () => {
    await show(<Tabs />);
    expect(family.shown).toBe(false); // not known yet
    api.me.mockRejectedValueOnce(new Error("offline"));
    await ask();
    expect(family.shown).toBe(true);
    // Asked again at the next tab, until there is an answer.
    await ask();
    expect(family.shown).toBe(false);
    await ask();
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it("is there when it has them", async () => {
    api.me.mockResolvedValue({ ...me, familyEnabled: true });
    await show(<Tabs />);
    await ask();
    expect(family.shown).toBe(true);
  });
});

it("the family screen doesn't say that there are no relatives, which it doesn't know", async () => {
  await show(<FamilyScreen />);
  expect(words().trim()).toBe("Family\nYou can see your family on the website.\nOpen the website");
  // Nor does it ask for anything about them.
  for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
});

it("the family screen opens the page on the website, with nothing about the person", async () => {
  const opened = vi.spyOn(Linking, "openURL");
  await show(<FamilyScreen />);
  await press("Open the website");
  expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/family");
});

describe("the check-in", () => {
  const answers = () => api.submitCheckIn.mock.calls[0]?.[0];

  it("saves no answer that the person did not give", async () => {
    await show(<CheckInScreen />);
    expect(words().match(/Not answered/g)).toHaveLength(4);
    // With none at all there is nothing to save.
    await press("Save check-in");
    expect(api.submitCheckIn).not.toHaveBeenCalled();
    expect(words()).toContain("Answer at least one question, or write a note.");
    await act(async () =>
      shown.root.findByType("TextInput" as never).props.onChangeText("Slept well"),
    );
    expect(words()).not.toContain("Answer at least one question");
    await press("Save check-in");
    expect(answers()).toEqual({ symptoms: [], freeText: "Slept well" });
    // And the next one starts without them.
    await press("New check-in");
    expect(shown.root.findByType("TextInput" as never).props.value).toBe("");
  });

  it("has a pain scale from 0 to 10, where 0 is an answer", async () => {
    await show(<CheckInScreen />);
    const labels = shown.root
      .findAll((node) => String(node.type) === "Pressable")
      .map((node) => node.props.accessibilityLabel as string | undefined);
    expect(labels.filter((label) => label?.startsWith("Pain: "))).toEqual([
      "Pain: 0 – No pain",
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Pain: ${n} of 10`),
      "Pain: 10 – Worst pain imaginable",
    ]);
    expect(labels.filter((label) => label?.startsWith("Energy: "))).toHaveLength(10);
    // Both ends are explained before anything is chosen.
    expect(words()).toContain("0 means no pain. 10 means the worst pain imaginable.");
    const zero = () => shown.root.findByProps({ accessibilityLabel: "Pain: 0 – No pain" });
    expect(zero().props.accessibilityState.selected).toBe(false);
    await act(async () => zero().props.onPress());
    expect(zero().props.accessibilityState.selected).toBe(true);
    expect(words()).toContain("0 – No pain");
    await press("Save check-in");
    expect(answers()).toEqual({ pain: 0, symptoms: [] });
  });

  it("lets an answer go under its question when the text is large", async () => {
    await show(<CheckInScreen />);
    const rows = shown.root.findAll(
      (node) =>
        String(node.type) === "View" &&
        (node.props.style as { justifyContent?: string })?.justifyContent === "space-between",
    );
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.props.style.flexWrap).toBe("wrap");
  });

  it("has answers that are easy to press, and says which one is chosen", async () => {
    await show(<CheckInScreen />);
    const button = (label: string) => shown.root.findByProps({ accessibilityLabel: label });
    const selected = (label: string) => button(label).props.accessibilityState.selected;
    const heightOf = (style: { height?: number; minHeight?: number }[]) =>
      Math.max(...style.map((s) => s.height ?? s.minHeight ?? 0));
    await act(async () => button("Pain: 3 of 10").props.onPress());
    expect([1, 2, 3, 4].map((n) => selected(`Pain: ${n} of 10`))).toEqual([
      false,
      false,
      true,
      false,
    ]);
    expect(heightOf(button("Pain: 3 of 10").props.style)).toBeGreaterThanOrEqual(44);
    expect(heightOf(button("headache").props.style)).toBeGreaterThanOrEqual(44);
    await act(async () => button("headache").props.onPress());
    expect(selected("headache")).toBe(true);
    expect(selected("nausea")).toBe(false);
  });

  it("saves the ones that they gave, and an answer can be taken back", async () => {
    await show(<CheckInScreen />);
    const choose = async (label: string) =>
      act(async () => shown.root.findByProps({ accessibilityLabel: label }).props.onPress());
    await choose("Pain: 3 of 10");
    await choose("Energy: 8 of 10");
    await choose("Energy: 8 of 10");
    expect(words()).toContain("3/10");
    expect(words().match(/Not answered/g)).toHaveLength(3);
    await press("Save check-in");
    expect(answers()).toEqual({ pain: 3, symptoms: [] });
  });
});
