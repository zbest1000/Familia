// What someone can change about the lock in Me, and what sends them away from the app for a moment.

import { t } from "@familia/copy";
import { Share, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../src/lib/api";
import { onErrand } from "../src/lib/lock/away";
import { useLock } from "../src/lib/lock/lock";
import { nativeHealth as onAndroid } from "../src/lib/native-health.android";
import { nativeHealth as onIphone } from "../src/lib/native-health.ios";
import { notice } from "../src/lib/notice";
import { ask } from "../src/lib/reminders/phone";
import { MainNavigator } from "../src/navigation/MainNavigator";
import { pick, type Way } from "../src/records/picked";

import { button, goTo, press, pressablesWithoutNameOrRoom, root, words } from "./helpers";
import { AuthenticationType, kinds } from "./local-authentication";
import { wait as later } from "./lock-module";
import { begin, closeApp, end, openApp, said } from "./lock-page";
import { phone as notifications } from "./notifications";
import { faces, kept, setItemAsync } from "./secure-store";
import { enter, PIN, unlock } from "./unlock";

const { during } = vi.hoisted(() => ({ during: { isErrand: [] as boolean[], look: () => {} } }));
vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
// The stand-in of both pickers is one file.
vi.mock("expo-image-picker", () => ({
  getDocumentAsync: async () => (during.look(), { assets: null }),
  requestCameraPermissionsAsync: async () => (during.look(), { granted: true }),
  launchCameraAsync: async () => (during.look(), { assets: null }),
  launchImageLibraryAsync: async () => (during.look(), { assets: null }),
}));
vi.mock("@kingstinct/react-native-healthkit", () => ({
  AuthorizationRequestStatus: {},
  CategoryValueSleepAnalysis: { inBed: 0, awake: 2 },
  requestAuthorization: async () => (during.look(), true),
}));
vi.mock("react-native-health-connect", () => ({
  SdkAvailabilityStatus: {},
  initialize: async () => true,
  requestPermission: async () => (during.look(), []),
}));

const NEW = "582904";
const CHANGE = t("en", "phone.lock.me.change");
const SWITCH = t("en", "phone.lock.me.faceId");
const NOW = t("en", "phone.lock.me.grace.now");
const FAILED = t("en", "phone.lock.me.failed");
const ASKS = t("en", "phone.lock.title");
const TITLE = t("en", "phone.lock.me.title");

const settle = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
/** Me, and there the page about signing in. Without a connection. */
async function openPage(): Promise<void> {
  await openApp(<MainNavigator />);
  await unlock(root());
  await press(t("en", "nav.me"));
  const [row] = root().findAll(
    ({ type, props }) =>
      String(type) === "Pressable" &&
      String(props.accessibilityLabel).startsWith(t("en", "me.security")),
  );
  // The row says that the PIN is there.
  expect(row?.props.accessibilityLabel).toContain(t("en", "phone.lock.me.about"));
  await act(async () => row?.props.onPress());
  await settle();
  expect(words()).toContain(TITLE);
}
const isOn = (label: string) => button(label).props.accessibilityState.checked;
const isChosen = (label: string) => {
  const { checked, selected } = root()
    .findAll(({ type }) => String(type) === "Pressable")
    .find(({ props }) => String(props.accessibilityLabel).includes(label))?.props
    .accessibilityState ?? { checked: null };
  return checked ?? selected;
};
const choose = async (label: string) => {
  const chip = root()
    .findAll(({ type }) => String(type) === "Pressable")
    .find(({ props }) => String(props.accessibilityLabel).includes(label));
  await act(async () => chip?.props.onPress());
  await settle();
};
const awayFor = async (ms: number) => {
  await goTo("background");
  later(ms);
  await goTo("active");
};

beforeEach(async () => {
  during.isErrand = [];
  during.look = () => void during.isErrand.push(onErrand());
  kinds.list = [AuthenticationType.FACIAL_RECOGNITION];
  await begin();
});
afterEach(end);

describe("the part about opening the app", () => {
  it("is there without a connection, above the second step", async () => {
    await openPage();
    expect(words()).toContain(CHANGE);
    expect(words()).toContain(t("en", "phone.lock.who.faceId"));
    expect(isOn(SWITCH)).toBe(false);
    expect(isChosen(t("en", "phone.lock.me.grace.one"))).toBe(true);
    // It tries again by itself before it says so.
    await settle(1500);
    expect(words().indexOf(TITLE)).toBeLessThan(words().indexOf(t("en", "secondStep.loadFailed")));
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("says how to get a quick way if the phone has none", async () => {
    faces.isThere = false;
    await openPage();
    expect(() => button(SWITCH)).toThrow();
    expect(words()).toContain(t("en", "phone.lock.me.noQuick"));
  });

  it("isn't there while codes are shown", async () => {
    vi.spyOn(api, "secondStepStatus").mockResolvedValue({
      ...{ on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null },
    });
    vi.spyOn(api, "setUpSecondStep").mockResolvedValue({
      ...{ setupId: "s", secret: "ABCD", uri: "otpauth://x", recoveryCodes: ["AAAA-BBBB"] },
    });
    await openPage();
    await press(t("en", "secondStep.setUp"));
    expect(words()).toContain("AAAA-BBBB");
    expect(words()).not.toContain(TITLE);
    // They go to another app for the code, and the codes are nowhere else.
    expect(onErrand()).toBe(true);
    await awayFor(299_000);
    expect(words()).toContain("AAAA-BBBB");
    await awayFor(300_000);
    expect(words()).toContain(ASKS);
    expect(onErrand()).toBe(false);
  });
});

describe("when it asks again", () => {
  it("counts at once, and after the app was closed", async () => {
    await openPage();
    await choose(NOW);
    expect(isChosen(NOW)).toBe(true);
    await awayFor(0);
    expect(words()).toContain(ASKS);
    await closeApp();
    await openPage();
    expect(isChosen(NOW)).toBe(true);
  });

  it("stays as it was if the phone can't keep it, and says so", async () => {
    await openPage();
    setItemAsync.mockRejectedValueOnce(new Error("the phone is full"));
    await choose(NOW);
    expect(words()).toContain(FAILED);
    expect(said).toContain(FAILED);
    expect(isChosen(t("en", "phone.lock.me.grace.one"))).toBe(true);
    await choose(NOW);
    expect(words()).not.toContain(FAILED);
  });
});

describe("a longer time until it asks", () => {
  const FIVE = t("en", "phone.lock.me.grace.five");

  it("needs the PIN, as it makes the lock weaker", async () => {
    await openPage();
    await choose(FIVE);
    expect(words()).toContain(ASKS);
    await enter(root(), NEW);
    expect(words()).toContain(t("en", "phone.lock.wrong"));
    expect(kept.get("familia.lock.grace")).not.toBe("300000");
    await enter(root());
    await settle();
    expect(words()).toContain(TITLE);
    expect(isChosen(FIVE)).toBe(true);
    await awayFor(299_999);
    expect(words()).toContain(TITLE);
  });

  it("stays as it was if the phone can't keep it, and says so", async () => {
    await openPage();
    await choose(FIVE);
    setItemAsync.mockImplementation(async (key, value) => {
      if (key === "familia.lock.grace") throw new Error("the phone is full");
      kept.set(key, value);
    });
    await enter(root());
    setItemAsync.mockReset();
    expect(words()).toContain(FAILED);
    expect(kept.get("familia.lock.grace")).not.toBe("300000");
  });
});

describe("the quick way", () => {
  it("needs the PIN to go on, and nothing to go off", async () => {
    await openPage();
    await press(SWITCH);
    expect(words()).toContain(ASKS);
    await enter(root(), NEW);
    expect(words()).toContain(t("en", "phone.lock.wrong"));
    expect(kept.has("familia.lock.quick")).toBe(false);
    await enter(root());
    await settle();
    expect(words()).toContain(TITLE);
    expect(isOn(SWITCH)).toBe(true);
    expect(kept.has("familia.lock.quick")).toBe(true);

    await press(SWITCH);
    await settle();
    expect(isOn(SWITCH)).toBe(false);
    expect(kept.has("familia.lock.quick")).toBe(false);
  });

  it("stays off if the phone or the person says no", async () => {
    await openPage();
    await press(SWITCH);
    faces.says = "cancelled";
    await enter(root());
    await settle();
    expect(words()).toContain(t("en", "phone.lock.offer.failed"));
    expect(kept.has("familia.lock.quick")).toBe(false);
    expect(kept.get("familia.lock.pin")).toContain('"quick":null');
  });
});

describe("changing the PIN", () => {
  it("needs the old one, takes a new one twice, and says so at the end", async () => {
    await openPage();
    await press(CHANGE);
    expect(words()).toContain(t("en", "phone.lock.change.old"));
    expect(button(t("en", "phone.lock.forgot"))).toBeTruthy();
    await enter(root());
    expect(words()).toContain(t("en", "phone.lock.change.new"));
    await enter(root(), "123456");
    expect(words()).toContain(t("en", "phone.lock.weak.run"));
    await enter(root(), PIN);
    expect(words()).toContain(t("en", "phone.lock.change.same"));
    await enter(root(), NEW);
    expect(words()).toContain(t("en", "phone.lock.again"));
    await enter(root(), NEW);
    await settle();
    expect(words()).toContain(TITLE);
    expect(words()).toContain(t("en", "phone.lock.change.done"));

    await closeApp();
    await openApp(<MainNavigator />);
    await enter(root());
    expect(words()).toContain(t("en", "phone.lock.wrong"));
    await enter(root(), NEW);
    expect(words()).not.toContain(ASKS);
  });

  it("keeps the keys in their place from step to step, also where nothing is below them", async () => {
    await openPage();
    await press(CHANGE);
    const room = () =>
      StyleSheet.flatten(root().findByProps({ testID: "below-keys" }).props.style).minHeight;
    expect(room()).toBe(56);
    await enter(root());
    expect(words()).toContain(t("en", "phone.lock.change.new"));
    expect(room()).toBe(56);
    await enter(root(), NEW);
    expect(words()).toContain(t("en", "phone.lock.startAgain"));
    expect(room()).toBe(56);
  });

  it("asks for the old one again if they left in between", async () => {
    await openPage();
    await press(CHANGE);
    await enter(root());
    expect(words()).toContain(t("en", "phone.lock.change.new"));
    await goTo("background");
    await goTo("active");
    expect(words()).not.toContain(t("en", "phone.lock.change.new"));
    await enter(root(), NEW);
    expect(words()).toContain(t("en", "phone.lock.wrong"));
  });

  it("keeps the old one if the new one can't be kept", async () => {
    await openPage();
    await press(CHANGE);
    await enter(root());
    await enter(root(), NEW);
    const before = kept.get("familia.lock.pin");
    setItemAsync.mockImplementation(async (key: string) => {
      if (key === "familia.lock.pin") throw new Error("the phone is full");
    });
    await enter(root(), NEW);
    setItemAsync.mockReset();
    expect(words()).toContain(t("en", "phone.lock.notKept"));
    expect(kept.get("familia.lock.pin")).toBe(before);
  });

  it("shares the waits with the lock page, and ten wrong ones sign out", async () => {
    await openPage();
    await press(CHANGE);
    for (let time = 0; time < 3; time++) await enter(root(), NEW);
    expect(words()).toContain("Try again in 30 seconds.");
    await closeApp();
    await openApp(<MainNavigator />);
    expect(words()).toContain("Try again in 30 seconds.");
    later(3_600_000);
    await goTo("active");
    await enter(root());

    await closeApp();
    await openPage();
    await press(CHANGE);
    for (let time = 0; time < 10; time++) {
      await enter(root(), NEW);
      later(3_600_000);
      await goTo("active");
    }
    await vi.waitFor(() => expect(notice.now()?.text).toBe(t("en", "phone.lock.out.tries")));
    expect(kept.has("familia.accessToken")).toBe(false);
  });
});

describe("errands", () => {
  it.each(["camera", "photos", "files"] as Way[])("choosing a document: %s", async (way) => {
    await pick(way);
    expect(during.isErrand).toEqual(way === "camera" ? [true, true] : [true]);
    expect(onErrand()).toBe(false);
  });

  it("the questions of both health apps", async () => {
    await onIphone.ask("steps");
    await onAndroid.ask("steps");
    expect(during.isErrand).toEqual([true, true]);
    expect(onErrand()).toBe(false);
  });

  it("the question about notifications", async () => {
    notifications.whileAsked = during.look;
    await ask();
    notifications.reset();
    expect(during.isErrand).toEqual([true]);
    expect(onErrand()).toBe(false);
  });

  it("with At once, an open camera doesn't lock the app, unless it takes too long", async () => {
    kept.set("familia.lock.grace", "0");
    let is = "";
    const Says = () => ((is = useLock().is), null);
    await openApp(<Says />);
    await enter(root());
    during.look = () => later(0);
    const back = pick("photos");
    await goTo("background");
    later(299_999);
    await goTo("active");
    await back;
    expect(is).toBe("open");
    await goTo("background");
    later(1);
    await goTo("active");
    expect(words()).toContain(ASKS);
  });

  it("sharing the codes of the second step", async () => {
    const share = vi.spyOn(Share, "share").mockImplementation(async () => {
      during.look();
      return { action: "sharedAction" };
    });
    vi.spyOn(api, "secondStepStatus").mockResolvedValue({
      ...{ on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null },
    });
    vi.spyOn(api, "setUpSecondStep").mockResolvedValue({
      ...{ setupId: "s", secret: "ABCD", uri: "otpauth://x", recoveryCodes: ["AAAA-BBBB"] },
    });
    await openPage();
    await press(t("en", "secondStep.setUp"));
    await press(t("en", "phone.codes.share"));
    expect(during.isErrand).toEqual([true]);
    share.mockRestore();
  });
});
