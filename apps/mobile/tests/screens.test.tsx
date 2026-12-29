import { FamiliaClient } from "@familia/sdk";
import { Alert, BackHandler, Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { CheckInScreen } from "../src/screens/CheckInScreen";
import { FamilyScreen } from "../src/screens/FamilyScreen";
import { HomeScreen } from "../src/screens/HomeScreen";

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

const { api, signOut } = vi.hoisted(() => ({
  api: {
    listConditions: vi.fn(),
    listMedications: vi.fn(),
    listAllergies: vi.fn(),
    listImmunizations: vi.fn(),
    listVisits: vi.fn(),
    listLabResults: vi.fn(),
    getHealthProfile: vi.fn(),
    submitCheckIn: vi.fn(),
    updateCheckIn: vi.fn(),
  },
  signOut: vi.fn(),
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { supportEmail: "help@example.com" } } },
}));
vi.mock("../src/lib/api", () => ({ api, setSession: vi.fn(), signOut }));

const LISTS = [
  api.listConditions,
  api.listMedications,
  api.listAllergies,
  api.listImmunizations,
  api.listVisits,
  api.listLabResults,
];
const record = (status: string, name = "Secretol") => ({
  id: name,
  name,
  status,
  source: "manual",
  sensitivity: "highly_sensitive",
});
const opened = vi.spyOn(Linking, "openURL");

beforeEach(() => {
  for (const list of LISTS) list.mockResolvedValue([]);
  api.getHealthProfile.mockResolvedValue({ answers: {} });
  api.submitCheckIn.mockResolvedValue({});
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

describe("the home screen", () => {
  it("greets them, and offers the check-in", async () => {
    await show(<HomeScreen />);
    expect(words()).toContain("Hello, Ada");
    expect(words()).toContain("How are you today?");
    expect(button("Start a check-in")).toBeTruthy();
  });

  it("only counts the records, because others can see it", async () => {
    api.listConditions.mockResolvedValue([record("active"), record("resolved")]);
    api.listMedications.mockResolvedValue([record("unknown"), record("paused")]);
    api.listImmunizations.mockResolvedValue([record("completed"), record("not_done")]);
    api.listVisits.mockResolvedValue([{ ...record("planned"), startTime: "2999-01-01T09:00Z" }]);
    api.listLabResults.mockResolvedValue([record("final")]);
    await show(<HomeScreen />);
    expect(words()).toMatch(
      /Conditions\n1 now\nOn the website\nMedications\n2 now\n.*\nAllergies\nNothing yet\n.*\nVaccines\n1 on your list\n.*\nVisits\n1 coming up\n.*\nLab results\n1 on your list/,
    );
    expect(words()).not.toMatch(/Secretol|sensitive/i);
  });

  it("keeps a name that is written from the right apart, without hidden marks", async () => {
    await show(<HomeScreen />, { firstName: "\u202Eעדה" });
    expect(words()).toContain("Hello, \u2068עדה\u2069");
    expect(words()).not.toContain("\u202E");
  });

  it("says that they have none only if they told us so", async () => {
    api.getHealthProfile.mockResolvedValue({
      answers: { noAllergies: { state: "answered", value: true, at: "2026-01-01" } },
    });
    await show(<HomeScreen />);
    expect(words()).toContain("Allergies\nNone that you know of");
    expect(words()).toContain("Medications\nNothing yet");
  });

  it("doesn't look empty when something can't be loaded, and can try again", async () => {
    api.listAllergies.mockRejectedValue(new Error("offline"));
    await show(<HomeScreen />);
    expect(words()).toContain("We couldn't load your data.");
    expect(words()).not.toMatch(/Nothing yet|None/);
    // Still offline.
    await press("Try again");
    expect(words()).toContain("We couldn't load your data.");
    api.listAllergies.mockResolvedValue([record("active")]);
    await press("Try again");
    expect(words()).not.toContain("We couldn't load your data.");
    expect(words()).toContain("Allergies\n1 now");
  });

  it("asks again when they come back, and keeps what it has if that fails", async () => {
    await show(<HomeScreen />);
    api.listMedications.mockResolvedValue([record("active")]);
    await comeBack();
    expect(words()).toContain("Medications\n1 now");
    api.listMedications.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).toContain("Medications\n1 now");
    expect(words()).not.toContain("We couldn't load your data.");
  });

  it("says so if the server doesn't know of the sign-out, and nothing if it does", async () => {
    const said = vi.spyOn(Alert, "alert");
    await show(<HomeScreen />);
    let done = (_: boolean) => {};
    signOut.mockReturnValue(new Promise<boolean>((resolve) => (done = resolve)));
    await press("Sign out");
    // It takes a moment, and can't be tapped twice.
    expect(button("Signing out…").props.disabled).toBe(true);
    await act(async () => done(true));
    expect(said).not.toHaveBeenCalled();
    signOut.mockResolvedValue(false);
    await press("Sign out");
    expect(said).toHaveBeenCalledWith("Sign out", expect.stringMatching(/"Signed-in devices"/));
  });
});

describe("the places at the bottom", () => {
  const tabs = () =>
    root()
      .findAll((node) => node.props.accessibilityRole === "tab" && String(node.type) !== "Tab")
      .map((node) => String(node.props.children));
  const back = async () => {
    let handled = false;
    await act(async () => {
      handled = (BackHandler as unknown as { press: () => boolean }).press();
    });
    return handled;
  };

  it("are the five of the website, and Family only if the server has it", async () => {
    await show(<MainNavigator />);
    expect(new Set(tabs())).toEqual(new Set(["Home", "Records", "Add", "Me"]));
    expect(words()).not.toMatch(/family/i);
    for (const tab of ["Records", "Add", "Me"]) {
      await press(tab);
      expect(words()).not.toMatch(/family/i);
    }
    await show(<MainNavigator />, { familyEnabled: true });
    expect(new Set(tabs())).toEqual(new Set(["Home", "Records", "Add", "Family", "Me"]));
    await press("Open Family, Connect with relatives, and send each other family alerts.");
    expect(words()).toContain("You can see your family on the website.");
  });

  it("list every area, and open the website for one that is not on the phone", async () => {
    await show(<MainNavigator />);
    await press("Records");
    expect(words()).toContain("What you've written down and uploaded.");
    await press("Medications, What you take now, and what you took before, On the website");
    expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/records/medications");
    await press("Me");
    expect(words()).toContain("Activity log");
    expect(words()).toContain("help@example.com");
    expect(button("Sign out")).toBeTruthy();
  });

  it("the Back button of Android leaves a screen, then goes Home, then out of the app", async () => {
    await show(<MainNavigator />);
    await press("Add");
    await press("Check-in, How you feel today");
    expect(words()).toContain("Leave out what you don't want to answer.");
    expect(opened).not.toHaveBeenCalled();
    expect(await back()).toBe(true);
    expect(words()).toContain("What do you want to add?");
    expect(await back()).toBe(true);
    expect(words()).toContain("Hello, Ada");
    expect(await back()).toBe(false);
  });

  it("Home counts again after something was added on another screen", async () => {
    await show(<MainNavigator />);
    await press("Start a check-in");
    api.listAllergies.mockResolvedValue([record("active")]);
    await comeBack();
    await back();
    await act(async () => {});
    expect(words()).toContain("Allergies\n1 now");
  });

  it("everything to press has a name, a role and enough room", async () => {
    await show(<MainNavigator />, { familyEnabled: true });
    for (const place of ["Records", "Add", "Family", "Me"]) await press(place);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

it("the family screen doesn't say that there are no relatives, which it doesn't know", async () => {
  await show(<FamilyScreen />);
  expect(words().trim()).toBe("Family\nYou can see your family on the website.\nOpen the website");
  // Nor does it ask for anything about them.
  for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
  await press("Open the website");
  expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/family");
});

describe("the check-in", () => {
  /** Without what tells the API that a repeat is one. */
  const answers = () => {
    const { draftId: _id, draftTry: _try, ...said } = api.submitCheckIn.mock.calls[0]?.[0] ?? {};
    return said;
  };

  it("saves no answer that the person did not give", async () => {
    await show(<CheckInScreen />);
    expect(words().match(/Not answered/g)).toHaveLength(4);
    // With none at all there is nothing to save.
    await press("Save check-in");
    expect(api.submitCheckIn).not.toHaveBeenCalled();
    expect(words()).toContain("Answer at least one question, or write a note.");
    await act(async () =>
      root()
        .findByType("TextInput" as never)
        .props.onChangeText("Slept well"),
    );
    expect(words()).not.toContain("Answer at least one question");
    await press("Save check-in");
    expect(answers()).toEqual({ symptoms: [], freeText: "Slept well" });
    // And the next one starts without them.
    await press("New check-in");
    expect(root().findByType("TextInput" as never).props.value).toBe("");
  });

  it("has a pain scale from 0 to 10, where 0 is an answer", async () => {
    await show(<CheckInScreen />);
    const labels = root()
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
    const zero = () => root().findByProps({ accessibilityLabel: "Pain: 0 – No pain" });
    expect(zero().props.accessibilityState.selected).toBe(false);
    await act(async () => zero().props.onPress());
    expect(zero().props.accessibilityState.selected).toBe(true);
    expect(words()).toContain("0 – No pain");
    await press("Save check-in");
    expect(answers()).toEqual({ pain: 0, symptoms: [] });
  });

  it("lets an answer go under its question when the text is large", async () => {
    await show(<CheckInScreen />);
    const rows = root().findAll(
      (node) =>
        String(node.type) === "View" &&
        (node.props.style as { justifyContent?: string })?.justifyContent === "space-between",
    );
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.props.style.flexWrap).toBe("wrap");
  });

  it("has answers that are easy to press, and says which one is chosen", async () => {
    await show(<CheckInScreen />);
    const button = (label: string) => root().findByProps({ accessibilityLabel: label });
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
    expect(heightOf(button("Headache").props.style)).toBeGreaterThanOrEqual(44);
    await act(async () => button("Headache").props.onPress());
    expect(selected("Headache")).toBe(true);
    expect(selected("Nausea")).toBe(false);
  });

  it("keeps the answers if it can't be saved, and sends them under the same ID again", async () => {
    await show(<CheckInScreen />);
    await act(async () =>
      root().findByProps({ accessibilityLabel: "Pain: 3 of 10" }).props.onPress(),
    );
    api.submitCheckIn.mockRejectedValueOnce(new Error("offline"));
    await press("Save check-in");
    expect(words()).toContain("We don't know if your check-in was saved. You can save it again.");
    expect(words()).toContain("3/10");
    await press("Save check-in");
    expect(words()).toContain("Your check-in is saved.");
    const [first, second] = api.submitCheckIn.mock.calls.map(([sent]) => sent);
    expect(second).toEqual({ ...first, draftTry: 2 });
  });

  describe("whose answer was lost", () => {
    const at = (day: number, hour: number, minute: number) =>
      vi.setSystemTime(new Date(2026, 11, day, hour, minute));
    beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
    afterEach(() => vi.useRealTimers());
    const sentIds = () => api.submitCheckIn.mock.calls.map(([sent]) => sent.draftId);
    async function loseFirst() {
      at(28, 23, 50);
      await show(<CheckInScreen />);
      await press("Pain: 3 of 10");
      api.submitCheckIn.mockRejectedValueOnce(new Error("offline"));
      await press("Save check-in");
    }

    it("is corrected by other answers a few minutes later", async () => {
      await loseFirst();
      at(28, 23, 55);
      await press("Pain: 4 of 10");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(1);
    });

    it("stays as it is when they answer again after midnight", async () => {
      await loseFirst();
      at(29, 0, 20);
      await press("Pain: 4 of 10");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(2);
      expect(api.submitCheckIn.mock.lastCall?.[0].draftTry).toBe(1);
    });

    it("is the same one after midnight with the same answers, in whatever order", async () => {
      await loseFirst();
      at(29, 0, 20);
      await press("Energy: 5 of 10");
      await press("Pain: 3 of 10");
      await press("Pain: 3 of 10");
      await press("Energy: 5 of 10");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(1);
    });

    it("is over once they take back every answer", async () => {
      await loseFirst();
      await press("Pain: 3 of 10");
      await press("Pain: 4 of 10");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(2);
    });
  });

  it("can change the saved one if that was corrected on the website", async () => {
    const refused = new FamiliaClient({
      baseUrl: "http://api.example.com",
      retry: 0,
      fetch: async () => Response.json({ error: "already_saved", id: "one" }, { status: 409 }),
    });
    api.submitCheckIn.mockImplementationOnce(() => refused.submitCheckIn({}));
    await show(<CheckInScreen />);
    await press("Pain: 3 of 10");
    await press("Save check-in");
    expect(words()).toContain("The first one is saved already");
    api.updateCheckIn.mockResolvedValue({});
    await press("Change that one");
    const nothing = { physical: null, mental: null, energy: null, freeText: null };
    expect(api.updateCheckIn.mock.calls).toEqual([["one", { ...nothing, pain: 3, symptoms: [] }]]);
    expect(words()).toContain("Your check-in is saved.");
  });

  it("saves the ones that they gave, and an answer can be taken back", async () => {
    await show(<CheckInScreen />);
    const choose = async (label: string) =>
      act(async () => root().findByProps({ accessibilityLabel: label }).props.onPress());
    await choose("Pain: 3 of 10");
    await choose("Energy: 8 of 10");
    await choose("Energy: 8 of 10");
    expect(words()).toContain("3/10");
    expect(words().match(/Not answered/g)).toHaveLength(3);
    await press("Save check-in");
    expect(answers()).toEqual({ pain: 3, symptoms: [] });
  });
});
