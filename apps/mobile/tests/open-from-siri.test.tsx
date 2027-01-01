// On an iPhone, Siri's shortcuts run in the app itself. They give an address to the native part, which
// keeps it until JavaScript listens: React Native would never hear of it.

import { t } from "@familia/copy";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RootNavigator } from "../src/navigation/RootNavigator";

import { newPhone, say } from "./glance-module";
import { close, root, show, words } from "./helpers";
import { outer } from "./navigation";
import { kept } from "./secure-store";
import { keepPin, unlock } from "./unlock";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));

const CHECK_IN = t("en", "home.checkIn");
const DOSES = t("en", "doses.title");
/** What was sent to the API that changes something. */
let sent: string[];

const json = (body: object) =>
  new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const open = async () => {
  await show(<RootNavigator />);
  await settle();
  await unlock(root());
};
const from = async (address: string | null) => {
  await act(async () => say("opened", address));
  await settle();
};
const page = () => words().split("\n")[0];

beforeEach(() => {
  outer.moves = true;
  sent = [];
  newPhone();
  kept.clear();
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", "ada");
  keepPin(kept);
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (request.method !== "GET") sent.push(`${request.method} ${path}`);
    if (path === "/users/me") {
      const name = { email: "ada@example.com", firstName: "Ada" };
      return json({ id: "ada", ...name, accountState: "ready" });
    }
    if (path === "/emergency/shown") return json({ card: null, hasSensitiveAllergy: false });
    if (path === "/health-profile") return json({ answers: {}, familyHistory: [] });
    if (path === "/medication-day") {
      return json({ now: "2026-12-29T10:00", doses: [], medications: [] });
    }
    return json([]);
  });
});
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

it("each opens its page, once, and saves nothing", async () => {
  await open();
  await from("familia://check-in");
  expect(page()).toBe(CHECK_IN);
  await from("familia://doses");
  expect(page()).toBe(DOSES);
  await from("familia://card");
  expect(words()).toContain(t("en", "emergency.none"));
  expect(sent).toEqual([]);

  await open();
  expect(words()).not.toContain(t("en", "emergency.none"));
});

it.each(["familia://", "familia://doses?at=8", "https://example.com/doses", null])(
  "anything else opens nothing: %s",
  async (address) => {
    await open();
    const before = page();
    await from(address);
    expect(page()).toBe(before);
  },
);
