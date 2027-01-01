// What the three addresses open that widgets, the watch and Siri use, in every state of the app,
// with the real session code on a pretend phone and API.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setSession, signOut } from "../src/lib/api";
import { RootNavigator } from "../src/navigation/RootNavigator";

import { button, close, press, root, show, words } from "./helpers";
import { outer } from "./navigation";
import * as phone from "./react-native";
import { kept } from "./secure-store";
import { keepPin, unlock } from "./unlock";

vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));

const CHECK_IN = t("en", "home.checkIn");
const DOSES = t("en", "doses.title");
const IS_COPY = t("en", "phone.card.isCopy");

let offline: boolean;
let state: string;
/** What was sent to the API that changes something. */
let sent: string[];

const card = {
  ...{ name: "Ada", birthDate: null, bloodType: null, country: "GB" },
  ...{ allergies: [], medications: [], conditions: [], contacts: [] },
  updatedAt: "2026-12-28T10:00:00.000Z",
};
const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const now = "2026-12-28T10:00:00.000Z";
const saved = {
  ...{ id: "00000000-0000-4000-8000-000000000001", userId: "ada", profileId: "p", cadence: null },
  ...{ scoredAt: now, physical: null, mental: null, energy: null, pain: 3, symptoms: [] },
  ...{ freeText: null, createdAt: now, updatedAt: now },
};

const keepCard = () => {
  kept.set("familia.card", "1");
  kept.set("familia.card.0", JSON.stringify({ owner: "ada", card }));
};
const from = async (url: string) => {
  await act(async () => phone.Linking.say(url));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
};
/** Also through the times that a request without an answer is sent again. */
const until = (says: string) =>
  vi.waitFor(
    async () => {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(words()).toContain(says);
    },
    { timeout: 10_000 },
  );
const TRY_AGAIN = t("en", "page.tryAgain");
const signIn = () =>
  setSession({
    userId: "ada",
    accessToken: "secret-token",
    refreshToken: "secret-refresh",
  } as never);
/** The page in front, by the title above it. */
const page = () => words().split("\n")[0];
const open = async () => {
  await show(<RootNavigator />);
  await unlock(root());
};

beforeEach(() => {
  outer.moves = true;
  offline = false;
  state = "ready";
  sent = [];
  kept.clear();
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", "ada");
  keepPin(kept);
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (offline) throw new TypeError("Network request failed");
    if (request.method !== "GET") sent.push(`${request.method} ${path}`);
    if (path === "/auth/signout") return new Response(null, { status: 204 });
    if (path === "/users/me") {
      return json(200, {
        id: "ada",
        email: "ada@example.com",
        firstName: "Ada",
        accountState: state,
      });
    }
    if (request.method === "POST") return json(200, saved);
    if (path === "/emergency/shown") return json(200, { card, hasSensitiveAllergy: false });
    if (path === "/health-profile") return json(200, { answers: {}, familyHistory: [] });
    if (path === "/medication-day") {
      return json(200, { now: "2026-12-29T10:00", doses: [], medications: [] });
    }
    return json(200, []);
  });
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("the app that is started with one opens its page, once", async () => {
  const start = vi.spyOn(Linking, "getInitialURL").mockResolvedValue("familia://doses");
  await open();
  expect(page()).toBe(DOSES);
  // Android makes the window anew, and gives the same address again.
  await open();
  expect(page()).not.toBe(DOSES);
  start.mockRestore();
});

it("each opens its page while the app runs, and saves nothing", async () => {
  await open();
  await from("familia://check-in");
  expect(page()).toBe(CHECK_IN);
  await from("familia://doses");
  expect(page()).toBe(DOSES);
  await from("familia://card");
  expect(words()).toContain(t("en", "emergency.medicalId"));
  expect(sent).toEqual([]);
});

it.each([
  "familia://",
  "familia://check-in/",
  "familia://check-in?pain=9",
  "familia://doses#x",
  "familia://card/share",
  "FAMILIA://doses",
  "familia://settings",
  "https://example.com/doses",
])("any other one opens nothing: %s", async (url) => {
  await open();
  const before = page();
  await from(url);
  expect(page()).toBe(before);
});

it("waits for the sign-in, and is used up by it", async () => {
  kept.clear();
  await open();
  await from("familia://check-in");
  expect(words()).not.toContain(CHECK_IN);
  await act(async () => void (await signIn()));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  await unlock(root());
  expect(page()).toBe(CHECK_IN);

  await act(async () => void (await signOut()));
  await act(async () => void (await signIn()));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  await unlock(root());
  expect(page()).not.toBe(CHECK_IN);
});

it("is forgotten after 10 minutes without a sign-in", async () => {
  kept.clear();
  await open();
  await from("familia://check-in");
  const later = Date.now() + 10 * 60 * 1000 + 1;
  const clock = vi.spyOn(Date, "now").mockReturnValue(later);
  await act(async () => void (await signIn()));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  await unlock(root());
  clock.mockRestore();
  expect(page()).not.toBe(CHECK_IN);
  expect(words()).not.toBe("");
});

it("opens the copy of the card without a connection", async () => {
  keepCard();
  offline = true;
  await open();
  await until(TRY_AGAIN);
  expect(words()).not.toContain(IS_COPY);
  await from("familia://card");
  expect(words()).toContain(IS_COPY);
});

it("opens the copy for an account that can't be used", async () => {
  keepCard();
  state = "restricted";
  await open();
  await from("familia://card");
  expect(words()).toContain(IS_COPY);
});

it("over the open copy, the card stays, and the others close it first", async () => {
  keepCard();
  offline = true;
  await open();
  await until(TRY_AGAIN);
  await from("familia://card");
  await from("familia://card");
  expect(words()).toContain(IS_COPY);

  offline = false;
  await from("familia://doses");
  expect(words()).not.toContain(IS_COPY);
  // Until the account is known it waits.
  await until(DOSES);
  expect(page()).toBe(DOSES);
});

it("a check-in that is begun keeps its answers, and a saved one makes room for a new one", async () => {
  await open();
  await from("familia://check-in");
  const headache = () => button("Headache");
  const isChosen = () => {
    const { checked, selected } = headache().props.accessibilityState ?? {};
    return Boolean(checked ?? selected);
  };
  await act(async () => headache().props.onPress());
  expect(isChosen()).toBe(true);
  await from("familia://check-in");
  expect(isChosen()).toBe(true);

  await press(t("en", "journal.save"));
  expect(sent).toHaveLength(1);
  expect(page()).not.toBe(CHECK_IN);
  expect(words()).not.toContain("Headache\nNausea");
  await from("familia://check-in");
  expect(page()).toBe(CHECK_IN);
  expect(isChosen()).toBe(false);
});
