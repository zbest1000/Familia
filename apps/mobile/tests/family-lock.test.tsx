// The whole app with its lock, and each page about families in front when it closes: nothing of a
// family is there until the PIN was entered.

import { t } from "@familia/copy";
import { NavigationContainer } from "@react-navigation/native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { family as feature } from "../src/features/family";
import { setSession, signOut } from "../src/lib/api";
import { forgetInMemory } from "../src/lib/in-memory";
import { forgetLock } from "../src/lib/lock/lock";
import { RootNavigator } from "../src/navigation/RootNavigator";

import {
  alert,
  family,
  inTree,
  now,
  person,
  request,
  startFamilies,
  TOKEN,
  URL_OF,
} from "./family-api";
import { newPhone } from "./glance-module";
import { close, goTo, press, root, show, type, words } from "./helpers";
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
/** Of the family, of who is in it, and of its link. */
const OF_THE_FAMILY = /Lovelaces|Byron|Mary|join#/;

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const goes = async (route: string, params: object = {}) => {
  await act(async () => ways.go?.to(route, params));
  await settle();
};
const everything = () =>
  root()
    .findAll((node) => typeof node.type === "string")
    .map(({ props }) => `${props.accessibilityLabel} ${props.children} ${props.title}`)
    .join("\n");

beforeEach(async () => {
  outer.moves = true;
  ways.go = null;
  for (const start of [newPhone, newCover, newFaces, forgetAll, startFamilies]) start();
  lock.isOn = false;
  kept.clear();
  keptWith.clear();
  reminders.reset();
  const me = {
    id: "ada",
    email: "ada@example.com",
    firstName: "Ada",
    accountState: "ready",
    dateOfBirth: "1990-12-10T00:00:00Z",
  };
  answers("GET users/me", [200, { ...me, familyEnabled: true }]);
  answers("GET health-profile", [200, { answers: {}, familyHistory: [] }]);
  answers("GET reminders", [200, { timeZone: "UTC", reminders: [] }]);
  answers("GET medication-day/coming", [
    200,
    { now: "2027-01-04T07:00", hasTimes: false, doses: [] },
  ]);
  now.families = [family({ isCreator: true })];
  now.people = [person()];
  now.requests = [request()];
  now.choices = {
    families: [{ familyId: "f1", kinds: ["visits"], notes: false, people: ["u1"] }],
    people: [],
  };
  now.tree = [inTree({ mine: "parent" })];
  now.blocks = [
    { userId: "u9", firstName: "Byron", lastName: null, blockedAt: "2026-12-01T10:00:00Z" },
  ];
  now.inbox = [alert()];
  now.withMe = [{ userId: "u1", firstName: "Byron", lastName: "King", kinds: ["visits"] }];
  now.link = TOKEN;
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

const routes = [feature, ...(feature.more ?? [])].map(({ route }) => route);

it.each(["Family", ...routes])("%s is behind the lock", async (route) => {
  await show(<RootNavigator />);
  await settle();
  expect(words()).toContain(ASKS);
  expect(ways.go).toBeNull();
  await unlock(root());
  await goes(route, { id: "f1", familyId: "f1", userId: "u1" });
  // The page is there, and not only an empty one.
  const title = words().trim();
  expect(title).not.toBe("");
  expect(words()).not.toContain(ASKS);
  if (route === "FamilyJoin") {
    answers("POST families/preview", [
      200,
      { name: "The Lovelaces", creatorFirstName: "Byron", members: 2 },
    ]);
    await type(t("en", "join.paste"), URL_OF("n0w_-".repeat(8) + "xyz"));
    await press(t("en", "join.openLink"));
  }
  if (route !== "FamilyNew") expect(everything()).toMatch(OF_THE_FAMILY);

  await goTo("background");
  later(120_000);
  await goTo("active");
  await settle();
  expect(words()).toContain(ASKS);
  expect(everything()).not.toMatch(OF_THE_FAMILY);
  expect(root().findAllByType(NavigationContainer)).toHaveLength(0);
});
