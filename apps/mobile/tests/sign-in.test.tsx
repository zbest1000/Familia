// The phone's forms for signing in and up: what is wrong is named, and nothing is lost.

import { TEXT_LIMITS } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { color } from "@familia/tokens";
import { Alert } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CheckInScreen } from "../src/screens/CheckInScreen";
import { HomeScreen } from "../src/screens/HomeScreen";
import { SignInScreen } from "../src/screens/SignInScreen";
import { SignUpScreen } from "../src/screens/SignUpScreen";

import type { ReactElement } from "react";

const held = vi.hoisted(() => ({ api: undefined as unknown, setSession: vi.fn() }));
vi.mock("../src/lib/api", () => ({
  get api() {
    return held.api;
  },
  setSession: held.setSession,
  signOut: vi.fn(),
  clearSession: vi.fn(),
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
    shown = create(screen);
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
const lastSaid = () => String(said.mock.lastCall?.[1]);
const paths = () => sent.map(({ path }) => path);

const CODE = "2222-2222";
const signIn = <SignInScreen onSwitchToSignUp={() => {}} />;
const signUp = <SignUpScreen onSwitchToSignIn={() => {}} />;
const FORMS = [
  ["in", signIn, "/auth/signin/verify", "Verify and sign in"],
  ["up", signUp, "/auth/signup/verify", "Verify and create account"],
] as const;

async function askForCode(screen: ReactElement): Promise<void> {
  await show(screen);
  if (screen === signUp) await type("First name", "Ada");
  await type("Email", "ada@example.com");
  await press("Send code");
  await type("Code sent to ada@example.com", CODE);
}

it.each(FORMS)(
  "signing %s blames the code only when it is the code",
  async (_, screen, path, verify) => {
    await askForCode(screen);
    const answers: [() => Response | Promise<Response>, string][] = [
      [() => json(401), "That code didn't work."],
      [() => Promise.reject(new TypeError("offline")), "We don't know if that code went through."],
      [() => json(502), "We don't know if that code went through."],
      [() => json(429, {}, { "Retry-After": "42" }), "Try again in 42 seconds."],
    ];
    for (const [answer, words] of answers) {
      reply = (to) => (to === path ? answer() : json(200, { challengeId: "c" }));
      await press(verify);
      expect(lastSaid()).toContain(words);
      if (words !== answers[0]?.[1]) expect(lastSaid()).not.toContain("didn't work");
    }
  },
);

it.each(FORMS)("signing %s can send a new code", async (_, screen) => {
  await askForCode(screen);
  await press("Send a new code");
  expect(paths().filter((path) => path.endsWith("/start"))).toHaveLength(2);
  expect(field("Code sent to ada@example.com").props.value).toBe("");
  expect(lastSaid()).toBe("We sent a new code to ada@example.com.");
});

it.each(FORMS)("signing %s blames the email only when it is the email", async (_, screen) => {
  await show(screen);
  if (screen === signUp) await type("First name", "Ada");
  await type("Email", "ada@example.com");
  const offline = () => Promise.reject(new TypeError("offline"));
  reply = offline;
  await press("Send code");
  expect(lastSaid()).toMatch(/^We couldn't start sign-(in|up)\. Try again\.$/);
  reply = () => json(400);
  await press("Send code");
  expect(lastSaid()).toBe("Check the email address and try again.");
  reply = () => json(200, { challengeId: "c" });
  await press("Send code");
  reply = offline;
  await press("Send a new code");
  expect(lastSaid()).toContain("We don't know if the email was sent.");
});

it("signing up says that there is an account already", async () => {
  await askForCode(signUp);
  reply = () => json(409);
  await press("Verify and create account");
  expect(lastSaid()).toContain("There is already an account for ada@example.com.");
});

it("signing up checks the names before a code is sent, and keeps them on the way back", async () => {
  await show(signUp);
  await type("Email", "ada@example.com");
  await type("First name", "   ");
  await press("Send code");
  expect(lastSaid()).toBe("Write your first name.");
  await type("First name", " Ada ");
  await type("Last name (optional)", "x".repeat(TEXT_LIMITS.personName + 1));
  await press("Send code");
  expect(lastSaid()).toContain('"Last name" is too long. It can have up to 100');
  expect(sent).toEqual([]);
  await type("Last name (optional)", "Example");
  await press("Send code");
  await press("Change your details");
  expect(field("First name").props.value).toBe(" Ada ");
  expect(field("Last name (optional)").props.value).toBe("Example");
  await press("Send code");
  await type("Code sent to ada@example.com", CODE);
  await press("Verify and create account");
  expect(sent.at(-1)?.body).toMatchObject({ firstName: "Ada", lastName: "Example" });
});

it("a check-in says when its note is too long, or when to try again", async () => {
  await show(<CheckInScreen />);
  const note = "Anything else (optional)";
  await type(note, "x".repeat(TEXT_LIMITS.checkInNote + 1));
  await press("Save check-in");
  expect(lastSaid()).toContain('"Anything else" is too long.');
  expect(sent).toEqual([]);
  await type(note, "Slept well");
  reply = () => json(429, {}, { "Retry-After": "42" });
  await press("Save check-in");
  expect(lastSaid()).toContain("Try again in 42 seconds.");
  expect(field(note).props.value).toBe("Slept well");
});

it("every field has a name, and nothing is in the lightest grey", async () => {
  const checkAll = () => {
    for (const input of shown.root.findAll((node) => String(node.type) === "TextInput")) {
      expect(input.props.accessibilityLabel).toBeTruthy();
    }
    expect(JSON.stringify(shown.toJSON())).not.toContain(color.light.textTertiary);
  };
  for (const [, screen] of FORMS) {
    await show(screen);
    checkAll();
    await askForCode(screen);
    checkAll();
  }
  await show(<CheckInScreen />);
  checkAll();
  reply = (path) => (path === "/users/me" ? json(200, { firstName: "Ada" }) : json(200, []));
  await show(<HomeScreen />);
  expect(button("Sign out")).toBeTruthy();
  checkAll();
});
