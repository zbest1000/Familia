// On Android the native part gives each press away once. React Native itself would give the address
// that the window was first opened with, also after Android has ended the app and a new press came.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setSession, signOut } from "../src/lib/api";
import { RootNavigator } from "../src/navigation/RootNavigator";

import { phone as native, newPhone, without } from "./glance-module";
import { close, root, show, words } from "./helpers";
import { outer } from "./navigation";
import * as phone from "./react-native";
import { kept } from "./secure-store";
import { keepPin, unlock } from "./unlock";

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
  await unlock(root());
};
/** Android gives a press to the window that is there, and React Native tells of it. */
const pressed = async (url: string) => {
  native.address = url;
  await act(async () => phone.Linking.say(url));
  await settle();
};
const page = () => words().split("\n")[0];
/** Of those who sign in here, only Ada can have an account that can't be used. */
let stateOfAda: string;
const signIn = async (userId: string) => {
  const session = { userId, accessToken: `token of ${userId}`, refreshToken: "secret-refresh" };
  await act(async () => void (await setSession(session)));
  await settle();
  await unlock(root());
};
const leave = async () => {
  await act(async () => void (await signOut()));
  await settle();
};
const isHome = () => {
  expect(words()).not.toBe("");
  expect(PAGES).not.toContain(page());
  expect(words()).not.toContain(CARD);
};

beforeEach(() => {
  stateOfAda = "ready";
  phone.Platform.OS = "android";
  outer.moves = true;
  newPhone();
  kept.clear();
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", "ada");
  keepPin(kept);
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (path === "/auth/signout") return new Response(null, { status: 204 });
    if (path === "/users/me") {
      const isBob = request.headers.get("Authorization") === "Bearer token of bob";
      const name = { email: "someone@example.com", firstName: "Someone" };
      const accountState = isBob ? "ready" : stateOfAda;
      return json({ id: isBob ? "bob" : "ada", ...name, accountState });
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

it("opens what it is told of in a build whose native part can't be asked", async () => {
  without("takeAddress");
  vi.spyOn(Linking, "getInitialURL").mockResolvedValue("familia://doses");
  await open();
  expect(page()).toBe(DOSES);
  await act(async () => phone.Linking.say("familia://check-in"));
  await settle();
  expect(page()).toBe(CHECK_IN);
});

it("waits for the sign-in, and opens once", async () => {
  kept.clear();
  native.address = "familia://doses";
  await open();
  expect(words()).not.toContain(DOSES);
  await signIn("ada");
  expect(page()).toBe(DOSES);
  await leave();
  await signIn("ada");
  isHome();
});

it("still waits for the sign-in if the window is made anew", async () => {
  kept.clear();
  native.address = "familia://doses";
  await open();
  await close();
  await open();
  await signIn("ada");
  expect(page()).toBe(DOSES);
});

it("is forgotten after 10 minutes, also if the app comes to the front again", async () => {
  kept.clear();
  native.address = "familia://doses";
  await open();
  const later = Date.now() + 10 * 60 * 1000 + 1;
  const clock = vi.spyOn(Date, "now").mockReturnValue(later);
  await act(async () => phone.AppState.say("active"));
  await signIn("ada");
  clock.mockRestore();
  isHome();
});

describe("a press that waits because the account can't be used", () => {
  beforeEach(() => void (stateOfAda = "restricted"));

  it.each([
    ["at the start", async () => void ((native.address = "familia://doses"), await open())],
    ["while the app runs", async () => (await open(), pressed("familia://doses"))],
    [
      "before they signed in",
      async () => {
        kept.clear();
        native.address = "familia://doses";
        await open();
        await signIn("ada");
      },
    ],
  ])("never opens for the next person: %s", async (_, press) => {
    await press();
    expect(words()).not.toContain(DOSES);
    await leave();
    await signIn("bob");
    isHome();
  });

  it("still opens for the same person", async () => {
    native.address = "familia://doses";
    await open();
    await leave();
    stateOfAda = "ready";
    await signIn("ada");
    expect(page()).toBe(DOSES);
  });
});
