// The emergency card: on the screen, on the phone without a connection, and behind its code.

import { t } from "@familia/copy";
import { AccessibilityInfo, BackHandler, Linking, Share, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onErrand } from "../src/lib/lock/away";
import { readCardCopy, removeCardCopy, writeCardCopy } from "../src/lib/me/card-copy";
import { followCard, KeepsCardCopy, takeTurn } from "../src/lib/me/follow-card";
import { notice } from "../src/lib/notice";
import { takeNext } from "../src/lib/say-next";
import {
  AccountLoadingScreen,
  AccountNotReadyScreen,
  AccountUnknownScreen,
} from "../src/screens/AccountScreen";
import { CallNumber } from "../src/screens/me/CallNumber";
import { EmergencyCodeScreen } from "../src/screens/me/EmergencyCodeScreen";
import { EmergencyEditScreen } from "../src/screens/me/EmergencyEditScreen";
import { EmergencyScreen } from "../src/screens/me/EmergencyScreen";
import { KeptCardOver, KeptCardScreen } from "../src/screens/me/KeptCard";
import { GuardianWaitScreen } from "../src/screens/teen/GuardianWaitScreen";
import { ICONS } from "../src/ui";
import { colors } from "../src/ui/looks";
import { Around } from "../src/ui/page";

import {
  button,
  close,
  comeBack,
  field,
  keyboard,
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
import { DETAILS, offline, refuse } from "./me";
import { alone, arrow } from "./navigation";
import * as store from "./secure-store";
import { kept } from "./secure-store";

import type { EmergencyView } from "@familia/domain";
import type { ReactElement } from "react";

const { api, session } = vi.hoisted(() => ({
  api: {
    emergencyCard: vi.fn(),
    previewEmergencyCard: vi.fn(),
    saveEmergencyCard: vi.fn(),
    keepEmergencyCard: vi.fn(),
    shownEmergencyCard: vi.fn(),
    emergencyLink: vi.fn(),
    turnOnEmergencyLink: vi.fn(),
    turnOffEmergencyLink: vi.fn(),
    startFreshAuth: vi.fn(),
    confirmFreshAuth: vi.fn(),
  },
  session: { userId: "ada" as string | null },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn(), getUserId: () => session.userId }));

const CARD: EmergencyView = {
  name: "Ada",
  birthDate: null,
  bloodType: "O+",
  allergies: [{ name: "Penicillin", reaction: "Rash", severity: "severe", status: "active" }],
  medications: [],
  conditions: [],
  contacts: [{ name: "Björk 🦉", relation: "Friend", phone: "+44 20 7946 0000" }],
  country: "GB",
  updatedAt: "2026-05-01T10:00:00.000Z",
};
const CHOICE = {
  showName: true,
  showBirthDate: false,
  bloodType: "O+",
  items: [{ kind: "allergy", id: "pen", sensitive: false }],
  contacts: CARD.contacts,
};
const candidate = (some: object) => ({
  ...{ kind: "allergy", id: "pen", name: "Penicillin", severity: "severe", status: "active" },
  ...{ isSensitive: false, createdAt: "2026-01-01T00:00:00.000Z" },
  ...some,
});
const SAVED = {
  choice: CHOICE,
  savedAt: CARD.updatedAt,
  candidates: [candidate({})],
  toCheck: { total: 0, chosen: 0 },
  bloodType: null,
  card: CARD,
};
const NONE = { ...SAVED, choice: null, savedAt: null, card: null };
const opened = vi.spyOn(Linking, "openURL");

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_ENV", "preview");
  session.userId = "ada";
  kept.clear();
  api.emergencyCard.mockResolvedValue(SAVED);
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("the number to call", () => {
  it("opens the phone's own page for the call, and says that no one reviewed the number", async () => {
    await show(<CallNumber country="GB" />);
    expect(words()).toContain("Not yet reviewed");
    await press("Call 999");
    expect(opened).toHaveBeenCalledExactlyOnceWith("tel:999");
  });

  it("is in no app for others while nobody has reviewed it", async () => {
    vi.stubEnv("EXPO_PUBLIC_ENV", "production");
    await show(<CallNumber country="GB" />);
    expect(words()).not.toContain("999");
  });

  it("is that of another country for someone who travels", async () => {
    await show(<CallNumber country="GB" />);
    await press("Another country, Country you are in: United Kingdom");
    await type("Country you are in", "germ");
    await press("Germany");
    await press("Call 112");
    expect(opened).toHaveBeenLastCalledWith("tel:112");
  });

  it("lets them type at once after Another country, and then shows the number", async () => {
    await show(<EmergencyScreen />, DETAILS);
    expect(moved.scrolledTo).toEqual([]);
    moved.placeOf = () => [400, 100];
    await press("Another country, Country you are in: United Kingdom");
    expect(moved.focused).toEqual(["Country you are in"]);
    expect(moved.scrolledTo.at(-1)).toBe(388);
    await type("Country you are in", "germ");
    // The button to call may have moved behind the header meanwhile.
    moved.placeOf = () => [80, 64];
    await press("Germany");
    expect(moved.scrolledTo.at(-1)).toBe(68);
  });

  it("covers nothing with the keyboard where it knows no number", async () => {
    await show(<CallNumber country="KE" />);
    expect(moved.focused).toEqual([]);
  });

  it("can be read where the phone can't make calls", async () => {
    opened.mockRejectedValueOnce(new Error("no phone"));
    const said = vi.spyOn(notice, "show");
    await show(<CallNumber country="GB" />);
    await press("Call 999");
    expect(said).toHaveBeenCalledWith(expect.any(String), "The number is 999.");
  });
});

/** What the page says, one text on each line. */
const lines = () => words().trim().split("\n");
/** All that is on the card, from its name to its last line. */
const cardIn = (all: string[]) => {
  const card = all.slice(all.lastIndexOf("Ada"));
  return card.slice(0, card.findIndex((one) => one.startsWith("Last updated")) + 1);
};

describe("the page in an emergency", () => {
  it("has the call first, then the country, the review and what it doesn't do", async () => {
    await show(<EmergencyScreen />, DETAILS);
    expect(lines().slice(0, 5)).toEqual([
      "Call 999",
      "Emergency number: United Kingdom",
      "Not yet reviewed by a doctor.",
      "This page tells nobody that you need help. Only a call does that.",
      "Another country",
    ]);
  });

  it("has nothing above the call but its title, also at 200 % on a small phone", async () => {
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    for (const answer of [SAVED, NONE]) {
      api.emergencyCard.mockResolvedValue(answer);
      await show(
        <Around value={{ title: "Emergency card", kind: "emergency" }}>
          <EmergencyScreen />
        </Around>,
        DETAILS,
      );
      await setPhone({ width: 360, height: 640, fontScale: 2 });
      expect(lines().slice(0, 2)).toEqual(["Emergency card", "Call 999"]);
      const first = root().findAll((node) => String(node.type) === "Pressable")[0];
      expect(first?.props.accessibilityLabel).toBe("Call 999");
      const cut = root().findAll(
        (node) => String(node.type) === "Text" && node.props.numberOfLines,
      );
      expect(cut).toEqual([]);
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    }
  });

  it("says that it knows no number, and lets them choose the country at once", async () => {
    await show(<CallNumber country={null} />);
    expect(words()).toContain(t("en", "emergency.call.noCountry"));
    await type("Country you are in", "germ");
    await press("Germany");
    expect(words()).toContain("Call 112");
  });
});

describe("the card", () => {
  it("looks the same on the page, in the preview, beside its code and without a connection", async () => {
    await show(<EmergencyScreen />, DETAILS);
    const onPage = cardIn(lines());
    expect(onPage).toEqual(expect.arrayContaining(["Penicillin", "Severe", "Rash", "O+"]));
    expect(onPage.indexOf("Allergies")).toBeLessThan(onPage.indexOf("Medications"));

    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyEditScreen />, DETAILS);
    await press("See the card");
    // But without the buttons: nobody may be called by mistake while they only check it.
    const isCall = (line: string) => line.startsWith("Call ");
    expect(onPage.filter(isCall)).toEqual(["Call Björk 🦉"]);
    expect(cardIn(lines())).toEqual(onPage.filter((line) => !isCall(line)));
    expect(words()).toContain("The page has a button to call each person too.");

    api.shownEmergencyCard.mockResolvedValue({ card: CARD });
    api.emergencyLink.mockResolvedValue({ link: null, openings: [] });
    await show(<EmergencyCodeScreen />, DETAILS);
    expect(cardIn(lines())).toEqual(onPage);

    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    api.emergencyCard.mockImplementation(offline);
    await show(<EmergencyScreen />, DETAILS);
    expect(cardIn(lines())).toEqual(onPage);
  });

  it("says the number of a person to call, for who can't see it", async () => {
    await show(<EmergencyScreen />, DETAILS);
    await press("Call Björk 🦉, +44 20 7946 0000");
    expect(opened).toHaveBeenLastCalledWith("tel:+442079460000");
  });

  it("never breaks the number of a person, with large text on a line of its own", async () => {
    await show(<EmergencyScreen />, DETAILS);
    const whole = "Friend\u00a0· +44\u00a020\u00a07946\u00a00000";
    expect(root().findAll(({ props }) => props.children === whole).length).toBeGreaterThan(0);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    const at = lines().indexOf("Friend");
    expect(lines()[at + 1]).toBe("+44 20 7946 0000");
  });

  it("shows what others see, and everything to press has a name and room", async () => {
    await show(<EmergencyScreen />, DETAILS);
    for (const text of ["Penicillin", "O+", "Björk 🦉"]) expect(words()).toContain(text);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    expect(words()).not.toMatch(/family/i);
  });

  it("says of what a clinician wrote that it is not verified, also while choosing", async () => {
    const [own] = CARD.allergies;
    const card = {
      ...CARD,
      allergies: [{ ...own, name: "Penicillin", fromClinician: true }],
      medications: [
        {
          ...{ name: "Iron", doseText: null, doseValue: null, doseUnit: null, route: null },
          ...{ frequency: null, status: "active", fromClinician: true },
        },
      ],
      conditions: [{ name: "Asthma", status: "active" }],
    };
    api.emergencyCard.mockResolvedValue({
      ...{ ...SAVED, card },
      candidates: [candidate({ fromClinician: true })],
    });
    await show(<EmergencyScreen />, DETAILS);
    expect(words().match(/written by a clinician, not verified/g)).toHaveLength(2);
    await show(<EmergencyEditScreen />, DETAILS);
    expect(words()).toMatch(/Penicillin.*written by a clinician, not verified/);
  });

  it("offers to make one, and keeps nothing on the phone by itself", async () => {
    api.emergencyCard.mockResolvedValue(NONE);
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).toContain("Make your card");
    expect(words()).not.toContain("Keep it on this phone");
    expect(kept.size).toBe(0);
  });

  it("still has the number to call when the card can't be loaded", async () => {
    api.emergencyCard.mockImplementation(offline);
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).toContain("Call 999");
    api.emergencyCard.mockResolvedValue(SAVED);
    await press("Try again");
    expect(words()).toContain("Penicillin");
  });
});

const over = (page: ReactElement) => <KeptCardOver>{page}</KeptCardOver>;
const waitLong = () => act(async () => new Promise((resolve) => setTimeout(resolve, 3100)));
/** The buttons that call the emergency number. A page has one: never none, and never two. */
const calls = () =>
  root().findAll(
    ({ type, props }) => String(type) === "Pressable" && props.accessibilityLabel === "Call 999",
  );
const pressBack = () =>
  act(async () => {
    expect((BackHandler as unknown as { press: () => boolean }).press()).toBe(true);
  });

/** Of the iPhone that the tests are, below its clock. */
const HEADER_OF_PHONE = 44;

describe("the copy that opens where nothing else can be shown", () => {
  const check = async () => null;
  const OPEN = "Open my emergency card";
  const NOT_READY = [
    ...(["needs_details", "needs_consent"] as const),
    ...(["consent_withdrawn", "restricted"] as const),
  ] as const;
  const WAYS: [string, () => Promise<void>][] = [
    [
      "while the app still asks who they are",
      async () => {
        await show(over(<AccountLoadingScreen check={check} />), DETAILS);
        await waitLong();
        await press(OPEN);
      },
    ],
    [
      "when the app starts without a connection",
      async () => {
        await show(over(<AccountUnknownScreen why="No connection." check={check} />), DETAILS);
        await press(OPEN);
      },
    ],
    ...NOT_READY.map((state): [string, () => Promise<void>] => [
      `from an account that is ${state}`,
      async () => {
        await show(over(<AccountNotReadyScreen state={state} check={check} />), DETAILS);
        await press(OPEN);
      },
    ]),
    [
      "from the page of a teen who waits for a guardian",
      async () => {
        await show(over(<GuardianWaitScreen />), {
          ...DETAILS,
          accountState: "needs_guardian",
        } as never);
        await press(OPEN);
      },
    ],
    [
      "on the page itself, without a connection",
      () =>
        show(
          <Around value={{ title: "Emergency card" }}>
            <EmergencyScreen />
          </Around>,
          DETAILS,
        ),
    ],
    [
      "on the page itself, with a bad connection",
      async () => {
        api.emergencyCard.mockImplementation(() => new Promise(() => {}));
        await show(
          <Around value={{ title: "Emergency card" }}>
            <EmergencyScreen />
          </Around>,
          DETAILS,
        );
        await waitLong();
      },
    ],
  ];

  it.each(WAYS)("has the number first, and calls it: %s", async (_, open) => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    // No request may be needed for any of it.
    for (const one of Object.values(api)) one.mockImplementation(offline);
    await open();
    expect(lines().slice(0, 5)).toEqual([
      "Emergency card",
      "Call 999",
      "Emergency number: United Kingdom",
      "Not yet reviewed by a doctor.",
      "This page tells nobody that you need help. Only a call does that.",
    ]);
    expect(calls()).toHaveLength(1);
    await press("Call 999");
    expect(opened).toHaveBeenLastCalledWith("tel:999");
    expect(words()).toContain("This is the copy on this phone.");
    expect(words()).toContain("Penicillin");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // Someone who travels has no connection there either.
    await press("Another country, Country you are in: United Kingdom");
    await type("Country you are in", "germ");
    await press("Germany");
    await press("Call 112");
    expect(opened).toHaveBeenLastCalledWith("tel:112");
  });

  it("has a way back that stays in sight, and so does the Back button of Android", async () => {
    const onClose = vi.fn();
    await show(<KeptCardScreen copy={{ owner: "ada", card: CARD }} onClose={onClose} />, DETAILS);
    // Above what scrolls, and before everything else.
    const back = root().findAll(({ type }) => String(type) === "Pressable")[0]!;
    expect(back.props.accessibilityLabel).toBe("Close the card");
    for (let up = back.parent; up; up = up.parent) expect(String(up.type)).not.toBe("ScrollView");
    await press("Close the card");
    expect(onClose).toHaveBeenCalledOnce();
    await pressBack();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("has the header of every other page: as high, with its letters", async () => {
    await show(<KeptCardScreen copy={{ owner: "ada", card: CARD }} onClose={() => {}} />, DETAILS);
    const header = root().findAll(
      ({ type, props }) =>
        String(type) === "View" && StyleSheet.flatten(props.style)?.paddingTop !== undefined,
    )[0]!;
    const { height, paddingTop } = StyleSheet.flatten(header.props.style);
    // The clock is not a part of it.
    expect(height - paddingTop).toBe(HEADER_OF_PHONE);
  });

  it("knows no number for a card without a country, and lets them choose it", async () => {
    const card = { ...CARD, country: null } as unknown as EmergencyView;
    await show(<KeptCardScreen copy={{ owner: "ada", card }} onClose={() => {}} />, DETAILS);
    expect(lines()[1]).toBe(t("en", "emergency.call.noCountry"));
    await type("Country you are in", "germ");
    await press("Germany");
    expect(button("Call 112")).toBeTruthy();
  });
});

describe("the copy on this phone", () => {
  const keepIt = async () => {
    api.keepEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyScreen />, DETAILS);
    await press("Keep it on this phone");
  };

  it("is only there after they ask, opens without a connection, and can be removed", async () => {
    await show(<EmergencyScreen />, DETAILS);
    expect(kept.size).toBe(0);
    await keepIt();
    expect(words()).toContain("A copy of your card is on this phone.");
    expect(await readCardCopy()).toEqual({ owner: "ada", card: CARD });

    api.emergencyCard.mockImplementation(offline);
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).toContain("Penicillin");
    expect(words()).toContain("This is the copy on this phone.");
    expect(words()).toContain("Call 999");

    api.emergencyCard.mockResolvedValue(SAVED);
    await show(<EmergencyScreen />, DETAILS);
    await press("Remove it from this phone");
    expect(words()).toContain("The copy is gone from this phone.");
    expect(kept.size).toBe(0);
  });

  it("says that it needs no PIN, before they keep one and afterwards", async () => {
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).toContain(t("en", "phone.lock.card.noPin"));
    await keepIt();
    expect(words()).toContain(t("en", "phone.lock.card.noPin"));
  });

  it("says it once, with one sign, and with the title of its part", async () => {
    const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    const ticks = () => root().findAll(({ props }) => props.lines === ICONS.tick).length;
    api.keepEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyScreen />, DETAILS);
    expect(moved.scrolledTo).toEqual([]);
    const before = ticks();
    await press("Keep it on this phone");
    expect(words().split("A copy of your card is on this phone.")).toHaveLength(2);
    const once = ticks() - before;
    expect(once).toBe(1);
    expect(said).toHaveBeenCalledExactlyOnceWith("A copy of your card is on this phone.");
    expect(moved.scrolledTo.length).toBeGreaterThan(0);
    // As many as when they come back later.
    await show(<EmergencyScreen />, DETAILS);
    expect(ticks() - before).toBe(once);
    expect(moved.scrolledTo).toEqual([]);
  });

  it("asks for a code first when the API wants to know that it is them", async () => {
    api.keepEmergencyCard.mockImplementationOnce(() =>
      refuse(403, { error: "fresh_auth_required", methods: ["totp"] }),
    );
    await keepIt();
    expect(kept.size).toBe(0);
    api.confirmFreshAuth.mockResolvedValue({});
    await type("Code from your authenticator app", "123456");
    await press("Confirm");
    expect(api.confirmFreshAuth).toHaveBeenCalledWith({ method: "totp", code: "123456" });
    expect((await readCardCopy())?.owner).toBe("ada");
  });

  it("follows the card, and goes when there is no card any more", async () => {
    await keepIt();
    const newer = { ...CARD, bloodType: "A+", updatedAt: "2026-06-01T10:00:00.000Z" };
    api.emergencyCard.mockResolvedValue({ ...SAVED, card: newer });
    await show(<EmergencyScreen />, DETAILS);
    expect((await readCardCopy())?.card).toEqual(newer);
    api.emergencyCard.mockResolvedValue(NONE);
    await show(<EmergencyScreen />, DETAILS);
    expect(kept.size).toBe(0);
  });

  it("is never shown to the next person, and is gone once they open their card", async () => {
    await keepIt();
    session.userId = "bob";
    await show(
      over(<AccountUnknownScreen why="No connection." check={async () => null} />),
      DETAILS,
    );
    expect(words()).not.toContain("Open my emergency card");
    expect(words()).not.toContain("Penicillin");
    await show(<EmergencyScreen />, { ...DETAILS, id: "bob" });
    expect(kept.size).toBe(0);
  });

  it("follows a changed and a deleted card without the emergency screen", async () => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    const newer = { ...CARD, allergies: [] };
    api.shownEmergencyCard.mockResolvedValue({ card: newer });
    await show(<KeepsCardCopy />, DETAILS);
    expect((await readCardCopy())?.card).toEqual(newer);
    // Nobody knows the answer: the old one stays.
    api.shownEmergencyCard.mockImplementation(offline);
    await comeBack();
    expect((await readCardCopy())?.card).toEqual(newer);
    api.shownEmergencyCard.mockResolvedValue({ card: null });
    await comeBack();
    expect(kept.size).toBe(0);
    api.shownEmergencyCard.mockClear();
    await comeBack();
    expect(api.shownEmergencyCard).not.toHaveBeenCalled();
  });

  it("goes as soon as someone else signs in, and nothing is asked for it", async () => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    session.userId = "bob";
    await show(<KeepsCardCopy />, { ...DETAILS, id: "bob" });
    expect(kept.size).toBe(0);
    expect(api.shownEmergencyCard).not.toHaveBeenCalled();
  });

  it("is not replaced by an older answer that comes late, nor brought back by one", async () => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    const newer = { ...CARD, allergies: [] };
    const late = takeTurn();
    await followCard("ada", newer);
    await followCard("ada", CARD, late);
    expect((await readCardCopy())?.card).toEqual(newer);
    await Promise.all([removeCardCopy(), followCard("ada", CARD)]);
    expect(kept.size).toBe(0);
    // Nor does an answer for someone who is gone touch the copy of the next person.
    await writeCardCopy({ owner: "bob", card: CARD }, () => true);
    session.userId = "bob";
    await followCard("ada", newer);
    expect((await readCardCopy())?.owner).toBe("bob");
  });

  it("is not said to be there when the newer card can't be kept", async () => {
    await keepIt();
    api.emergencyCard.mockResolvedValue({ ...SAVED, card: { ...CARD, bloodType: "A+" } });
    const told = vi.spyOn(notice, "show");
    const full = vi.spyOn(store, "setItemAsync").mockRejectedValue(new Error("full"));
    await show(<EmergencyScreen />, DETAILS);
    full.mockRestore();
    expect(await readCardCopy()).toBeNull();
    expect(words()).not.toContain("A copy of your card is on this phone.");
    expect(told).toHaveBeenCalledExactlyOnceWith(
      t("en", "phone.card.lost"),
      t("en", "phone.card.lostWhy"),
    );
    await press("Keep it on this phone");
    expect(words()).toContain("A copy of your card is on this phone.");
  });

  it("is shown while a bad connection keeps them waiting, until the answer comes", async () => {
    await keepIt();
    let answer: (data: object) => void = () => {};
    api.emergencyCard.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).not.toContain("Penicillin");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 3100)));
    expect(words()).toContain("Penicillin");
    expect(words()).toContain("This is the copy on this phone.");
    await act(async () => answer(SAVED));
    expect(words()).not.toContain("This is the copy on this phone.");
    expect(words()).toContain("Penicillin");
  });

  it("opens where nothing else can be shown", async () => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    await show(over(<AccountLoadingScreen check={async () => null} />), DETAILS);
    await waitLong();
    expect(words()).not.toContain("Penicillin");
    await press("Open my emergency card");
    expect(words()).toContain("Penicillin");
    await press("Close the card");
    expect(words()).not.toContain("Penicillin");
  });

  it("fits in the small parts that a phone takes, also in other alphabets", async () => {
    const name = "ペニシリン".repeat(30);
    const long = {
      ...CARD,
      allergies: Array.from({ length: 40 }, () => ({ ...CARD.allergies[0]!, name })),
    };
    await writeCardCopy({ owner: "ada", card: long }, () => true);
    expect(kept.size).toBeGreaterThan(10);
    for (const part of kept.values()) {
      expect(part.length).toBeLessThanOrEqual(2048);
      // So a character is a byte.
      expect([...part].every((one) => one.charCodeAt(0) < 128)).toBe(true);
    }
    expect((await readCardCopy())?.card).toEqual(long);
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    expect((await readCardCopy())?.card).toEqual(CARD);
    await removeCardCopy();
    expect(kept.size).toBe(0);
  });

  it("is not written, or not left there, when they sign out meanwhile", async () => {
    const copy = { owner: "ada", card: CARD };
    await expect(writeCardCopy(copy, () => false)).rejects.toThrow();
    let asked = 0;
    await expect(writeCardCopy(copy, () => ++asked < 2)).rejects.toThrow();
    expect(kept.size).toBe(0);
    // A removal right after a write waits for it.
    await Promise.all([writeCardCopy(copy, () => true), removeCardCopy()]);
    expect(kept.size).toBe(0);
  });

  it("is no card if a part of it is missing", async () => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    kept.set("familia.card.0", "half");
    expect(await readCardCopy()).toBeNull();
  });
});

describe("what the page says beside the card", () => {
  it("why it is only the copy, above it, and that it tries again", async () => {
    await writeCardCopy({ owner: "ada", card: CARD }, () => true);
    api.emergencyCard.mockImplementation(offline);
    await show(<EmergencyScreen />, DETAILS);
    const before = () => words().split("This is the copy on this phone.")[0];
    expect(before()).toContain("Try again");
    // The card stays there while it asks again, although that takes no three seconds yet.
    let answer: (data: object) => void = () => {};
    api.emergencyCard.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await press("Try again");
    expect(before()).toContain("Still loading your card.");
    expect(before()).not.toContain("Try again");
    expect(words()).toContain("Penicillin");
    await act(async () => answer(SAVED));
    expect(words()).not.toContain("This is the copy on this phone.");
    expect(words()).toContain("Anyone who opens your card sees this.");
  });

  it("where to add a record that came later: at the records, with its list open", async () => {
    const go = vi.spyOn(alone, "navigate");
    const later = { createdAt: "2026-05-02T10:00:00.000Z" };
    const iron = candidate({ id: "iron", kind: "medication", name: "Iron", ...later });
    const secret = candidate({
      ...{ id: "s", kind: "condition", name: "Secretol", isSensitive: true },
      ...later,
    });
    api.emergencyCard.mockResolvedValue({ ...SAVED, candidates: [candidate({}), iron, secret] });
    await show(<EmergencyScreen />, DETAILS);
    // Which kind, but not which one: others may see the page.
    expect(words()).toContain(
      "You added one medication after you saved your card. It is not on the card.",
    );
    expect(words()).not.toContain("Iron");
    expect(words()).not.toContain("Secretol");
    await press("Change the card");
    // Not a word about the sensitive one.
    expect(go).toHaveBeenLastCalledWith("EmergencyEdit", { added: ["medication"] });
    go.mockRestore();

    await show(<EmergencyEditScreen />, DETAILS);
    expect(words()).not.toContain("Iron");
    expect(moved.scrolledTo).toEqual([]);
    await show(<EmergencyEditScreen route={{ params: { added: ["medication"] } }} />, DETAILS);
    expect(words()).toContain("Iron · Severe\nNew\n");
    expect(words().match(/^New$/gm)).toHaveLength(1);
    // Also once it is chosen: it is still not on the card that is saved.
    await press("Medications: Iron · Severe, New");
    expect(words()).toContain("Iron · Severe\nNew\n");
    expect(moved.scrolledTo.length).toBeGreaterThan(0);
  });

  it("how many of each kind came later", async () => {
    const later = (id: string, kind: string) =>
      candidate({ id, kind, name: id, createdAt: "2026-05-02T10:00:00.000Z" });
    const some = [later("a", "medication"), later("b", "allergy"), later("c", "medication")];
    api.emergencyCard.mockResolvedValue({ ...SAVED, candidates: [candidate({}), ...some] });
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).toContain(
      "You added one allergy and 2 medications after you saved your card. They are not on the card.",
    );
    api.emergencyCard.mockResolvedValue({
      ...SAVED,
      candidates: [candidate({}), ...some, later("d", "condition")],
    });
    await show(<EmergencyScreen />, DETAILS);
    expect(words()).toContain("You added one allergy, 2 medications and one condition after");
  });

  it("no sentence around a country whose name needs another word", async () => {
    await show(<CallNumber country="KE" />);
    expect(lines()[0]).toBe(
      "Kenya: we don't know the emergency number there. Ask someone near you.",
    );
  });
});

describe("changing the card", () => {
  it("has no button to call in the preview, but says that the page has one", async () => {
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyEditScreen />, DETAILS);
    await press("See the card");
    expect(() => button("Call 999")).toThrow();
    expect(words()).toContain(
      "The page also shows your country, United Kingdom, and a button to call 999.",
    );
    expect(words()).toContain("Not yet reviewed by a doctor.");
    vi.stubEnv("EXPO_PUBLIC_ENV", "production");
    await show(<EmergencyEditScreen />, DETAILS);
    await press("See the card");
    expect(words()).toContain("We don't know the emergency number there.");
    expect(words()).not.toContain("999");
  });

  it("says in the preview that the page shows no number without a country", async () => {
    // Also for one that the app doesn't know.
    for (const country of [null, "XX"]) {
      api.previewEmergencyCard.mockResolvedValue({ card: { ...CARD, country } });
      await show(<EmergencyEditScreen />, DETAILS);
      await press("See the card");
      expect(words()).toContain(
        "We don't know your country. The page shows no emergency number until the reader chooses a country.",
      );
      // Of the number. The person on the card does have one.
      expect(words()).not.toMatch(/a button to call \d/);
    }
  });

  it("goes to the question about a sensitive record, and has no other button for it", async () => {
    const secret = candidate({ id: "s", name: "Secretol", isSensitive: true });
    api.emergencyCard.mockResolvedValue({ ...SAVED, candidates: [candidate({}), secret] });
    await show(<EmergencyEditScreen />, DETAILS);
    await press("Show the list");
    moved.y = 700;
    await press("Add Secretol to the card");
    expect(moved.scrolledTo.at(-1)).toBe(688);
    expect(() => button("See the card")).toThrow();
    await press("Leave it out");
    expect(button("See the card")).toBeTruthy();
    // Leaving the app covers the question too, and the page can be used again.
    await press("Add Secretol to the card");
    expect(() => button("See the card")).toThrow();
    await comeBack();
    expect(words()).not.toContain("Secretol");
    expect(button("See the card")).toBeTruthy();
    await press("Show the list");
    expect(words()).not.toContain("Put this on your card?");
  });

  it("begins the preview at its top, with a title of its own", async () => {
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyEditScreen />, DETAILS);
    expect(lines()[0]).toBe("What is on your card");
    moved.scrolledTo = [];
    await press("See the card");
    expect(moved.scrolledTo).toEqual([0]);
    expect(lines().slice(0, 2)).toEqual([
      "Check your card",
      "A stranger sees exactly this. Nothing is saved yet.",
    ]);
    await press("Change something");
    expect(moved.scrolledTo).toEqual([0, 0]);
    expect(lines()[0]).toBe("What is on your card");
  });

  it("covers the sensitive list again once they leave the app", async () => {
    const secret = candidate({ id: "s", name: "Secretol", isSensitive: true });
    api.emergencyCard.mockResolvedValue({ ...SAVED, candidates: [candidate({}), secret] });
    await show(<EmergencyEditScreen />, DETAILS);
    await press("Show the list");
    expect(words()).toContain("Secretol");
    await comeBack();
    expect(words()).not.toContain("Secretol");
  });

  it("does not say that the card was not saved when nobody knows", async () => {
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    api.saveEmergencyCard.mockImplementation(offline);
    await show(<EmergencyEditScreen />, DETAILS);
    await press("See the card");
    await press("Save the card");
    expect(words()).toContain(t("en", "form.unsure"));
    expect(words()).not.toContain(t("en", "emergency.saveFailed"));
    api.saveEmergencyCard.mockImplementation(() => refuse(400));
    await press("Save the card");
    expect(words()).toContain(t("en", "emergency.saveFailed"));
  });

  it("stays with the choices, and says why, if the preview can't be loaded", async () => {
    api.previewEmergencyCard.mockImplementation(offline);
    await show(<EmergencyEditScreen />, DETAILS);
    await press("See the card");
    expect(lines()[0]).toBe("What is on your card");
    expect(lines().at(-2)).toMatch(/connection|couldn't/i);
  });

  it("shows it as others see it, and saves it only from there", async () => {
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    api.saveEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyEditScreen />, DETAILS);
    await press("Add a person");
    await press("See the card");
    // Above the button it says whose name is missing, and the page goes there.
    expect(words()).toContain("Person 2, Name: Write their name.");
    expect(moved.focused.at(-1)).toBe("Person 2, Name");
    expect(api.previewEmergencyCard).not.toHaveBeenCalled();
    await press("Remove person 2");
    await press("See the card");
    expect(api.saveEmergencyCard).not.toHaveBeenCalled();
    // The Back button of Android goes to the choices, and not away.
    await act(async () => {
      expect((BackHandler as unknown as { press: () => boolean }).press()).toBe(true);
    });
    expect(words()).toContain("See the card");
    await press("See the card");
    // And so does the arrow.
    await act(async () => arrow());
    expect(words()).toContain("See the card");
    await press("See the card");
    await press("Save the card");
    expect(api.saveEmergencyCard).toHaveBeenCalledExactlyOnceWith({
      choice: CHOICE,
      since: SAVED.savedAt,
    });
    // For the page that they come back to, at its top.
    expect(takeNext()).toBe("Your card is saved.");
  });

  it("shows whose name it asks for, once a person is added", async () => {
    await show(<EmergencyEditScreen />, DETAILS);
    // The card of the person, and the field in it below the title.
    moved.placeOf = ({ onFocus }) => (onFocus ? [560, 90] : [500, 400]);
    const page = root().find(({ type }) => String(type) === "ScrollView").props;
    await act(async () => {
      page.onLayout({ nativeEvent: { layout: { height: 700 } } });
    });
    await press("Add a person");
    expect(moved.focused.at(-1)).toBe("Person 2, Name");
    expect(moved.scrolledTo.at(-1)).toBe(488);
  });

  it("says what a phone number needs, with a sign, and not twice while they type", async () => {
    await show(<EmergencyEditScreen />, DETAILS);
    const whole = /Write the whole phone number, such as \+1 555 010 0133\./g;
    await type("Phone number", "");
    await press("See the card");
    expect(words()).toContain("Person 1, Phone number: Write their phone number.");
    await type("Phone number", "12");
    await press("See the card");
    expect(words().match(whole)).toHaveLength(2);
    const signs = () => root().findAll(({ props }) => props.lines === ICONS.wrong).length;
    const both = signs();
    await keyboard("there");
    // Only below the field.
    expect(words().match(whole)).toHaveLength(1);
    expect(signs()).toBeLessThan(both);
    await keyboard("gone");
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(words()).toContain("Look at: Person 1, Phone number");
    expect(words().match(whole)).toHaveLength(1);
  });

  it("keeps what two fields of a person say before it is drawn again", async () => {
    await show(<EmergencyEditScreen />, DETAILS);
    await typeAtOnce(["Name", "Ada"], ["Phone number", "+44 20 7946 0001"]);
    expect([field("Name").props.value, field("Phone number").props.value]).toEqual([
      "Ada",
      "+44 20 7946 0001",
    ]);
  });

  it("says whose field it is once there are several people", async () => {
    await show(<EmergencyEditScreen />, DETAILS);
    expect(field("Name").props.value).toBe("Björk 🦉");
    await press("Add a person");
    const names = root()
      .findAll((node) => String(node.type) === "TextInput")
      .map(({ props }) => String(props.accessibilityLabel));
    expect(new Set(names).size).toBe(6);
    expect(names.slice(3)).toEqual([
      "Person 2, Name",
      "Person 2, Who they are to you (optional)",
      "Person 2, Phone number",
    ]);
  });

  it("names a sensitive record only after they ask, and asks again before it is on it", async () => {
    const secret = candidate({ id: "s", name: "Secretol", isSensitive: true });
    api.emergencyCard.mockResolvedValue({ ...SAVED, candidates: [candidate({}), secret] });
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyEditScreen />, DETAILS);
    expect(words()).not.toContain("Secretol");
    await press("Show the list");
    await press("Add Secretol to the card");
    expect(words()).toContain("Put this on your card?");
    await press("Add to the card");
    await press("See the card");
    expect(api.previewEmergencyCard.mock.lastCall?.[0].items).toContainEqual({
      ...{ kind: "allergy", id: "s", sensitive: true },
    });
  });

  it("is not saved over a card that was changed elsewhere", async () => {
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    api.saveEmergencyCard.mockImplementation(() => refuse(409, { error: "changed_since" }));
    await show(<EmergencyEditScreen />, DETAILS);
    await press("See the card");
    await press("Save the card");
    expect(words()).not.toContain("Save the card");
    await press("Load it again");
    expect(words()).toContain("See the card");
  });
});

describe("a choice for an older card", () => {
  it("is not saved over a newer one, and the screen says that the card changed", async () => {
    const secret = { kind: "allergy", id: "s", sensitive: true };
    const candidates = [candidate({}), candidate({ id: "s", name: "Secretol", isSensitive: true })];
    const before = { ...SAVED, candidates, choice: { ...CHOICE, items: [secret] } };
    api.emergencyCard.mockResolvedValue(before);
    api.previewEmergencyCard.mockResolvedValue({ card: CARD });
    api.saveEmergencyCard.mockResolvedValue({ card: CARD });
    await show(<EmergencyEditScreen />, DETAILS);
    await press("Add a person");
    await press("Remove person 2");
    await press("Add a person");
    expect(words()).not.toContain(t("en", "phone.changedElsewhere"));

    // They take the sensitive one off the card on the website, and come back.
    const savedAt = "2026-06-01T10:00:00.000Z";
    api.emergencyCard.mockResolvedValue({ ...before, choice: CHOICE, savedAt });
    await comeBack();
    expect(words()).toContain(t("en", "phone.changedElsewhere"));
    await press("See the card");
    expect(api.previewEmergencyCard).toHaveBeenCalledExactlyOnceWith(CHOICE);
    await press("Save the card");
    expect(api.saveEmergencyCard).toHaveBeenCalledExactlyOnceWith({
      choice: CHOICE,
      since: savedAt,
    });
  });
});

describe("the code", () => {
  const off = { link: null, openings: [] };
  const on = { link: { createdAt: CARD.updatedAt }, openings: [CARD.updatedAt] };
  const url = "https://www.example.com/e#made-up";
  const UNSURE = t("en", "phone.help.code.unsure");
  beforeEach(() => {
    api.shownEmergencyCard.mockResolvedValue({ card: CARD });
    api.emergencyLink.mockResolvedValue(off);
    api.turnOnEmergencyLink.mockImplementation(async () => {
      api.emergencyLink.mockResolvedValue(on);
      return { url };
    });
  });

  it("is made, shown once and sent, and turned off", async () => {
    // They choose someone in another app. The lock may not take the link away meanwhile.
    const shared = vi.spyOn(Share, "share").mockImplementation(async () => {
      expect(onErrand()).toBe(true);
      return { action: "sharedAction" };
    });
    await show(<EmergencyCodeScreen />, DETAILS);
    await press("Turn the code on");
    expect(words()).toContain(url);
    await press("Send or save the link");
    expect(shared).toHaveBeenCalledWith({ message: url });
    expect(words()).not.toContain(t("en", "phone.card.shareFailed"));
    expect(onErrand()).toBe(false);
    // It can't be shown again.
    await show(<EmergencyCodeScreen />, DETAILS);
    expect(words()).not.toContain(url);
    await press("Turn the code off");
    expect(api.turnOffEmergencyLink).not.toHaveBeenCalled();
    api.emergencyLink.mockResolvedValue(off);
    api.turnOffEmergencyLink.mockResolvedValue({});
    await press("Turn the code off");
    expect(api.turnOffEmergencyLink).toHaveBeenCalledOnce();
  });

  it("goes to what it says, also if they pressed far below it", async () => {
    api.turnOffEmergencyLink.mockResolvedValue({});
    await show(<EmergencyCodeScreen />, DETAILS);
    expect(moved.scrolledTo).toEqual([]);
    moved.y = 300;
    await press("Turn the code on");
    expect(moved.scrolledTo.at(-1)).toBe(288);
    moved.scrolledTo = [];
    await press("Turn the code off");
    await press("Turn the code off");
    expect(moved.scrolledTo.at(-1)).toBe(288);
  });

  it("has white around it and is never smaller than 240, also with large text", async () => {
    await show(<EmergencyCodeScreen />, DETAILS);
    await press("Turn the code on");
    for (const fontScale of [1, 2]) {
      await setPhone({ width: 360, height: 640, fontScale });
      const code = root().find(
        ({ type, props }) => String(type) === "View" && props.accessibilityRole === "image",
      );
      expect(code.props.accessibilityLabel).toBe(t("en", "emergency.code.label"));
      expect(code.props.style.padding).toBe(24);
      expect(code.props.style.minWidth - 2 * 24).toBeGreaterThanOrEqual(240);
      expect(code.props.style.backgroundColor).toBe("#FFFFFF");
    }
  });

  it("is not said to be still on, nor off, when nobody knows", async () => {
    api.emergencyLink.mockResolvedValue(on);
    api.turnOffEmergencyLink.mockImplementation(offline);
    await show(<EmergencyCodeScreen />, DETAILS);
    await press("Turn the code off");
    await press("Turn the code off");
    expect(words()).toContain("We don't know if that worked.");
    expect(words()).not.toContain(t("en", "emergency.code.turnedOff"));
    // Nobody knows, so it is not red, and nobody can keep on what may be off.
    const why = root().findAll(
      ({ type, props }) => String(type) === "Text" && props.children === UNSURE,
    );
    expect(why.length).toBeGreaterThan(0);
    for (const { props } of why) {
      expect(StyleSheet.flatten(props.style).color).not.toBe(colors.alarm);
    }
    expect(() => button("Keep it on")).toThrow();
    // Nor below the question, on the page itself.
    await press("Not now");
    expect(words()).toContain(UNSURE);
    expect(words()).not.toContain("The code is on");
    // Once the API says that it is off, so does the page.
    api.emergencyLink.mockResolvedValue(off);
    await comeBack();
    expect(words()).not.toContain(UNSURE);
    expect(words()).toContain(t("en", "emergency.code.off"));
  });

  it("is said to be off after a lost answer if the API then says so", async () => {
    const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    api.emergencyLink.mockResolvedValue(on);
    api.turnOffEmergencyLink.mockImplementation(async () => {
      api.emergencyLink.mockResolvedValue(off);
      return offline();
    });
    await show(<EmergencyCodeScreen />, DETAILS);
    await press("Turn the code off");
    await press("Turn the code off");
    expect(words()).toContain(t("en", "emergency.code.turnedOff"));
    expect(words()).not.toContain(UNSURE);
    expect(said).toHaveBeenCalledWith(t("en", "emergency.code.turnedOff"));
    expect(said).not.toHaveBeenCalledWith(UNSURE);
  });

  it("is not said to be off when nobody knows whether it was turned on", async () => {
    api.turnOnEmergencyLink.mockImplementation(offline);
    await show(<EmergencyCodeScreen />, DETAILS);
    expect(words()).toContain(t("en", "emergency.code.off"));
    // It asks again, also if that says nothing new: the request may still be on its way.
    for (const answer of [async () => off, offline]) {
      api.emergencyLink.mockClear();
      api.emergencyLink.mockImplementation(answer);
      await press("Turn the code on");
      expect(api.emergencyLink).toHaveBeenCalledOnce();
      expect(words()).toContain(UNSURE);
      expect(words()).not.toContain(t("en", "emergency.code.off"));
    }
    // It was on after all, but the code itself was in the lost answer.
    api.emergencyLink.mockResolvedValue(on);
    await comeBack();
    expect(words()).not.toContain(UNSURE);
    expect(words()).toContain("The code has been on since");
    api.turnOnEmergencyLink.mockImplementation(() => refuse(400));
    await press("Make a new code");
    await press("Make a new code");
    expect(words()).toContain(t("en", "emergency.code.failed"));
  });

  it("shows no old code when nobody knows whether there is a new one", async () => {
    await show(<EmergencyCodeScreen />, DETAILS);
    await press("Turn the code on");
    expect(words()).toContain(url);
    api.turnOnEmergencyLink.mockImplementation(offline);
    await press("Make a new code");
    await press("Make a new code");
    await press("Not now");
    expect(words()).toContain(UNSURE);
    expect(words()).not.toContain(url);
    expect(words()).not.toContain("The code is on");
    // The next one works, but its answer is lost: there is a new one, which nobody has seen.
    const newer = { link: { createdAt: "2026-06-01T10:00:00.000Z" }, openings: [] };
    api.turnOnEmergencyLink.mockImplementation(async () => {
      api.emergencyLink.mockResolvedValue(newer);
      return offline();
    });
    await press("Make a new code");
    await press("Make a new code");
    expect(words()).toContain(t("en", "phone.help.code.missed"));
    expect(words()).not.toContain(UNSURE);
    expect(words()).not.toContain(url);
  });

  it("says above the code how to keep it, and has the address below the button", async () => {
    await show(<EmergencyCodeScreen />, DETAILS);
    await press("Turn the code on");
    const all = lines();
    const at = (text: string) => all.findIndex((one) => one.includes(text));
    expect(at("Save it now")).toBeGreaterThan(0);
    expect(at("Take a screenshot now")).toBe(at("Save it now") + 1);
    expect(at("Send or save the link")).toBeGreaterThan(at("Take a screenshot now"));
    expect(at(url)).toBeGreaterThan(at("Send or save the link"));
    // Above the code itself: both are on one screenshot.
    const page = JSON.stringify(
      root()
        .findAll(
          ({ type, props }) =>
            (String(type) === "View" && props.accessibilityRole === "image") ||
            (String(type) === "Text" &&
              props.children === "Take a screenshot now to keep the code."),
        )
        .map(({ type }) => String(type)),
    );
    expect(page).toBe('["Text","View"]');
  });

  it("is shown, or said to be off, also if the page can't load that again", async () => {
    await show(<EmergencyCodeScreen />, DETAILS);
    api.emergencyLink.mockImplementation(offline);
    api.turnOnEmergencyLink.mockResolvedValue({ url, createdAt: CARD.updatedAt });
    await press("Turn the code on");
    expect(words()).toContain(url);
    api.turnOffEmergencyLink.mockResolvedValue({});
    await press("Turn the code off");
    await press("Turn the code off");
    expect(words()).toContain(t("en", "emergency.code.turnedOff"));
    expect(words()).not.toContain("The code is on");
    expect(button("Turn the code on")).toBeTruthy();
  });

  it("needs a card first", async () => {
    api.shownEmergencyCard.mockResolvedValue({ card: null });
    await show(<EmergencyCodeScreen />, DETAILS);
    expect(words()).toContain("Make your card");
    expect(words()).not.toContain("Turn the code on");
  });

  it("says so if that can't be loaded", async () => {
    api.emergencyLink.mockImplementation(offline);
    await show(<EmergencyCodeScreen />, DETAILS);
    expect(words()).toContain("Try again");
  });
});
