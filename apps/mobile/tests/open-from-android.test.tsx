// On Android the native part gives each press away once. React Native itself would give the address
// that the window was first opened with, also after Android has ended the app and a new press came.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RootNavigator } from "../src/navigation/RootNavigator";

import { phone as native, newPhone } from "./glance-module";
import { close, show, words } from "./helpers";
import { outer } from "./navigation";
import * as phone from "./react-native";
import { kept } from "./secure-store";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));

const CHECK_IN = t("en", "home.checkIn");
const DOSES = t("en", "doses.title");
const CARD = t("en", "emergency.medicalId");
const PAGES = [CHECK_IN, DOSES, CARD];

const card = {
  ...{ name: "Ada", birthDate: null, bloodType: null, country: "GB" },
  ...{ allergies: [], medications: [], conditions: [], contacts: [] },
  updatedAt: "2026-12-28T10:00:00.000Z",
};
const json = (body: object) =>
  new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
/** The window is made, also anew. */
const open = async () => {
  await show(<RootNavigator />);
  await settle();
};
/** Android gives a press to the window that is there, and React Native tells of it. */
const pressed = async (url: string) => {
  native.address = url;
  await act(async () => phone.Linking.say(url));
  await settle();
};
const page = () => words().split("\n")[0];
const isHome = () => {
  expect(words()).not.toBe("");
  expect(PAGES).not.toContain(page());
  expect(words()).not.toContain(CARD);
};

beforeEach(() => {
  phone.Platform.OS = "android";
  outer.moves = true;
  newPhone();
  kept.clear();
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", "ada");
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (path === "/users/me") {
      const name = { email: "ada@example.com", firstName: "Ada" };
      return json({ id: "ada", ...name, accountState: "ready" });
    }
    if (path === "/emergency/shown") return json({ card, hasSensitiveAllergy: false });
    if (path === "/health-profile") return json({ answers: {}, familyHistory: [] });
    if (path === "/medication-day") {
      return json({ now: "2026-12-29T10:00", doses: [], medications: [] });
    }
    return json([]);
  });
});
afterEach(async () => {
  await close();
  phone.Platform.OS = "ios";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ["familia://check-in", CHECK_IN],
  ["familia://doses", DOSES],
  ["familia://card", CARD],
])("opens the page of this press, not of an older one: %s", async (url, says) => {
  const older = url === "familia://check-in" ? "familia://doses" : "familia://check-in";
  vi.spyOn(Linking, "getInitialURL").mockResolvedValue(older);
  native.address = url;
  await open();
  expect(words()).toContain(says);
});

it("ignores an old address if there is no press", async () => {
  vi.spyOn(Linking, "getInitialURL").mockResolvedValue("familia://check-in");
  await open();
  isHome();
});

it("uses a press up, also if the window is made anew", async () => {
  native.address = "familia://doses";
  await open();
  expect(page()).toBe(DOSES);
  await open();
  isHome();
});

it("opens the same page again for a second press in a new window", async () => {
  native.address = "familia://doses";
  await open();
  // Back closes the window, but not the app.
  await close();
  native.address = "familia://doses";
  await open();
  expect(page()).toBe(DOSES);
});

it("opens each press while the app runs", async () => {
  await open();
  await pressed("familia://check-in");
  expect(page()).toBe(CHECK_IN);
  await pressed("familia://doses");
  expect(page()).toBe(DOSES);
});

it("doesn't open a press again that it is told of after it was taken", async () => {
  native.address = "familia://doses";
  await open();
  await open();
  await act(async () => phone.Linking.say("familia://doses"));
  await settle();
  isHome();
});

it("asks again when the app comes to the front, if there was no window yet", async () => {
  await open();
  isHome();
  native.address = "familia://card";
  await act(async () => phone.AppState.say("active"));
  await settle();
  expect(words()).toContain(CARD);
});

it("opens what it is told of if the native part fails", async () => {
  native.fails.set("takeAddress", "failed");
  await open();
  await pressed("familia://card");
  expect(words()).toContain(CARD);
});
