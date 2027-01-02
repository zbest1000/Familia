// The whole app with its lock, and the pages about teens in front when it closes: nothing of a teen or of
// a guardian is there until the PIN was entered, and the card of a teen has to be opened again.

import { t } from "@familia/copy";
import { NavigationContainer } from "@react-navigation/native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setSession, signOut } from "../src/lib/api";
import { forgetInMemory, pageInMemory } from "../src/lib/in-memory";
import { forgetLock } from "../src/lib/lock/lock";
import { RootNavigator } from "../src/navigation/RootNavigator";

import { newPhone } from "./glance-module";
import { close, goTo, press, root, show, type, words } from "./helpers";
import { newCover, wait as later } from "./lock-module";
import { outer } from "./navigation";
import { phone as reminders } from "./notifications";
import { kept, keptWith, lock, newFaces } from "./secure-store";
import { answers, forgetAll, sentTo, serve } from "./server";
import { ADULT, has, startTeens, teen, TEEN_TOKEN, TEEN_URL } from "./teen-api";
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
const CARD = "GET guardians/t1/emergency-card";
/** The teen, what is on their card, and the secret of their link. */
const OF_THE_TEEN = new RegExp(`Annie|Penicillin|${TEEN_TOKEN.slice(0, 20)}`);

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const everything = () =>
  root()
    .findAll((node) => typeof node.type === "string")
    .map(({ props }) => `${props.accessibilityLabel} ${props.children} ${props.title}`)
    .join("\n");

beforeEach(async () => {
  outer.moves = true;
  ways.go = null;
  for (const start of [newPhone, newCover, newFaces, forgetAll, startTeens]) start();
  lock.isOn = false;
  kept.clear();
  keptWith.clear();
  reminders.reset();
  has.teens = [teen()];
  const me = { id: "ada", email: "ada@example.com", firstName: "Ada", accountState: "ready" };
  answers("GET users/me", [200, { ...me, ...ADULT, familyEnabled: false }]);
  answers("GET health-profile", [200, { answers: {}, familyHistory: [] }]);
  answers("GET reminders", [200, { timeZone: "UTC", reminders: [] }]);
  answers("GET medication-day/coming", [
    200,
    { now: "2027-01-04T07:00", hasTimes: false, doses: [] },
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

const opens = async (route: string) => {
  await show(<RootNavigator />);
  await settle();
  expect(words()).toContain(ASKS);
  expect(ways.go).toBeNull();
  await unlock(root());
  await act(async () => ways.go?.to(route));
  await settle();
};
const locks = async () => {
  await goTo("background");
  later(120_000);
  await goTo("active");
  await settle();
  expect(words()).toContain(ASKS);
  expect(everything()).not.toMatch(OF_THE_TEEN);
  expect(root().findAllByType(NavigationContainer)).toHaveLength(0);
};

it("the card of a teen is gone after locking, and only another press opens it", async () => {
  await opens("Guardian");
  await press(t("en", "teen.mine.card.of", { name: "Annie King" }));
  expect(everything()).toContain("Penicillin");
  expect(sentTo(CARD)).toHaveLength(1);
  // Nothing of it was given to the phone to keep.
  expect(JSON.stringify([...kept])).not.toMatch(OF_THE_TEEN);
  await locks();
  await unlock(root());
  await settle();
  expect(everything()).not.toContain("Penicillin");
  expect(sentTo(CARD)).toHaveLength(1);
});

it("a teen's link that was opened is gone after locking, and was never in a route", async () => {
  await opens("GuardianConfirm");
  await type(t("en", "phone.teen.paste"), TEEN_URL(TEEN_TOKEN));
  await press(t("en", "join.openLink"));
  expect(words()).toContain("Annie King, 15 years old");
  expect(JSON.stringify(pageInMemory("ada") ?? null)).not.toMatch(OF_THE_TEEN);
  expect(everything()).not.toContain(TEEN_TOKEN.slice(0, 20));
  await locks();
});
