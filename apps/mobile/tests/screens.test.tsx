import { t } from "@familia/copy";
import { Alert, BackHandler, Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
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
    api.listMedications.mockResolvedValue([record("stopped"), record("paused")]);
    api.listImmunizations.mockResolvedValue([record("completed"), record("not_done")]);
    api.listVisits.mockResolvedValue([{ ...record("planned"), startTime: "2999-01-01T09:00Z" }]);
    api.listLabResults.mockResolvedValue([record("final")]);
    await show(<HomeScreen />);
    expect(words()).toMatch(
      /Conditions\n1 now\nMedications\n1 now\nAllergies\nNothing yet\nVaccines\n1 on your list\nVisits\n1 coming up\nLab results\n1 on your list/,
    );
    expect(words()).not.toMatch(/Secretol|sensitive/i);
  });

  it("doesn't say of a record that it is so now, if nobody said that", async () => {
    api.listAllergies.mockResolvedValue([record("active"), record("unknown")]);
    await show(<HomeScreen />);
    expect(words()).toContain("Allergies\n2 on your list");
  });

  it("keeps the clock of the phone readable while the page moves", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 1, 12) });
    await show(<HomeScreen />);
    const all = (type: string) => root().findAllByType(type as never);
    const sky = all("View").find(({ props }) => props.onLayout && props.style[1]?.backgroundColor);
    act(() => sky?.props.onLayout({ nativeEvent: { layout: { height: 460 } } }));
    const look = (y: number) => {
      act(() => all("ScrollView")[0]?.props.onScroll({ nativeEvent: { contentOffset: { y } } }));
      const strip = all("View").find(({ props }) => props.pointerEvents === "none");
      return [all("StatusBar")[0]?.props.style, strip?.props.style[1].backgroundColor];
    };
    expect(look(0)).toEqual(["dark", undefined]);
    expect(look(150)).toEqual(["light", undefined]);
    expect(look(200)).toEqual(["light", "#17474f"]);
    expect(look(413)).toEqual(["dark", "#FFFFFF"]);
    expect(look(0)).toEqual(["dark", undefined]);
    vi.useRealTimers();
  });

  it("tells a teen what their parent or guardian can open", async () => {
    await show(<HomeScreen />);
    expect(words()).not.toContain("guardian");
    await close();
    const birthYear = new Date().getUTCFullYear() - 15;
    await show(<HomeScreen />, { dateOfBirth: `${birthYear}-01-01` });
    expect(words()).toContain("Your parent or guardian can open your emergency card.");
  });

  it("says who can see their records, and nothing about families if there are none", async () => {
    await show(<HomeScreen />, { familyEnabled: true });
    expect(words()).toContain(t("en", "home.intro"));
    const dateOfBirth = `${new Date().getUTCFullYear() - 15}-01-01`;
    await show(<HomeScreen />, { familyEnabled: false });
    expect(words()).toContain(t("en", "home.intro.noFamily"));
    expect(words()).not.toMatch(/famil|shar(e|ing)/i);
    await show(<HomeScreen />, { familyEnabled: false, dateOfBirth });
    expect(words()).toContain(t("en", "teen.home.intro.noFamily"));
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
    await press(`Doctor packet, ${t("en", "records.packet.about")}, On the website`);
    expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/packet");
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
