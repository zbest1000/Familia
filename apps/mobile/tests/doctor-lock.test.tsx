// The whole app with its lock, and the pages for a doctor in front when it closes: the PDF, the link and
// the code are gone, and nothing is there until the PIN was entered.

import { t } from "@familia/copy";
import { NavigationContainer } from "@react-navigation/native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setSession, signOut } from "../src/lib/api";
import { forgetInMemory, pageInMemory } from "../src/lib/in-memory";
import { forgetLock, setGrace } from "../src/lib/lock/lock";
import { RootNavigator } from "../src/navigation/RootNavigator";

import { onPhone } from "./files";
import { newPhone } from "./glance-module";
import { close, goTo, press, root, show, words } from "./helpers";
import { newCover, wait as later } from "./lock-module";
import { outer } from "./navigation";
import { phone as reminders } from "./notifications";
import { kept, keptWith, lock, newFaces } from "./secure-store";
import { answers, forgetAll, serve } from "./server";
import { keepPin, unlock } from "./unlock";

import type { Go } from "../src/navigation/go";

const { ways } = vi.hoisted(() => ({ ways: { go: null as Go | null } }));
vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));
// Only so that the test can go to any page from it.
vi.mock("../src/screens/HomeScreen", async () => {
  const { useGo } = await import("../src/navigation/go");
  return {
    HomeScreen: () => {
      ways.go = useGo();
      return null;
    },
  };
});

const ASKS = t("en", "phone.lock.title");
const SECRETS = /made-up-secret|0 1 2 3 4 5|012 345|Depression/;
const settle = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const everything = () =>
  root()
    .findAll((node) => typeof node.type === "string")
    .map(({ props }) => `${props.accessibilityLabel} ${props.children} ${props.title}`)
    .join("\n");

beforeEach(async () => {
  outer.moves = true;
  ways.go = null;
  for (const start of [newPhone, newCover, newFaces, forgetAll]) start();
  lock.isOn = false;
  kept.clear();
  keptWith.clear();
  onPhone.clear();
  reminders.reset();
  const me = { id: "ada", email: "ada@example.com", firstName: "Ada", accountState: "ready" };
  answers("GET users/me", [200, { ...me, familyEnabled: false }]);
  answers("GET health-profile", [200, { answers: {}, familyHistory: [] }]);
  answers("GET reminders", [200, { timeZone: "UTC", reminders: [] }]);
  answers("GET medication-day/coming", [
    200,
    { now: "2027-01-04T07:00", hasTimes: false, doses: [] },
  ]);
  const item = { kind: "condition", id: "c1", section: "conditions", name: "Depression" };
  const items = [{ ...item, details: [], notes: "" }];
  answers("GET exports/doctor-packet/sensitive", [
    200,
    { items, unchecked: [], nameByHand: false },
  ]);
  answers("POST exports/doctor-packet", [200, { pdf: true }]);
  answers("POST doctor-shares/s1/show", [
    200,
    { url: "http://localhost:3001/d#made-up-secret", code: "012345" },
  ]);
  // The real session code of the app, in front of the API of the tests.
  vi.stubGlobal("fetch", (input: Request) => serve(input));
  await forgetLock();
  for (const [key, value] of [
    ["familia.accessToken", "secret-token"],
    ["familia.refreshToken", "secret-refresh"],
    ["familia.userId", "ada"],
  ] as const) {
    kept.set(key, value);
  }
  await setSession({ userId: "ada", accessToken: "secret-token", refreshToken: "secret-refresh" });
  keepPin(kept);
});
afterEach(async () => {
  await close();
  await signOut();
  forgetInMemory();
  vi.unstubAllGlobals();
});

const opens = async (route: string, params?: object) => {
  await show(<RootNavigator />);
  await settle();
  expect(words()).toContain(ASKS);
  expect(ways.go).toBeNull();
  await unlock(root());
  await act(async () => ways.go?.to(route, params));
  await settle();
};
const locks = async (after: number) => {
  await goTo("background");
  later(after);
  await goTo("active");
  await settle();
  expect(words()).toContain(ASKS);
  expect(everything()).not.toMatch(SECRETS);
  expect(root().findAllByType(NavigationContainer)).toHaveLength(0);
};

it("the PDF is gone after locking, and the sensitive ones are closed", async () => {
  await opens("Packet");
  await press(t("en", "packet.sensitive"));
  expect(words()).toContain("Depression");
  await press(t("en", "packet.make"));
  expect(onPhone.size).toBe(1);
  await locks(120_000);
  expect(onPhone.size).toBe(0);
});

it("the link and the code are gone after locking, and were never in what the phone keeps", async () => {
  await opens("DoctorReady", { id: "s1" });
  expect(everything()).toMatch(SECRETS);
  expect(JSON.stringify(pageInMemory("ada") ?? null)).not.toMatch(SECRETS);
  expect(JSON.stringify([...kept])).not.toMatch(SECRETS);
  // As on every other page: after a minute, unless they chose something else.
  await locks(61_000);
});

it("the link and the code are behind the PIN at once, if they chose that", async () => {
  await setGrace(0);
  await opens("DoctorReady", { id: "s1" });
  expect(everything()).toMatch(SECRETS);
  await locks(1);
});

it.each(["Doctor", "DoctorNew", "DoctorNotes", "Connect", "RecordsToCheck"])(
  "%s is behind the PIN too",
  async (route) => {
    await opens(route);
    expect(words()).not.toContain(ASKS);
    await locks(120_000);
  },
);
