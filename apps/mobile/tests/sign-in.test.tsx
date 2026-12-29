// The phone's form for signing in: what is wrong is named, and nothing is lost.

import { TEXT_LIMITS } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { color } from "@familia/tokens";
import { Alert, BackHandler, Linking } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SignedInAs } from "../src/lib/signed-in";
import { CheckInScreen } from "../src/screens/check-ins/CheckInScreen";
import { HomeScreen } from "../src/screens/HomeScreen";
import { MeScreen } from "../src/screens/PlaceScreens";
import { SignInScreen } from "../src/screens/SignInScreen";

import { ADA } from "./helpers";

import type { ReactElement } from "react";

const held = vi.hoisted(() => ({ api: undefined as unknown, setSession: vi.fn() }));
vi.mock("../src/lib/api", () => ({
  get api() {
    return held.api;
  },
  setSession: held.setSession,
  signOut: vi.fn(),
}));

vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { webBaseUrl: "https://www.example.com" } } },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let shown: ReactTestRenderer;
let sent: { path: string; body: Record<string, unknown> }[];
let reply: (path: string) => Response | Promise<Response>;
const said = vi.spyOn(Alert, "alert");

const json = (status: number, body: object = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

beforeEach(() => {
  sent = [];
  reply = () => json(200, { challengeId: "c" });
  held.api = new FamiliaClient({
    baseUrl: "http://api.example.com",
    retry: 0,
    fetch: (async (request: Request) => {
      const path = new URL(request.url).pathname;
      const text = await request.text();
      sent.push({ path, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} });
      return reply(path);
    }) as typeof fetch,
  });
});
afterEach(async () => {
  await act(async () => shown.unmount());
  vi.clearAllMocks();
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
async function show(screen: ReactElement): Promise<void> {
  await act(async () => {
    shown = create(<SignedInAs me={ADA}>{screen}</SignedInAs>);
  });
  await settle();
}
const field = (label: string) =>
  shown.root.find(
    (node) => String(node.type) === "TextInput" && node.props.accessibilityLabel === label,
  );
const type = (label: string, text: string) =>
  act(async () => field(label).props.onChangeText(text));
const button = (label: string) => {
  const [found] = shown.root.findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      node.findAll((inner) => inner.props.children === label).length > 0,
  );
  if (!found) throw new Error(`no button "${label}"`);
  return found;
};
async function press(label: string): Promise<void> {
  await act(async () => button(label).props.onPress());
  await settle();
}
const words = () =>
  shown.root
    .findAll((node) => String(node.type) === "Text")
    .map((node) => String(node.props.children))
    .join("\n");
const lastSaid = () => String(said.mock.lastCall?.[1]);
const paths = () => sent.map(({ path }) => path);

const CODE = "2222-2222";
const signIn = <SignInScreen />;

async function askForCode(): Promise<void> {
  await show(signIn);
  await type("Email", "ada@example.com");
  await press("Send code");
  await type("Code sent to ada@example.com", CODE);
}

it("signing in blames the code only when it is the code", async () => {
  await askForCode();
  const answers: [() => Response | Promise<Response>, string][] = [
    [() => json(401), "That code didn't work."],
    [() => Promise.reject(new TypeError("offline")), "We don't know if that code went through."],
    [() => json(502), "We don't know if that code went through."],
    [() => json(429, {}, { "Retry-After": "42" }), "Try again in 42 seconds."],
  ];
  for (const [answer, words] of answers) {
    reply = (to) => (to === "/auth/signin/verify" ? answer() : json(200, { challengeId: "c" }));
    await press("Verify and sign in");
    expect(lastSaid()).toContain(words);
    if (words !== answers[0]?.[1]) expect(lastSaid()).not.toContain("didn't work");
  }
});

it("signing in can send a new code", async () => {
  await askForCode();
  await press("Send a new code");
  expect(paths().filter((path) => path.endsWith("/start"))).toHaveLength(2);
  expect(field("Code sent to ada@example.com").props.value).toBe("");
  expect(lastSaid()).toBe("We sent a new code to ada@example.com.");
});

it("the Back button of Android leads from the code to the email, and then out of the app", async () => {
  await askForCode();
  const back = async () => {
    let handled = false;
    await act(async () => {
      handled = (BackHandler as unknown as { press: () => boolean }).press();
    });
    return handled;
  };
  expect(await back()).toBe(true);
  expect(field("Email").props.value).toBe("ada@example.com");
  expect(await back()).toBe(false);
});

it("signing in blames the email only when it is the email", async () => {
  await show(signIn);
  await type("Email", "ada@example.com");
  const offline = () => Promise.reject(new TypeError("offline"));
  reply = offline;
  await press("Send code");
  expect(lastSaid()).toMatch(/^We couldn't start sign-in\. Try again\.$/);
  reply = () => json(400);
  await press("Send code");
  expect(lastSaid()).toBe("Check the email address and try again.");
  reply = () => json(200, { challengeId: "c" });
  await press("Send code");
  reply = offline;
  await press("Send a new code");
  expect(lastSaid()).toContain("We don't know if the email was sent.");
});

it("opens the website to sign up, without anything that was typed", async () => {
  const open = vi.spyOn(Linking, "openURL");
  await show(signIn);
  expect(JSON.stringify(shown.toJSON())).toContain("create an account on our website");
  await type("Email", "ada@example.com");
  await press("New here? Create an account");
  expect(open.mock.calls).toEqual([["https://www.example.com/signup"]]);
  expect(sent).toEqual([]);
  expect(said).not.toHaveBeenCalled();
  // Without a browser, they can still go there.
  open.mockRejectedValueOnce(new Error("no browser"));
  await press("New here? Create an account");
  expect(lastSaid()).toContain("https://www.example.com/signup");
});

it("a check-in says when its note is too long, or when to try again", async () => {
  await show(<CheckInScreen route={{ params: {} }} />);
  const note = "Anything else (optional)";
  await type(note, "x".repeat(TEXT_LIMITS.checkInNote + 1));
  await press("Save check-in");
  expect(words()).toContain('"Anything else" is too long.');
  expect(sent).toEqual([]);
  await type(note, "Slept well");
  reply = () => json(429, {}, { "Retry-After": "42" });
  await press("Save check-in");
  expect(words()).toContain("Try again in 42 seconds.");
  expect(field(note).props.value).toBe("Slept well");
});

it("every field has a name, and nothing is in the lightest grey", async () => {
  const checkAll = () => {
    for (const input of shown.root.findAll((node) => String(node.type) === "TextInput")) {
      expect(input.props.accessibilityLabel).toBeTruthy();
    }
    expect(JSON.stringify(shown.toJSON())).not.toContain(color.light.textTertiary);
  };
  await show(signIn);
  checkAll();
  await askForCode();
  checkAll();
  await show(<CheckInScreen route={{ params: {} }} />);
  checkAll();
  // These two are no lists.
  const others: Record<string, object> = {
    "/health-profile": { answers: {}, familyHistory: [] },
    "/medication-day": { doses: [], medications: [] },
  };
  // eslint-disable-next-line security/detect-object-injection -- a path of our own API
  reply = (path) => json(200, others[path] ?? []);
  await show(<HomeScreen />);
  expect(button("Start a check-in")).toBeTruthy();
  checkAll();
  await show(<MeScreen />);
  expect(button("Sign out")).toBeTruthy();
  checkAll();
});
