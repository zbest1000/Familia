// On an Android phone: the row in Me that leads to the switches of the widgets, and the card that
// someone sees once who presses a widget that says nothing yet.

import { t } from "@familia/copy";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { groupsOf } from "../src/features";
import { forget, hasWidgets, turnSwitch } from "../src/lib/glance/keep";
import { useAddresses } from "../src/navigation/open-from";
import { OpenFrom } from "../src/navigation/OpenFrom";
import { TodayScreen } from "../src/screens/doses/TodayScreen";

import { button, close, press, show, words } from "./helpers";
import { alone } from "./navigation";
import { Linking } from "./react-native";
import { kept } from "./secure-store";

import type * as ReactNative from "./react-native";

const { api } = vi.hoisted(() => ({
  api: { getMedicationDay: vi.fn(), getComingDoses: vi.fn() },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({
  ...{ api, signOut: vi.fn(), getUserId: () => "ada", onSaved: () => () => {} },
}));
vi.mock("react-native", async (original) => {
  const all = await original<typeof ReactNative>();
  return { ...all, Platform: { ...all.Platform, OS: "android" } };
});

const OFFER = t("en", "phone.out.offer");

beforeEach(async () => {
  await forget("signedOut");
  kept.clear();
  api.getMedicationDay.mockResolvedValue({ now: "2026-12-29T10:00", doses: [], medications: [] });
  api.getComingDoses.mockResolvedValue({ now: "2026-12-29T10:00", hasTimes: false, doses: [] });
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

const App = () => {
  useAddresses(true);
  return (
    <>
      <OpenFrom />
      <TodayScreen />
    </>
  );
};
/** The page, after a widget opened it if `isPressed`. */
async function open(isPressed = true) {
  await show(<App />);
  if (isPressed) await act(async () => Linking.say("familia://doses"));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
}

it("Me has a row for them, after the reminders", () => {
  expect(hasWidgets()).toBe(true);
  const entries = groupsOf("me").flatMap((group) => group.entries);
  const at = entries.findIndex(({ key }) => key === "glance");
  expect(entries.at(at - 1)?.key).toBe("reminders");
  expect(entries.at(at)).toMatchObject({
    title: "phone.out.title.android",
    opens: { route: "Glance" },
  });
});

it("someone who comes from a private widget is told once that it can show more", async () => {
  await open();
  expect(words()).toContain(OFFER);
  await press(t("en", "action.notNow"));
  expect(words()).not.toContain(OFFER);
  await open();
  expect(words()).not.toContain(OFFER);
  // Also not for the next one who signs in.
  await forget("signedOut");
  await open();
  expect(words()).not.toContain(OFFER);
});

it("leads to the switches, and turns nothing on by itself", async () => {
  const goes = vi.spyOn(alone, "navigate");
  await open();
  await act(async () => button(t("en", "phone.out.offer.choose")).props.onPress());
  expect(goes.mock.calls.at(-1)?.[0]).toBe("Glance");
  expect(words()).not.toContain(OFFER);
  expect(kept.get("familia.glance.switches")).toBeUndefined();
});

it("is not there without a widget, or if the switch is on", async () => {
  await open(false);
  expect(words()).not.toContain(OFFER);
  await turnSwitch("nextDose", true);
  await open();
  expect(words()).not.toContain(OFFER);
});
