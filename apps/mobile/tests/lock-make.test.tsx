// Making a PIN right after signing in, and the offer of the quick way.

import { t } from "@familia/copy";
import { useState } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MakePinScreen } from "../src/screens/lock/MakePinScreen";

import { button, goTo, press, pressablesWithoutNameOrRoom, root, words } from "./helpers";
import { AuthenticationType, kinds } from "./local-authentication";
import { begin, end, keepCard, openApp, said } from "./lock-page";
import { AccessibilityInfo, BackHandler, Platform } from "./react-native";
import { faces, kept, setItemAsync } from "./secure-store";
import { enter, PIN } from "./unlock";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));

const done = vi.fn();
const MAKE = t("en", "phone.lock.make");
const AGAIN = t("en", "phone.lock.again");
const NOT_NOW = t("en", "action.notNow");
const USE = t("en", "phone.lock.use.faceId");

/** As in the app: when it is done, the pages take its place. */
function Making() {
  const [isDone, setDone] = useState(false);
  const onDone = () => (done(), setDone(true));
  return isDone ? null : <MakePinScreen person="ada" onDone={onDone} />;
}
const open = () => openApp(<Making />);
const twice = async () => {
  await enter(root());
  await enter(root());
};

beforeEach(async () => {
  done.mockClear();
  kinds.list = [AuthenticationType.FACIAL_RECOGNITION];
  await begin();
  kept.delete("familia.lock.pin");
  kept.delete("familia.lock.has");
});
afterEach(async () => {
  Platform.OS = "ios";
  await end();
});

describe("two steps", () => {
  it("says what it is for, and keeps it after the second time", async () => {
    await open();
    expect(words()).toContain(MAKE);
    expect(words()).toContain(t("en", "phone.lock.make.about"));
    expect(words()).toContain(t("en", "phone.lock.make.hint"));
    expect(button(t("en", "action.signOut"))).toBeTruthy();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await enter(root());
    expect(words()).toContain(AGAIN);
    expect(words()).not.toContain(t("en", "phone.lock.make.hint"));
    expect(kept.has("familia.lock.pin")).toBe(false);
    await enter(root());
    expect(kept.get("familia.lock.pin")).toContain('"owner":"ada"');
    expect(said).toContain(t("en", "phone.lock.saving"));
  });

  it.each([
    ["777777", "same"],
    ["234567", "run"],
    ["383838", "repeat"],
    ["112233", "common"],
  ] as const)("takes none that is easy to guess: %s", async (pin, why) => {
    await open();
    await enter(root(), pin);
    expect(words()).toContain(t("en", `phone.lock.weak.${why}`));
    expect(said).toEqual([t("en", `phone.lock.weak.${why}`)]);
    expect(words()).toContain(MAKE);
    await enter(root());
    expect(words()).toContain(AGAIN);
  });

  it("different ones begin anew", async () => {
    await open();
    await enter(root());
    await enter(root(), "582904");
    expect(words()).toContain(MAKE);
    expect(words()).toContain(t("en", "phone.lock.different"));
    // Not with the first one of before.
    await enter(root(), "582904");
    expect(words()).toContain(AGAIN);
    expect(kept.has("familia.lock.pin")).toBe(false);
  });

  it.each(["the button", "Back"])("can begin anew, with %s", async (how) => {
    await open();
    await enter(root());
    if (how === "Back") {
      await act(async () => {
        expect((BackHandler as unknown as { press: () => boolean }).press()).toBe(true);
      });
    } else await press(t("en", "phone.lock.startAgain"));
    expect(words()).toContain(MAKE);
    expect(words()).not.toContain(t("en", "phone.lock.different"));
  });

  it("begins anew without a word if they left in between", async () => {
    await open();
    await enter(root());
    await goTo("background");
    await goTo("active");
    expect(words()).toContain(MAKE);
    expect(words()).not.toContain(t("en", "phone.lock.different"));
    await twice();
    expect(kept.has("familia.lock.pin")).toBe(true);
  });

  it("but not while it keeps it", async () => {
    await open();
    await enter(root());
    let goOn: (() => void) | undefined;
    setItemAsync.mockImplementationOnce(async (key, value) => {
      await new Promise<void>((resolve) => (goOn = resolve));
      kept.set(key, value);
    });
    for (const digit of PIN) await press(digit);
    await vi.waitFor(() => expect(goOn).toBeDefined());
    await goTo("background");
    await goTo("active");
    expect(words()).toContain(t("en", "phone.lock.saving"));
    await act(async () => goOn?.());
    await vi.waitFor(() => expect(kept.has("familia.lock.pin")).toBe(true));
  });

  it("a kept card opens from both steps, as help can't wait for a good PIN", async () => {
    keepCard();
    await open();
    const CARD = t("en", "phone.home.emergency");
    await press(CARD);
    expect(words()).toContain(t("en", "phone.card.isCopy"));
    await press(t("en", "phone.card.close"));
    await enter(root());
    expect(words()).toContain(AGAIN);
    await press(CARD);
    expect(words()).toContain(t("en", "phone.card.isCopy"));
  });

  it("without one there is no word about it", async () => {
    await open();
    expect(() => button(t("en", "phone.home.emergency"))).toThrow();
  });

  it("a screen reader goes on from the title of each step", async () => {
    const reads = vi.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await open();
    await vi.waitFor(() => expect(reads).toHaveBeenCalled());
    reads.mockClear();
    await enter(root());
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(1));
    expect(reads.mock.calls[0]?.[1]).toBe("focus");
  });

  it("says if the phone couldn't keep it, and lets nobody in", async () => {
    await open();
    setItemAsync.mockRejectedValueOnce(new Error("the phone is full"));
    await twice();
    expect(words()).toContain(t("en", "phone.lock.notKept"));
    expect(words()).toContain(MAKE);
    expect([...kept.keys()].filter((key) => key.startsWith("familia.lock"))).toEqual([]);
    expect(done).not.toHaveBeenCalled();
  });
});

describe("the offer", () => {
  it.each([
    ["ios", AuthenticationType.FACIAL_RECOGNITION, "faceId"],
    ["ios", AuthenticationType.FINGERPRINT, "touchId"],
    ["android", AuthenticationType.FINGERPRINT, "android"],
  ] as const)("names what the phone has: %s %i", async (os, kind, name) => {
    Platform.OS = os;
    kinds.list = [kind];
    await open();
    await twice();
    expect(words()).toContain(t("en", `phone.lock.offer.${name}`));
    expect(words()).toContain(t("en", `phone.lock.who.${name}`));
    expect(button(t("en", `phone.lock.use.${name}`))).toBeTruthy();
    expect(words()).not.toContain(t("en", "phone.lock.cardOpens"));
    expect(done).not.toHaveBeenCalled();
  });

  it("turns it on, and is done", async () => {
    await open();
    await twice();
    await press(USE);
    await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(kept.has("familia.lock.quick")).toBe(true);
  });

  it("is off until they want it", async () => {
    await open();
    await twice();
    await press(NOT_NOW);
    expect(done).toHaveBeenCalledTimes(1);
    expect(kept.has("familia.lock.quick")).toBe(false);
    expect(faces.asked).toBe(0);
  });

  it("says if it didn't work, and both ways are still there", async () => {
    await open();
    await twice();
    faces.says = "cancelled";
    await press(USE);
    await vi.waitFor(() => expect(words()).toContain(t("en", "phone.lock.offer.failed")));
    expect(said).toContain(t("en", "phone.lock.offer.failed"));
    expect(done).not.toHaveBeenCalled();
    expect(kept.has("familia.lock.quick")).toBe(false);
    faces.says = "yes";
    await press(USE);
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
  });

  it("isn't made if the phone has none", async () => {
    faces.isThere = false;
    await open();
    await twice();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("tells once that a kept card opens without the PIN, also without a quick way", async () => {
    keepCard();
    await open();
    await twice();
    expect(words()).toContain(t("en", "phone.lock.cardOpens"));
    expect(button(USE)).toBeTruthy();
  });

  it("tells it on a page of its own if the phone has no quick way", async () => {
    keepCard();
    faces.isThere = false;
    await open();
    await twice();
    expect(words()).toContain(t("en", "phone.lock.cardOpens"));
    expect(done).not.toHaveBeenCalled();
    await press(t("en", "phone.day.done"));
    expect(done).toHaveBeenCalledTimes(1);
  });
});

it("the PIN is in nothing that is kept, shown or said", async () => {
  await open();
  await twice();
  expect(JSON.stringify([...kept])).not.toContain(PIN);
  expect(words() + said.join("")).not.toContain(PIN);
});
