import { t } from "@familia/copy";
import { BackHandler, Linking, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notice } from "../src/lib/notice";
import { MainNavigator } from "../src/navigation/MainNavigator";
import { FamilyScreen } from "../src/screens/FamilyScreen";
import { HomeScreen } from "../src/screens/HomeScreen";
import { MeScreen } from "../src/screens/PlaceScreens";
import { Fade } from "../src/ui";
import { colors } from "../src/ui/looks";

import {
  moved,
  button,
  close,
  comeBack,
  keyboard,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  words,
  around,
} from "./helpers";
import { alone } from "./navigation";

const { api, signOut } = vi.hoisted(() => ({
  api: {
    listConditions: vi.fn(),
    listMedications: vi.fn(),
    listAllergies: vi.fn(),
    listImmunizations: vi.fn(),
    listVisits: vi.fn(),
    listLabResults: vi.fn(),
    getHealthProfile: vi.fn(),
    getMedicationDay: vi.fn(),
    pregnancyOnHome: async () => null,
    getCycleSettings: async () => ({ on: false, showOnHome: false }),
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
  api.getHealthProfile.mockResolvedValue({ answers: {}, familyHistory: [] });
  api.getMedicationDay.mockResolvedValue({ now: "", doses: [], medications: [] });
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
    // Not even when the visit is, because it is a sensitive one.
    expect(words()).toContain(t("en", "home.nextVisit.sensitive"));
    expect(words()).not.toMatch(/Secretol|2999|highly/i);
  });

  it("doesn't say of a record that it is so now, if nobody said that", async () => {
    api.listAllergies.mockResolvedValue([record("active"), record("unknown")]);
    await show(<HomeScreen />);
    expect(words()).toContain("Allergies\n2 on your list");
  });

  it.each([5, 9, 12, 18, 23])(
    "has the emergency card in reach wherever the page is, below the clock (%s o'clock)",
    async (hour) => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 1, hour, 30) });
      const go = vi.spyOn(alone, "navigate");
      await show(<HomeScreen />);
      const page = root().findByType("ScrollView" as never);
      for (const fontScale of [1, 2]) {
        await setPhone({ width: 360, fontScale });
        for (const y of [0, 8, 14, 40, 200, 413, 5000, 0]) {
          act(() => page.props.onScroll({ nativeEvent: { contentOffset: { y } } }));
          const help = button("Emergency card");
          // It doesn't move with the page, and nothing around it hides it or stops a press.
          let top = 0;
          for (let at = help.parent; at; at = at.parent) {
            expect(at).not.toBe(page);
            if (typeof at.type !== "string") continue;
            const style = StyleSheet.flatten(at.props.style) as Record<string, unknown>;
            expect(at.props.pointerEvents).toBeUndefined();
            expect(style.opacity).toBeUndefined();
            top += Number(style.top ?? 0);
          }
          // 47 is the bar with the clock and the battery.
          expect(top).toBe(47 + 8);
          // Over the page nothing shines through it, and its edge is seen on a dark sky.
          const look = StyleSheet.flatten(help.props.style({ pressed: false }));
          expect(look).toMatchObject(
            y <= 8
              ? { backgroundColor: colors.overPicture }
              : { backgroundColor: colors.act, borderColor: colors.page },
          );
          expect(around(help).width).toBe(48);
        }
      }
      await press("Emergency card");
      expect(go).toHaveBeenCalledWith("Emergency", undefined);
      vi.useRealTimers();
    },
  );

  it("keeps the clock of the phone readable while the page moves", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 1, 12) });
    await show(<HomeScreen />);
    // High enough for all of the sky.
    await setPhone({ height: 932 });
    const all = (type: string) => root().findAllByType(type as never);
    const sky = all("View").find(({ props }) => props.onLayout && props.style[1]?.backgroundColor);
    act(() => sky?.props.onLayout({ nativeEvent: { layout: { height: 460 } } }));
    const look = (y: number) => {
      act(() => all("ScrollView")[0]?.props.onScroll({ nativeEvent: { contentOffset: { y } } }));
      const [ground] = root().findAllByType(Fade);
      return [all("StatusBar")[0]?.props.style, ground?.props.color, ground?.props.fades];
    };
    expect(look(0)).toEqual(["dark", undefined, undefined]);
    // The hill at the back is pale by day, and here it is still behind the clock.
    expect(look(150)).toEqual(["dark", undefined, undefined]);
    expect(look(180)).toEqual(["dark", undefined, undefined]);
    expect(look(199)).toEqual(["dark", undefined, undefined]);
    expect(look(200)).toEqual(["light", "#17474f", 12]);
    // Where the sky ends below the clock, a dark fade would be a smudge on the white page.
    expect(look(400)).toEqual(["light", "#17474f", 12]);
    expect(look(401)).toEqual(["light", "#17474f", 0]);
    expect(look(412)).toEqual(["light", "#17474f", 0]);
    expect(look(413)).toEqual(["dark", "#FFFFFF", 12]);
    expect(look(0)).toEqual(["dark", undefined, undefined]);
    vi.useRealTimers();
  });

  it("has one short line below Medication in Add, with no word alone below it", async () => {
    await show(<MainNavigator />);
    await press("Add");
    expect(button("Medication, Prescribed or not")).toBeTruthy();
    expect(t("en", "phone.home.medication.add")).toBe("Prescribed or\u00a0not");
    expect(words()).not.toContain("What you take, also");
    // All tiles of a line are as high as the highest one.
    const tile = button("Condition");
    expect(StyleSheet.flatten(tile.props.style({ pressed: false }))).toMatchObject({ flexGrow: 1 });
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
      familyHistory: [],
    });
    await show(<HomeScreen />);
    expect(words()).toContain("Allergies\nNone that you know of");
    expect(words()).toContain("Medications\nNothing yet");
  });

  it("doesn't look empty when something can't be loaded, and can try again", async () => {
    api.listAllergies.mockRejectedValue(new Error("offline"));
    await show(<HomeScreen />);
    expect(words()).toContain("We couldn't load your health records.");
    expect(words()).not.toMatch(/Nothing yet|None/);
    // Still offline.
    await press("Try again");
    expect(words()).toContain("We couldn't load your health records.");
    api.listAllergies.mockResolvedValue([record("active")]);
    await press("Try again");
    expect(words()).not.toContain("We couldn't load your health records.");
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
    expect(words()).not.toContain("We couldn't load your health records.");
  });
});

describe("Me", () => {
  it("says so if the server doesn't know of the sign-out, and nothing if it does", async () => {
    const said = vi.spyOn(notice, "show");
    await show(<MeScreen />);
    let done = (_: boolean) => {};
    signOut.mockReturnValue(new Promise<boolean>((resolve) => (done = resolve)));
    await press("Sign out");
    // It takes a moment, and can't be tapped twice.
    expect(button("Signing out…").props.disabled).toBe(true);
    await act(async () => done(true));
    expect(said).not.toHaveBeenCalled();
    signOut.mockResolvedValue(false);
    await press("Sign out");
    expect(said).toHaveBeenCalledWith(
      "You're signed out on this phone",
      expect.stringMatching(/may still be in your list of devices/),
    );
  });
});

describe("the places at the bottom", () => {
  const tabs = () =>
    root()
      .findAll(
        (node) => String(node.type) === "Pressable" && node.props.accessibilityRole === "tab",
      )
      .map((node) => String(node.props.accessibilityLabel).split(",")[0]);
  const back = async () => {
    let handled = false;
    await act(async () => {
      handled = (BackHandler as unknown as { press: () => boolean }).press();
    });
    return handled;
  };

  it("are the five of the website, and Family only if the server has it", async () => {
    await show(<MainNavigator />);
    expect(tabs()).toEqual(["Home", "Records", "Add", "Me"]);
    expect(words()).not.toMatch(/family/i);
    for (const tab of ["Records", "Add", "Me"]) {
      await press(tab);
      expect(words()).not.toMatch(/family/i);
    }
    await show(<MainNavigator />, { familyEnabled: true });
    expect(tabs()).toEqual(["Home", "Records", "Add", "Family", "Me"]);
    await press("Family, Connect with relatives, and send each other family alerts.");
    expect(words()).toContain("Being in one shares no health records.");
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

describe("the bar with the places", () => {
  const bar = () => root().find(({ props }) => props.accessibilityRole === "tablist");
  const isBar = () => root().findAll(({ props }) => props.accessibilityRole === "tablist").length;
  const lower = () => {
    const page = root().findAll((node) => String(node.type) === "ScrollView")[0];
    return StyleSheet.flatten(page?.props.contentContainerStyle).paddingBottom as number;
  };

  it("floats, and the page can be moved out from under it", async () => {
    await show(<MainNavigator />);
    expect(StyleSheet.flatten(bar().parent?.props.style)).toMatchObject({ position: "absolute" });
    expect(lower()).toBeGreaterThanOrEqual(64 + 8 + 24);
  });

  it("is flat with large text or on a low screen, and takes room of its own", async () => {
    await show(<MainNavigator />);
    for (const phone of [{ fontScale: 2 }, { width: 800, height: 400 }]) {
      await setPhone(phone);
      expect(StyleSheet.flatten(bar().props.style)).not.toHaveProperty("position");
      expect(lower()).toBeLessThan(64);
    }
  });

  it("has words of one size, which all have room", async () => {
    await show(<MainNavigator />, { familyEnabled: true });
    // As wide as "Records" is in SemiBold, in parts of its size: measured in the font.
    const longest = 4;
    for (const [width, fontScale, room] of [
      [360, 2, 360 / 5],
      [320, 2, 320 / 5],
      [360, 1.25, (360 - 24 - 18) / 5],
      [360, 1, (360 - 24 - 18) / 5],
    ] as const) {
      await setPhone({ width, height: 740, fontScale });
      const mosts = bar()
        .findAll((node) => String(node.type) === "Text")
        .map(({ props }) => props.maxFontSizeMultiplier as number);
      expect(mosts).toHaveLength(5);
      expect(new Set(mosts).size).toBe(1);
      const grown = Math.min(fontScale, mosts[0] ?? 0);
      expect(grown).toBeGreaterThanOrEqual(1);
      expect(longest * 13 * grown).toBeLessThan(room);
    }
  });

  it("goes away while they type", async () => {
    await show(<MainNavigator />);
    await keyboard("there");
    expect(isBar()).toBe(0);
    await keyboard("gone");
    expect(isBar()).toBeGreaterThan(0);
  });

  it("says where they are", async () => {
    await show(<MainNavigator />);
    await press("Records");
    const selected = root()
      .findAll(
        (node) => String(node.type) === "Pressable" && node.props.accessibilityRole === "tab",
      )
      .filter(({ props }) => props.accessibilityState.selected)
      .map(({ props }) => props.accessibilityLabel);
    expect(selected).toEqual(["Records, tab, 2 of 4"]);
  });
});

describe("the header", () => {
  const header = () =>
    root()
      .findAll((node) => String(node.type) === "HeaderBar")
      .map(({ props }) => props.title);
  const scrollTo = (y: number) =>
    act(async () => {
      const pages = root().findAll((node) => String(node.type) === "ScrollView");
      pages.at(-1)?.props.onScroll({ nativeEvent: { contentOffset: { y } } });
    });
  /** The page has drawn its title there. */
  const titleAt = (y: number) =>
    act(async () => {
      moved.y = y;
      const pages = root().findAll((node) => String(node.type) === "ScrollView");
      pages.at(-1)?.props.onContentSizeChange();
    });

  it("has no title until the one of the page is gone, and then the one of the route", async () => {
    await show(<MainNavigator />);
    await press("Records");
    await press("Allergies");
    expect(words().split("Allergies")).toHaveLength(2);
    expect(header()).toEqual([""]);
    await titleAt(60);
    await scrollTo(100);
    expect(header()).toEqual(["Allergies"]);
    await scrollTo(0);
    expect(header()).toEqual([""]);
  });
});

describe("Records, Add and Me", () => {
  it("say how much is in a list, and only the name until that is known", async () => {
    api.listConditions.mockResolvedValue([record("active")]);
    await show(<MainNavigator />);
    await press("Records");
    expect(button("Conditions, 1 now")).toBeTruthy();
    for (const title of ["Health records", "Every day", "People and papers"]) {
      expect(words()).toContain(title);
    }
    api.listConditions.mockRejectedValue(new Error("offline"));
    await show(<MainNavigator />);
    await press("Records");
    expect(button("Conditions").props.accessibilityLabel).toBe("Conditions");
    // Else no number could be read as nothing in the list.
    expect(words()).toContain("We couldn't load how many there are.");
    api.listConditions.mockResolvedValue([record("active")]);
    await press("Try again");
    expect(button("Conditions, 1 now")).toBeTruthy();
    expect(words()).not.toContain("We couldn't load how many there are.");
  });

  it("load the lists once for all of them", async () => {
    await show(<MainNavigator />);
    for (const place of ["Records", "Add", "Me", "Home"]) await press(place);
    expect(api.listConditions).toHaveBeenCalledOnce();
    expect(api.getHealthProfile).toHaveBeenCalledOnce();
  });

  it("Me has their name once, and the emergency card first", async () => {
    await show(<MeScreen />, { lastName: "Lovelace" } as never);
    expect(words().trim()).toMatch(/^Ada Lovelace\nada@example\.com\nEmergency card\n/);
    expect(button("Open: Emergency card")).toBeTruthy();
  });

  it("can be read at 200 % on a small phone", async () => {
    await show(<MainNavigator />, { familyEnabled: true });
    await setPhone({ width: 360, height: 740, fontScale: 2 });
    for (const place of ["Records", "Add", "Family", "Me"]) await press(place);
    const cut = root()
      .findAll((node) => String(node.type) === "Text" && node.props.numberOfLines)
      // The words of the bar get smaller, and are not cut.
      .filter(({ props }) => !props.adjustsFontSizeToFit);
    expect(cut).toEqual([]);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

it("the family screen doesn't say that there are no relatives, which it doesn't know", async () => {
  await show(<FamilyScreen />);
  expect(words().trim()).toBe(`Family\n${t("en", "family.intro")}\nOpen on the website`);
  // Nor does it ask for anything about them.
  for (const call of Object.values(api)) {
    if (vi.isMockFunction(call)) expect(call).not.toHaveBeenCalled();
  }
  await press("Open on the website");
  expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/family");
});
