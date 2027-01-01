// The page where a person turns on what widgets show.

import { t } from "@familia/copy";
import { AccessibilityInfo, Platform } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { entriesOf, features } from "../src/features";
import { forget, refresh } from "../src/lib/glance/keep";
import { GlanceScreen } from "../src/screens/glance/GlanceScreen";

import { newPhone, phone } from "./glance-module";
import {
  button,
  close,
  press,
  pressablesWithoutNameOrRoom,
  setPhone,
  show,
  words,
} from "./helpers";
import { alone } from "./navigation";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
const { api } = vi.hoisted(() => ({
  api: { getComingDoses: vi.fn(), listCheckIns: vi.fn(), shownEmergencyCard: vi.fn() },
}));
vi.mock("../src/lib/api", () => ({
  api,
  getUserId: () => "ada",
  onSaved: () => () => {},
  signOut: vi.fn(),
}));

const DOSE = "Next dose";
const CHECK_IN = "Check-in";
const CARD = "Emergency card";
const SIRI = t("en", "phone.out.siri.log");
const isOn = (label: string) => button(label).props.accessibilityState.checked;
const there = { country: "GB", updatedAt: "2026-12-28T10:00:00.000Z", allergies: [] };

beforeEach(async () => {
  newPhone();
  await forget("signedOut");
  api.getComingDoses.mockResolvedValue({ now: "2027-01-04T10:00", hasTimes: false, doses: [] });
  api.listCheckIns.mockResolvedValue([]);
  api.shownEmergencyCard.mockResolvedValue({ card: there, hasSensitiveAllergy: false });
});
afterEach(async () => {
  await close();
  Object.assign(Platform, { OS: "ios", Version: 26 });
  vi.restoreAllMocks();
});

type Features = { entriesOf: typeof entriesOf };
describe("the row that leads to it", () => {
  const placesIn = ({ entriesOf }: Features) =>
    (["home", "records", "add", "me"] as const).filter((place) =>
      entriesOf(place)
        .flat()
        .some(({ key }) => key === "glance"),
    );

  it("is in Me, and nowhere else", () => {
    expect(features.some(({ route }) => route === "Glance")).toBe(true);
    expect(placesIn({ entriesOf })).toEqual(["me"]);
  });

  it("isn't there in a build without the part that the widgets read from", async () => {
    vi.resetModules();
    vi.doMock("../modules/glance", async (original) => ({
      ...(await original<object>()),
      canKeep: false,
    }));
    try {
      expect(placesIn(await import("../src/features"))).toEqual([]);
    } finally {
      vi.doUnmock("../modules/glance");
      vi.resetModules();
    }
  });
});

describe("the switches", () => {
  it("are all off, and it says who can read what is turned on", async () => {
    await show(<GlanceScreen />);
    expect([DOSE, CHECK_IN, CARD].map(isOn)).toEqual([false, false, false]);
    expect(words()).toContain(t("en", "phone.out.whoSees"));
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("are turned on and off, and stay so", async () => {
    await show(<GlanceScreen />);
    await press(DOSE);
    expect([DOSE, CHECK_IN, CARD].map(isOn)).toEqual([true, false, false]);
    expect(phone.files.get("glance")).toContain("nextDose");
    await show(<GlanceScreen />);
    expect(isOn(DOSE)).toBe(true);
    await press(DOSE);
    expect(isOn(DOSE)).toBe(false);
    expect(phone.files.get("glance")).not.toContain("nextDose");
  });

  it("say it if there is nothing to show yet", async () => {
    api.getComingDoses.mockRejectedValue(new TypeError("Network failed"));
    await show(<GlanceScreen />);
    await press(DOSE);
    expect(isOn(DOSE)).toBe(true);
    expect(words()).toContain(t("en", "phone.out.notYet"));
    api.getComingDoses.mockResolvedValue({ now: "2027-01-04T10:00", hasTimes: false, doses: [] });
    await act(async () => refresh());
    expect(words()).not.toContain(t("en", "phone.out.notYet"));
  });

  it("stay on, with words about it, if something may still show", async () => {
    await show(<GlanceScreen />);
    await press(CARD);
    phone.fails.set("write glance", "noRoom").set("remove glance", "failed");
    await press(CARD);
    expect(isOn(CARD)).toBe(true);
    expect(words()).toContain(t("en", "phone.out.notOff"));
  });

  it("say aloud what went wrong, which a screen reader doesn't notice by itself", async () => {
    const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    await show(<GlanceScreen />);
    await press(CARD);
    expect(said).not.toHaveBeenCalled();
    phone.fails.set("write glance", "noRoom").set("remove glance", "failed");
    await press(CARD);
    expect(said.mock.calls).toEqual([[t("en", "phone.out.notOff")]]);
    phone.fails.clear();

    said.mockClear();
    api.getComingDoses.mockRejectedValue(new TypeError("Network failed"));
    await press(DOSE);
    expect(said.mock.calls).toEqual([[t("en", "phone.out.notYet")]]);
  });

  it("are not shown as off if the phone can't tell", async () => {
    phone.fails.set("read", "locked");
    await show(<GlanceScreen />);
    expect(words()).toContain(t("en", "phone.out.loadFailed"));
    expect(() => button(DOSE)).toThrow();
    phone.fails.clear();
    await press(t("en", "page.tryAgain"));
    expect(isOn(DOSE)).toBe(false);
  });
});

it("without a card, its switch can't be pressed, and there is a way to make one", async () => {
  api.shownEmergencyCard.mockResolvedValue({ card: null, hasSensitiveAllergy: false });
  const go = vi.spyOn(alone, "navigate");
  await show(<GlanceScreen />);
  expect(button(CARD).props.disabled).toBe(true);
  expect(words()).toContain(t("en", "phone.out.card.makeFirst"));
  await press(t("en", "emergency.make"));
  expect(go).toHaveBeenCalledWith("EmergencyEdit", undefined);
});

describe("Siri", () => {
  it("has a switch of its own, off at first, and says what can be said", async () => {
    await show(<GlanceScreen />);
    expect(isOn(SIRI)).toBe(false);
    for (const key of [
      "phone.out.siri.log.about",
      "phone.out.siri.say.dose",
      "phone.out.siri.say.checkIn",
      "phone.out.siri.say.card",
    ] as const) {
      expect(words()).toContain(t("en", key));
    }
  });

  it("gets its times only while it is on, and the widgets learn nothing from it", async () => {
    await show(<GlanceScreen />);
    await press(DOSE);
    expect(phone.files.has("doses")).toBe(false);
    await press(DOSE);
    await press(SIRI);
    expect([DOSE, CHECK_IN, CARD, SIRI].map(isOn)).toEqual([false, false, false, true]);
    expect(phone.files.has("doses")).toBe(true);
    expect(phone.files.get("glance")).not.toContain("nextDose");
    await press(SIRI);
    expect(isOn(SIRI)).toBe(false);
    expect(phone.files.has("doses")).toBe(false);
  });

  it("stays on, with words about it, if its times could not be removed", async () => {
    await show(<GlanceScreen />);
    await press(SIRI);
    phone.fails.set("remove doses", "failed");
    await press(SIRI);
    expect(isOn(SIRI)).toBe(true);
    expect(words()).toContain(t("en", "phone.out.notOff"));
  });
});

it("an old iPhone has Siri but no switches for widgets, and is told why", async () => {
  Object.assign(Platform, { Version: "16.7.1" });
  await show(<GlanceScreen />);
  await press(SIRI);
  expect(isOn(SIRI)).toBe(true);
  expect(words()).toContain(t("en", "phone.out.needsNewer"));
  expect(() => button(DOSE)).toThrow();
  expect(words()).toContain(t("en", "phone.out.emergency.about"));
});

it("an Android phone has its own words, and none about a watch", async () => {
  Object.assign(Platform, { OS: "android", Version: 36 });
  await show(<GlanceScreen />);
  for (const key of [
    "phone.out.home.android",
    "phone.out.whoSees.android",
    "phone.out.stays.android",
    "phone.out.lost.about.android",
    "phone.out.emergency.about.android",
  ] as const) {
    expect(words()).toContain(t("en", key));
  }
  expect(words()).not.toMatch(/watch|iPhone|lock screen|siri/i);
});

it("everything has room and a name with very large text", async () => {
  await setPhone({ fontScale: 3.1 });
  await show(<GlanceScreen />);
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
});
