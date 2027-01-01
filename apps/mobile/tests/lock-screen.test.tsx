// Each state of the lock page, in the words that they read and hear.

import { t } from "@familia/copy";
import { StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as session from "../src/lib/api";
import * as outbox from "../src/lib/glance/outbox";
import { useLock } from "../src/lib/lock/lock";
import { notice } from "../src/lib/notice";
import { LockGate } from "../src/navigation/LockGate";
import { KeptCardOver } from "../src/screens/me/KeptCard";
import { corners, Sky } from "../src/ui";

import * as crypto from "./crypto";
import {
  button,
  close,
  goTo,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  words,
} from "./helpers";
import { AuthenticationType, kinds } from "./local-authentication";
import { startPhone, wait as later } from "./lock-module";
import { begin, closeApp, counted, end, INSIDE, keepCard, openApp, said } from "./lock-page";
import { BackHandler, Platform } from "./react-native";
import { changeFaces, faces, kept, keptWith, lock, setItemAsync } from "./secure-store";
import { enter, keepPin, PIN } from "./unlock";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));

const WRONG = "582904";
const ASKS = t("en", "phone.lock.title");
const USE = t("en", "phone.lock.use.faceId");
const FORGOT = t("en", "phone.lock.forgot");
const SECRET = "ab".repeat(32);

const wrong = async (times: number) => {
  for (let time = 0; time < times; time++) {
    await enter(root(), WRONG);
    // Until the next one may be tried.
    if (time < times - 1) await passes(3_600_000);
  }
};
/** Time goes by, and they see it when they come back to the page. */
const passes = async (ms: number) => {
  later(ms);
  await goTo("inactive");
  await goTo("active");
};
const isOff = (label: string) => Boolean(button(label).props.disabled);
const theDots = () =>
  root().findAll(
    ({ type, props }) =>
      String(type) === "View" && String(props.accessibilityLabel).endsWith(" of 6 entered"),
  )[0];
const dots = () => theDots()?.props.accessibilityLabel as string | undefined;
/** A PIN with the quick way, as it was turned on before. */
const withQuick = async () => {
  const sha = await crypto.digestStringAsync(crypto.CryptoDigestAlgorithm.SHA256, SECRET);
  keepPin(kept, "ada", sha);
  kept.set("familia.lock.quick", SECRET);
  const options = { requireAuthentication: true, keychainService: "familia.lock.quick" };
  keptWith.set("familia.lock.quick", options);
};

beforeEach(async () => {
  kinds.list = [AuthenticationType.FACIAL_RECOGNITION];
  await begin();
});
afterEach(end);

describe("enter your PIN", () => {
  it("shows the pad, one way on, and nothing about anybody", async () => {
    await openApp();
    const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
    expect(words().split("\n").filter(Boolean)).toEqual(["FAMILIA", ASKS, ...digits, FORGOT]);
    expect(dots()).toBe("0 of 6 entered");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("keeps what Android draws for a press inside the round key", async () => {
    await openApp();
    // A view cuts off what is in it, but not its own ripple. So the round shape is around each key.
    for (const name of ["1", "0", t("en", "phone.lock.erase")]) {
      const around = StyleSheet.flatten(button(name).parent?.props.style);
      expect(around).toMatchObject({ overflow: "hidden", borderRadius: corners.pill });
    }
  });

  it("the right one opens at once, without a word", async () => {
    await openApp();
    await enter(root());
    expect(words()).toBe(INSIDE);
    expect(said).toEqual([]);
  });

  it("fills the dots, and erases one, or all", async () => {
    await openApp();
    await press("4");
    await press("0");
    expect(dots()).toBe("2 of 6 entered");
    await press(t("en", "phone.lock.erase"));
    expect(dots()).toBe("1 of 6 entered");
    await press("7");
    await act(async () => button(t("en", "phone.lock.erase")).props.onLongPress());
    expect(dots()).toBe("0 of 6 entered");
  });

  it("says that it checks, and takes no other digit meanwhile", async () => {
    await openApp();
    for (const digit of PIN.slice(0, 5)) await press(digit);
    let goOn = () => {};
    setItemAsync.mockImplementationOnce(
      async () => new Promise<void>((resolve) => (goOn = resolve)),
    );
    await press(PIN.charAt(5));
    expect(words()).toContain(t("en", "phone.lock.checking"));
    expect(dots()).toBe("6 of 6 entered");
    expect(isOff("1")).toBe(true);
    await act(async () => goOn());
    await vi.waitFor(() => expect(words()).toContain(INSIDE));
  });

  it("nothing that is shown, said or named ever holds the PIN", async () => {
    await openApp();
    const seen: string[] = [];
    for (const digit of WRONG) {
      await press(digit);
      seen.push(words(), dots() ?? "");
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(`${seen.join("")}${said.join("")}`).not.toContain(WRONG);
    expect(JSON.stringify([...kept])).not.toContain(WRONG);
  });

  it("with the largest text the pad stays in sight, and the words scroll", async () => {
    await setPhone({ fontScale: 2, width: 360, height: 640 });
    await openApp();
    const [scrolls] = root().findAll(({ type }) => String(type) === "ScrollView");
    const isInScroll = (label: string) =>
      (scrolls?.findAll((node) => node === button(label)) ?? []).length > 0;
    for (const digit of PIN) expect(isInScroll(digit)).toBe(false);
    // Nothing else tells someone that there is more below: see what fades out above the dots.
    const size = (height: number, contentHeight: number, y = 0) => {
      act(() => {
        scrolls?.props.onLayout({ nativeEvent: { layout: { height } } });
        scrolls?.props.onContentSizeChange(0, contentHeight);
        scrolls?.props.onScroll({ nativeEvent: { contentOffset: { y } } });
      });
      return root().findAllByProps({ testID: "more" }).length > 0;
    };
    expect(size(150, 300)).toBe(true);
    expect(size(150, 300, 150)).toBe(false);
    expect(size(300, 300)).toBe(false);
    expect(isInScroll(FORGOT)).toBe(true);
    await enter(root());
    expect(words()).toContain(INSIDE);
  });

  it("on a small phone the words get the room of the sky", async () => {
    const hasSky = () => root().findAllByType(Sky).length > 0;
    await setPhone({ width: 360, height: 640 });
    await openApp();
    expect(hasSky()).toBe(true);
    await setPhone({ width: 360, height: 480 });
    expect(hasSky()).toBe(false);
    expect(words()).toContain(ASKS);
    await enter(root());
    expect(words()).toContain(INSIDE);
  });
});

describe("how many digits there are", () => {
  afterEach(() => void (Platform.OS = "ios"));

  it("an iPhone is told with each press, as it notices no change by itself", async () => {
    await openApp();
    await press("4");
    await press("0");
    await press(t("en", "phone.lock.erase"));
    expect(counted).toEqual(["1 of 6 entered", "2 of 6 entered", "1 of 6 entered"]);
    await act(async () => button(t("en", "phone.lock.erase")).props.onLongPress());
    expect(counted.at(-1)).toBe("0 of 6 entered");
    counted.length = 0;
    await enter(root(), WRONG);
    // Not the last one, and not that they are empty again: then it says what was wrong.
    expect(counted).toHaveLength(5);
    expect(said).toEqual([t("en", "phone.lock.wrong")]);
  });

  it("Android says it by itself, but not over what was wrong", async () => {
    Platform.OS = "android";
    await openApp();
    await press("4");
    expect(counted).toEqual([]);
    expect(theDots()?.props.accessibilityLiveRegion).toBe("polite");
    await press(t("en", "phone.lock.erase"));
    await enter(root(), WRONG);
    expect(dots()).toBe("0 of 6 entered");
    expect(theDots()?.props.accessibilityLiveRegion).toBe("none");
    expect(said).toEqual([t("en", "phone.lock.wrong")]);
    await vi.waitFor(() => expect(theDots()?.props.accessibilityLiveRegion).toBe("polite"));
  });

  it("what they typed is gone when they come back, whoever that is", async () => {
    await openApp();
    for (const digit of PIN.slice(0, 5)) await press(digit);
    await goTo("background");
    await goTo("active");
    expect(dots()).toBe("0 of 6 entered");
    await press(PIN.charAt(5));
    expect(dots()).toBe("1 of 6 entered");
    expect(words()).not.toContain(INSIDE);
    // Something of the phone over the app is no reason.
    await goTo("inactive");
    await goTo("active");
    expect(dots()).toBe("1 of 6 entered");
  });
});

describe("with the largest text", () => {
  const isInScroll = (label: string) => {
    const [scrolls] = root().findAll(({ type }) => String(type) === "ScrollView");
    return (scrolls?.findAll((node) => node === button(label)) ?? []).length > 0;
  };
  const isBefore = (one: string, other: string) => {
    const all = root().findAll(({ type }) => String(type) === "Pressable");
    return all.indexOf(button(one)) < all.indexOf(button(other));
  };
  beforeEach(() => setPhone({ fontScale: 2, width: 360, height: 640 }));

  it("the emergency card is in sight, above everything", async () => {
    keepCard();
    await openApp();
    expect(isInScroll(t("en", "phone.home.emergency"))).toBe(false);
    expect(isBefore(t("en", "phone.home.emergency"), "1")).toBe(true);
    await press(t("en", "phone.home.emergency"));
    expect(words()).toContain(t("en", "phone.card.isCopy"));
  });

  it("the name of the app makes room for what went wrong", async () => {
    await openApp();
    expect(words().split("\n")).toContain("FAMILIA");
    await wrong(1);
    expect(words()).toContain(t("en", "phone.lock.wrong"));
    expect(words().split("\n")).not.toContain("FAMILIA");
  });
});

describe("wrong", () => {
  it("says so, and begins anew", async () => {
    await openApp();
    await wrong(1);
    expect(words()).toContain(t("en", "phone.lock.wrong"));
    expect(dots()).toBe("0 of 6 entered");
    expect(said).toEqual([t("en", "phone.lock.wrong")]);
    // Gone with the next digit.
    await press("1");
    expect(words()).not.toContain(t("en", "phone.lock.wrong"));
  });

  it("from the third on they wait, and it counts down without saying it", async () => {
    await openApp();
    await wrong(3);
    expect(words()).toContain("That's not your PIN. Try again in 30 seconds.");
    expect(said.at(-1)).toBe("That's not your PIN. Try again in 30 seconds.");
    expect(isOff("1")).toBe(true);
    expect(button("1").props.accessibilityState).toEqual({ disabled: true });
    expect(isOff(FORGOT)).toBe(false);
    said.length = 0;
    await passes(29_000);
    expect(words()).toContain(t("en", "phone.lock.wait.second"));
    expect(said).toEqual([]);
    await passes(1_000);
    expect(said).toEqual([t("en", "phone.lock.wait.over")]);
    expect(isOff("1")).toBe(false);
    // Also for the eyes, and not that it was wrong: that was long ago.
    expect(words()).toContain(t("en", "phone.lock.wait.over"));
    expect(words()).not.toContain("That's not your PIN");
    await press("1");
    expect(words()).not.toContain(t("en", "phone.lock.wait.over"));
    await press(t("en", "phone.lock.erase"));
    await enter(root());
    expect(words()).toContain(INSIDE);
  });

  it.each([
    [4, "Try again in 1 minute."],
    [5, "Try again in 5 minutes."],
    [6, "Try again in 15 minutes."],
    [7, "Try again in 30 minutes."],
    [8, "Try again in 1 hour."],
  ])("after %i they wait longer", async (count, says) => {
    await openApp();
    await wrong(count);
    expect(words()).toContain(says);
    // No number before the 7th.
    expect(words().includes("signed out on this phone")).toBe(count >= 7);
  });

  it("from the seventh on it says how many are left, also when the wait is over", async () => {
    await openApp();
    await wrong(7);
    const left = "After 3 more wrong ones, you're signed out on this phone.";
    expect(said.at(-1)).toBe(`That's not your PIN. Try again in 30 minutes. ${left}`);
    await passes(3_600_000);
    expect(words()).toContain(left);
    await wrong(2);
    expect(words()).toContain(t("en", "phone.lock.left.one"));
  });

  it("closing the app or starting the phone makes no wait shorter", async () => {
    await openApp();
    await wrong(4);
    later(50_000);
    await closeApp();
    await openApp();
    expect(words()).toContain("Try again in 10 seconds.");
    // A screen reader hears of it, as it is not new.
    expect(said.at(-1)).toBe("Try again in 10 seconds.");
    await closeApp();
    startPhone();
    await openApp();
    expect(words()).toContain("Try again in 1 minute.");
  });

  it("the tenth signs out, once, and everything that is kept goes with it", async () => {
    keepCard();
    await openApp();
    await wrong(10);
    await vi.waitFor(() => expect(notice.now()?.title).toBe(t("en", "phone.lock.out")));
    expect(notice.now()?.text).toBe(t("en", "phone.lock.out.tries"));
    expect([...kept.keys()].filter((key) => key !== "familia.deviceId")).toEqual([]);
    expect(words()).not.toContain(INSIDE);
  });

  it("the tenth also counts if the app is closed right after it", async () => {
    kept.set("familia.lock.tries", JSON.stringify({ count: 10, last: null }));
    const signOut = vi.spyOn(session, "signOut");
    await openApp();
    await vi.waitFor(() => expect(notice.now()?.text).toBe(t("en", "phone.lock.out.tries")));
    expect(kept.has("familia.accessToken")).toBe(false);
    expect(words()).not.toContain("1\n2");
    signOut.mockRestore();
  });

  it("the PIN isn't checked if the try can't be counted", async () => {
    await openApp();
    setItemAsync.mockRejectedValueOnce(new Error("the phone is full"));
    await enter(root());
    expect(words()).not.toContain(INSIDE);
    expect(words()).toContain(t("en", "phone.lock.cantCheck"));
    expect(dots()).toBe("0 of 6 entered");
    await enter(root());
    expect(words()).toContain(INSIDE);
  });
});

describe("the quick way", () => {
  beforeEach(withQuick);

  it("is asked for once by itself, and opens", async () => {
    await openApp();
    expect(faces.asked).toBe(1);
    expect(words()).toContain(INSIDE);
  });

  it("if they say no the pad is there, and it asks again only when they want it", async () => {
    faces.says = "cancelled";
    await openApp();
    expect(words()).toContain(ASKS);
    expect(words()).not.toContain(t("en", "phone.lock.wrong.only"));
    expect(said).toEqual([]);
    // What the phone shows can look like leaving for a moment.
    await goTo("inactive");
    await goTo("active");
    expect(faces.asked).toBe(1);
    faces.says = "yes";
    await press(USE);
    expect(faces.asked).toBe(2);
    expect(words()).toContain(INSIDE);
  });

  it("its own question doesn't count as leaving", async () => {
    faces.says = "cancelled";
    let goOn = () => {};
    faces.waits = new Promise((resolve) => (goOn = resolve));
    await openApp();
    await goTo("background");
    await act(async () => goOn());
    await goTo("active");
    expect(faces.asked).toBe(1);
    // Really leaving does.
    await goTo("background");
    await goTo("active");
    expect(faces.asked).toBe(2);
  });

  it("still works while they have to wait, and they can use their PIN while it asks", async () => {
    faces.says = "notRecognized";
    await openApp();
    await wrong(3);
    expect(isOff("1")).toBe(true);
    faces.says = "yes";
    await press(USE);
    expect(words()).toContain(INSIDE);
    expect(kept.has("familia.lock.tries")).toBe(false);
  });

  it.each([
    ["faceId", AuthenticationType.FACIAL_RECOGNITION],
    ["touchId", AuthenticationType.FINGERPRINT],
  ] as const)("goes off when somebody is added, and says so: %s", async (name, kind) => {
    kinds.list = [kind];
    changeFaces();
    await openApp();
    const changed = t("en", `phone.lock.changed.${name}`);
    expect(words()).toContain(changed);
    expect(said.filter((one) => one === changed)).toHaveLength(1);
    expect(() => button(t("en", `phone.lock.use.${name}`))).toThrow();
    expect(kept.get("familia.lock.pin")).toContain('"quick":null');
    await enter(root());
    expect(words()).toContain(INSIDE);
  });

  it("has no button if the phone has none any more, and the PIN works", async () => {
    faces.isThere = false;
    await openApp();
    expect(() => button(USE)).toThrow();
    await enter(root());
    expect(words()).toContain(INSIDE);
  });

  it("isn't there while it is off", async () => {
    keepPin(kept);
    await openApp();
    expect(faces.asked).toBe(0);
    expect(() => button(USE)).toThrow();
  });
});

describe("ways on", () => {
  const sheet = () =>
    root().findAll(({ type, props }) => String(type) === "Modal" && props.visible);

  it("signing out and starting again is asked first", async () => {
    await openApp();
    await press(FORGOT);
    expect(sheet().length).toBeGreaterThan(0);
    expect(words()).toContain(t("en", "phone.lock.forgot.title"));
    expect(words()).toContain(t("en", "phone.lock.forgot.about"));
    await press(t("en", "phone.lock.forgot.no"));
    expect(kept.has("familia.lock.pin")).toBe(true);
    expect(words()).toContain(ASKS);

    await press(FORGOT);
    await press(t("en", "action.signOut"));
    await vi.waitFor(() => expect(kept.has("familia.accessToken")).toBe(false));
    expect([...kept.keys()].filter((key) => key.startsWith("familia.lock"))).toEqual([]);
    expect(words()).not.toContain(INSIDE);
  });

  it("says what goes, and not what waits, as anybody can press it here", async () => {
    keepCard();
    const left = { waiting: 3, isUnread: true, mayBeOnWatch: false };
    vi.spyOn(outbox, "leftToSend").mockResolvedValue(left);
    await openApp();
    await press(FORGOT);
    await vi.waitFor(() => expect(words()).toContain(t("en", "phone.lock.forgot.unsaved")));
    expect(words()).toContain("You need a connection and your email for that.");
    expect(words()).toContain(t("en", "phone.lock.forgot.card"));
    expect(words()).toContain(t("en", "phone.lock.forgot.typed"));
    expect(words()).not.toMatch(/dose|medic/i);
  });

  it("without a kept card it says nothing about one", async () => {
    const left = { waiting: 0, isUnread: true, mayBeOnWatch: false };
    vi.spyOn(outbox, "leftToSend").mockResolvedValue(left);
    await openApp();
    await press(FORGOT);
    await vi.waitFor(() => expect(words()).toContain(t("en", "phone.lock.forgot.typed")));
    expect(words()).not.toContain(t("en", "phone.lock.forgot.card"));
    expect(words()).not.toContain(t("en", "phone.lock.forgot.unsaved"));
  });

  it("the emergency card stands first, and only with a kept copy", async () => {
    keepCard();
    await openApp();
    const CARD = t("en", "phone.home.emergency");
    expect(words().indexOf(CARD)).toBeLessThan(words().indexOf(FORGOT));
    await press(CARD);
    expect(words()).toContain(t("en", "phone.card.isCopy"));
    expect(words()).not.toContain(ASKS);
    await act(async () => {
      expect((BackHandler as unknown as { press: () => boolean }).press()).toBe(true);
    });
    expect(words()).toContain(ASKS);
  });

  it("Back leaves the app, as the phone does by itself", async () => {
    await openApp();
    expect((BackHandler as unknown as { press: () => boolean }).press()).toBe(false);
  });
});

describe("the phone gives nothing", () => {
  it("says so without a pad, tries again, and keeps them signed in", async () => {
    keepCard();
    lock.isOn = true;
    await openApp();
    expect(words()).toContain(t("en", "phone.lock.cantRead"));
    expect(words()).toContain(t("en", "phone.lock.cantRead.about"));
    expect(words()).not.toContain(INSIDE);
    expect(() => button("1")).toThrow();
    expect(button(FORGOT)).toBeTruthy();
    await press(t("en", "page.tryAgain"));
    expect(words()).toContain(t("en", "phone.lock.cantRead"));
    lock.isOn = false;
    await press(t("en", "page.tryAgain"));
    expect(words()).toContain(ASKS);
  });
});

it("is the only place that says whether it is open", async () => {
  // A page that is drawn by the gate can rely on it.
  const seen: string[] = [];
  const Inside = () => (seen.push(useLock().is), null);
  await show(
    <KeptCardOver>
      <LockGate>
        <Inside />
      </LockGate>
    </KeptCardOver>,
  );
  await vi.waitFor(() => expect(words()).toContain(ASKS));
  expect(seen).toEqual([]);
  await enter(root());
  expect(seen).toEqual(["open"]);
  await close();
});
