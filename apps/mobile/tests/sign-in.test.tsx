// The phone's form for signing in: what is wrong is named, and nothing is lost.

import { TEXT_LIMITS } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { color } from "@familia/tokens";
import { AccessibilityInfo, BackHandler, Linking, StyleSheet } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sizeOfCode } from "../src/lib/me/code-field";
import { notice } from "../src/lib/notice";
import { CheckInScreen } from "../src/screens/check-ins/CheckInScreen";
import { HomeScreen } from "../src/screens/HomeScreen";
import { MeScreen } from "../src/screens/PlaceScreens";
import { SignInScreen } from "../src/screens/SignInScreen";
import { colors } from "../src/ui";
import { grownBy } from "../src/ui/phone";

import {
  button,
  close,
  field,
  keyboard,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  turnOn,
  type,
  words,
} from "./helpers";

import type * as ReactNative from "./react-native";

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

// Which field has the focus, as the phone would say it.
vi.mock("react-native", async (original) => {
  const phone = await original<typeof ReactNative>();
  return {
    ...phone,
    TextInput: Object.assign(phone.NativeField.bind(null), {
      State: { currentlyFocusedInput: () => moved.focused.at(-1) ?? null },
    }),
  };
});

let sent: { path: string; body: Record<string, unknown> }[];
let reply: (path: string) => Response | Promise<Response>;
const said = vi.spyOn(notice, "show");
const announced = vi.spyOn(AccessibilityInfo, "announceForAccessibility");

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
  await close();
  vi.clearAllMocks();
});

const paths = () => sent.map(({ path }) => path);

const CODE = "2222-2222";
const FIELD = "Code from the email";
const APP_CODE = "Code from your authenticator app";
const signIn = <SignInScreen />;
const last = () => sent.at(-1);
const inField = () => field(FIELD).props.value;
/** As with a keyboard: one letter after the other. */
async function typeOut(label: string, text: string): Promise<void> {
  for (let end = 1; end <= text.length; end++) await type(label, text.slice(0, end));
}

async function askForCode(): Promise<void> {
  await show(signIn);
  await type("Email", "ada@example.com");
  await press("Send code");
}
async function askForSecondStep(): Promise<void> {
  await askForCode();
  reply = () => json(200, { secondStep: true, challengeId: "second" });
  await typeOut(FIELD, CODE);
  await press("Verify and sign in");
}
const TOKENS = { userId: "ada", accessToken: "a", refreshToken: "r" };

it("signing in blames the code only when it is the code, on the page and not in a window", async () => {
  await askForCode();
  await typeOut(FIELD, CODE);
  const answers: [() => Response | Promise<Response>, string][] = [
    [() => json(401), "That code didn't work."],
    [() => Promise.reject(new TypeError("offline")), "We don't know if that code went through."],
    [() => json(502), "We don't know if that code went through."],
    [() => json(429, {}, { "Retry-After": "42" }), "Try again in 42 seconds."],
  ];
  for (const [answer, why] of answers) {
    reply = (to) => (to === "/auth/signin/verify" ? answer() : json(200, { challengeId: "c" }));
    await press("Verify and sign in");
    expect(words()).toContain(why);
    expect(announced.mock.lastCall?.[0]).toContain(why);
    const isCode = why === answers[0]?.[1];
    if (!isCode) expect(words()).not.toContain("didn't work");
    // Only the field that is wrong says so itself.
    expect(field(FIELD).props.accessibilityHint?.includes(why) ?? false).toBe(isCode);
    expect(inField()).toBe(CODE);
  }
  expect(said).not.toHaveBeenCalled();
  await type(FIELD, "2222-222");
  expect(words()).not.toContain("Try again in 42 seconds.");
});

it("signing in can send a new code, and says so aloud", async () => {
  await askForCode();
  expect(words()).toContain("Enter the code\nWe sent it to\nada@example.com\n");
  await typeOut(FIELD, "2222");
  reply = () => json(200, { challengeId: "newer" });
  await press("Send a new code");
  expect(paths().filter((path) => path.endsWith("/start"))).toHaveLength(2);
  expect(inField()).toBe("");
  expect(words()).toContain("New code sent.");
  expect(announced.mock.lastCall).toEqual(["New code sent."]);
  await typeOut(FIELD, CODE);
  await press("Verify and sign in");
  expect(last()?.body).toMatchObject({ challengeId: "newer" });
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
  await press("Send code");
  await press("Use another email");
  expect(field("Email").props.value).toBe("ada@example.com");
});

it("signing in blames the email only when it is the email", async () => {
  await show(signIn);
  await type("Email", "ada@example");
  await press("Send code");
  expect(sent).toEqual([]);
  expect(field("Email").props.accessibilityHint).toBe("Check the email address and try again.");
  expect(moved.focused).toEqual(["Email"]);
  // It gets the focus and says it with that, so it is not said a second time.
  expect(announced).not.toHaveBeenCalled();
  // Now it has the focus already, and a screen reader would say nothing.
  await press("Send code");
  expect(announced.mock.calls).toEqual([["Check the email address and try again."]]);
  await type("Email", "ada@example.com");
  expect(words()).not.toContain("Check the email address");
  const offline = () => Promise.reject(new TypeError("offline"));
  reply = offline;
  await press("Send code");
  expect(words()).toContain("We couldn't reach our server. Check your connection and try again.");
  expect(words()).not.toContain("Check the email address");
  expect(field("Email").props.accessibilityHint).toBeUndefined();
  reply = () => json(400);
  await press("Send code");
  expect(field("Email").props.accessibilityHint).toBe("Check the email address and try again.");
  reply = () => json(200, { challengeId: "c" });
  await press("Send code");
  reply = offline;
  await press("Send a new code");
  expect(words()).toContain("We don't know if the email was sent.");
  expect(said).not.toHaveBeenCalled();
});

it("says the same for every address, and offers an account to all of them", async () => {
  await askForCode();
  expect(words()).toContain("New here? Create an account");
  expect(words()).not.toMatch(/no account|don't have an account|if you have|registered|unknown/i);
});

describe("a code", () => {
  // Those of the second kind are for after several wrong guesses.
  it.each(["12345678", "2222-2222", "ABCD-EFGH-JK23", "abcdefghjk23"])(
    "%s works, and none is sent before they say so",
    async (code) => {
      await askForCode();
      expect(button("Verify and sign in").props.disabled).toBe(true);
      await typeOut(FIELD, code);
      expect(paths()).toEqual(["/auth/signin/start"]);
      reply = () => json(200, TOKENS);
      await press("Verify and sign in");
      expect(last()).toMatchObject({ path: "/auth/signin/verify", body: { challengeId: "c" } });
      expect(held.setSession).toHaveBeenCalledExactlyOnceWith(TOKENS);
    },
  );

  it("that the phone fills in is sent by itself, once", async () => {
    await askForCode();
    reply = () => json(401);
    await type(FIELD, "12345678");
    expect(paths()).toEqual(["/auth/signin/start", "/auth/signin/verify"]);
    // It was wrong, so the next one may be of the other kind.
    await type(FIELD, "");
    await type(FIELD, "87654321");
    expect(paths()).toHaveLength(2);
    // And not one that is not whole.
    reply = () => json(200, { challengeId: "c" });
    await askForCode();
    await type(FIELD, "1234");
    expect(last()?.path).toBe("/auth/signin/start");
  });

  it("can have letters, and nothing says how long it is", async () => {
    await askForCode();
    const { props } = field(FIELD);
    expect(props.keyboardType ?? props.inputMode).toBeUndefined();
    expect(props).toMatchObject({ textContentType: "oneTimeCode", autoComplete: "one-time-code" });
    expect(props.maxLength).toBeGreaterThanOrEqual(40);
    expect(words()).not.toMatch(/digit|eight|twelve/i);
  });

  it("fits into the field on a small phone, with large text too", () => {
    const room = 360 - 64;
    for (const scale of [1, 1.3, 2]) {
      for (const length of [8, 9, 12, 14]) {
        const { fontSize, letterSpacing } = sizeOfCode(length, room, scale);
        // A digit of Mona Sans is a little more than half as wide as it is high.
        const isSmallest = letterSpacing === 0;
        if (!isSmallest) {
          expect(length * (fontSize * scale * 0.6 + letterSpacing)).toBeLessThanOrEqual(room);
        }
      }
    }
    expect(sizeOfCode(1, room, 1)).toEqual(sizeOfCode(8, room, 1));
  });
});

describe("the second step", () => {
  // From the app, two in a row, and a recovery code.
  it.each(["123456", "123456 654321", "ABCDE-FGHJK-MNPQR-STUVW"])("takes %s", async (code) => {
    await askForSecondStep();
    expect(words()).toContain("One more step");
    await typeOut(APP_CODE, code);
    expect(last()?.path).toBe("/auth/signin/verify");
    reply = () => json(200, TOKENS);
    await press("Verify and sign in");
    expect(last()?.body).toMatchObject({ challengeId: "second" });
    expect(held.setSession).toHaveBeenCalledOnce();
  });

  it("says what is wrong at the field, and waits for two codes when it asks for two", async () => {
    await askForSecondStep();
    await typeOut(APP_CODE, "123456");
    reply = () => json(401, { error: "two_codes_needed" });
    await press("Verify and sign in");
    expect(field(APP_CODE).props.value).toBe("");
    expect(field(APP_CODE).props.accessibilityHint).toContain("we need two in a row");
    const before = sent.length;
    // Only the first half of what is asked for now.
    await type(APP_CODE, "123456");
    expect(sent).toHaveLength(before);
  });

  it("goes back to the email when the sign-in has ended, and says why there", async () => {
    await askForSecondStep();
    await typeOut(APP_CODE, "123456");
    reply = () => json(401, { error: "sign_in_again" });
    await press("Verify and sign in");
    expect(field("Email").props.value).toBe("ada@example.com");
    expect(words()).toContain("This sign-in has ended.");
    expect(said).not.toHaveBeenCalled();
  });
});

describe("with the keyboard open on a small phone", () => {
  const styleOf = (node: { props: Record<string, unknown> }) =>
    StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
  /** The button is outside of what scrolls, so nothing can be in front of it. */
  const isInFoot = (label: string) => {
    let node = button(label).parent;
    while (node && String(node.type) !== "ScrollView") node = node.parent;
    return node === null;
  };
  const skyHeight = () =>
    root()
      .findAll((node) => String(node.type) === "View" && styleOf(node).overflow === "hidden")
      .map((node) => styleOf(node).height)
      .find((height) => height !== undefined);

  it.each([1, 1.3, 2])("the button stays in reach, with text of size %s", async (fontScale) => {
    await setPhone({ width: 360, height: 640, fontScale });
    await show(signIn);
    await setPhone({ width: 360, height: 640, fontScale });
    expect(isInFoot("Send code")).toBe(false);
    await keyboard("there");
    expect(isInFoot("Send code")).toBe(true);
    // The hills and the name are left of the sky, below the clock.
    expect(skyHeight()).toBe(96 + 47);
    await type("Email", "ada@example.com");
    await press("Send code");
    expect(isInFoot("Verify and sign in")).toBe(true);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await keyboard("gone");
    expect(isInFoot("Verify and sign in")).toBe(false);
    expect(skyHeight()).toBe(200 + 47);
  });

  it.each([568, 640, 667, 808, 812, 932])(
    "the sky fills its frame up to the edge, on a phone %s dp high",
    async (height) => {
      await show(signIn);
      await setPhone({ width: 360, height });
      const views = root()
        .findAll((node) => String(node.type) === "View")
        .map(styleOf);
      const lowerEnd = views.find(
        ({ position, bottom }) => position === "absolute" && Number(bottom) < 0,
      );
      const picture = views.find((style) => style.height === 200 + 47 && !style.overflow);
      const words = views.find(({ paddingBottom, gap }) => paddingBottom === 32 && gap === 8);
      expect(picture).toBeDefined();
      // Without the line with the name, which is more in any size of text.
      const drawn = Number(picture?.height) + Number(words?.paddingBottom);
      expect(drawn + Number(lowerEnd?.bottom)).toBeGreaterThanOrEqual(Number(skyHeight()));
    },
  );

  const isShown = (text: string) =>
    root().findAll((node) => String(node.type) === "Text" && node.props.children === text).length >
    0;

  it("the code field has its name in sight once the page has moved up to it", async () => {
    await setPhone({ width: 360, height: 640 });
    await askForCode();
    await setPhone({ width: 360, height: 640 });
    expect(isShown(FIELD)).toBe(false);
    await keyboard("there");
    expect(isShown(FIELD)).toBe(true);
    // Where all of it fits, the title is there and says it.
    await setPhone({ width: 390, height: 844 });
    expect(isShown(FIELD)).toBe(false);
    await setPhone({ width: 390, height: 844, fontScale: 2 });
    expect(isShown(FIELD)).toBe(true);
  });

  it("the sky is drawn smaller, with its sun, and not cut to the tops of its hills", async () => {
    await show(signIn);
    await keyboard("there");
    const views = root()
      .findAll((node) => String(node.type) === "View")
      .map(styleOf);
    const lowerEnd = views.find(
      ({ position, bottom }) => position === "absolute" && Number(bottom) < 0,
    );
    const name = 27 + 20;
    const picture = views.find(({ height }) => Number(height) > 47 && Number(height) < 96 + 47);
    // The picture, the name and the room below it are as high as the frame: nothing is cut above.
    expect(Number(picture?.height) + name + Number(lowerEnd?.bottom)).toBe(skyHeight());
    expect(Number(picture?.height)).toBeGreaterThanOrEqual(47 + 48);
  });

  it.each([
    [1, true],
    [2, false],
  ])(
    "without a connection it says so near the button, and not in red, with text of size %s",
    async (fontScale, isAtButton) => {
      await show(signIn);
      await setPhone({ width: 390, height: 844, fontScale });
      await keyboard("there");
      await type("Email", "ada@example.com");
      reply = () => Promise.reject(new TypeError("offline"));
      await press("Send code");
      const text = "We couldn't reach our server. Check your connection and try again.";
      const [line] = root().findAll(
        (node) => String(node.type) === "Text" && node.props.children === text,
      );
      expect(styleOf(line as never).color).toBe(colors.text);
      let node = line?.parent ?? null;
      while (node && String(node.type) !== "ScrollView") node = node.parent;
      // With large text it is in what scrolls, or the field would have no room.
      expect(node === null).toBe(isAtButton);
    },
  );

  /** The disc of the sun or the moon, from the top of the picture, and how much of that is cut away. */
  const disc = () => {
    const [{ cy, r } = { cy: 0, r: 0 }] = root()
      .findAll(({ props }) => typeof props.cx === "string" && Number(props.r) > 2)
      .map(({ props }) => props as { cy: number; r: number })
      .sort((a, b) => a.r - b.r);
    return { top: cy - r, bottom: cy + r };
  };

  it.each([4, 7, 12, 19])(
    "the sun and the moon keep clear of the clock and of the Dynamic Island, at %s o'clock",
    async (hour) => {
      const clock = vi.spyOn(Date.prototype, "getHours").mockReturnValue(hour);
      const clocks = [24, 47, 59, 62];
      for (const top of clocks) {
        for (const fontScale of [1, 1.3, 2]) {
          for (const is of ["gone", "there"] as const) {
            await show(
              <SafeAreaInsetsContext value={{ top, bottom: 34, left: 0, right: 0 }}>
                {signIn}
              </SafeAreaInsetsContext>,
            );
            await setPhone({ width: 390, height: 844, fontScale });
            await keyboard(is);
            // What stands above the frame isn't seen: the picture, the name and 16 below it.
            const name = grownBy(fontScale, 27) + 20;
            const views = root()
              .findAll((node) => String(node.type) === "View")
              .map(styleOf);
            const lowerEnd = views.find(
              ({ position, bottom }) => position === "absolute" && Number(bottom) < 0,
            );
            const picture = views.find(
              ({ height, overflow }) => Number(height) >= top + 48 && !overflow,
            );
            const below = is === "there" ? 20 : 32;
            const all = Number(picture?.height) + (name - 20) + below;
            const cut = Math.max(0, all + Number(lowerEnd?.bottom) - Number(skyHeight()));
            expect(disc().top - cut).toBeGreaterThanOrEqual(top + 8 - 0.5);
          }
        }
      }
      clock.mockRestore();
    },
  );

  it.each([
    // An iPhone SE and a low Android phone need the room. The others keep the sky and the name.
    [667, 1, true],
    [640, 1, true],
    // A Galaxy S23, with and without the bars of the phone, and with the next sizes of text.
    [708, 1, false],
    [756, 1, false],
    [780, 1.3, false],
    [812, 1, false],
    [844, 1.3, false],
    [844, 2, true],
  ])("on a phone %s dp high, with text of size %s, the page moves up: %s", async (...of) => {
    const [height, fontScale, isUp] = of;
    await show(signIn);
    await setPhone({ width: 360, height, fontScale });
    moved.y = 300;
    moved.scrolledTo = [];
    await keyboard("there");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(moved.scrolledTo.length > 0).toBe(isUp);
  });

  it("moves up to the field where not all of it fits", async () => {
    await show(signIn);
    await setPhone({ width: 360, height: 640 });
    moved.y = 300;
    await keyboard("there");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(moved.scrolledTo.at(-1)).toBeGreaterThan(200);
  });
});

it("the keyboard comes with the code, but not for someone who listens", async () => {
  await askForCode();
  expect(moved.focused).toEqual([FIELD]);
  await show(signIn);
  await turnOn("screenReaderChanged");
  await type("Email", "ada@example.com");
  await press("Send code");
  expect(moved.focused).toEqual([]);
});

it("opens the website to sign up, without anything that was typed", async () => {
  const open = vi.spyOn(Linking, "openURL");
  await show(signIn);
  expect(words()).toContain("create an account on our website");
  await type("Email", "ada@example.com");
  await press("New here? Create an account");
  expect(open.mock.calls).toEqual([["https://www.example.com/signup"]]);
  expect(sent).toEqual([]);
  expect(said).not.toHaveBeenCalled();
  // Without a browser, they can still go there.
  open.mockRejectedValueOnce(new Error("no browser"));
  await press("New here? Create an account");
  expect(String(said.mock.lastCall?.[1])).toContain("https://www.example.com/signup");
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
    for (const input of root().findAll((node) => String(node.type) === "TextInput")) {
      expect(input.props.accessibilityLabel).toBeTruthy();
    }
    for (const { props } of root().findAll((node) => typeof node.type === "string")) {
      // Its color, or the one of an icon.
      const { children: _, style, ...rest } = props as Record<string, unknown>;
      const now = typeof style === "function" ? style({ pressed: false }) : style;
      const all = [now, ...Object.values(rest).filter((one) => typeof one === "string")];
      expect(JSON.stringify(all)).not.toContain(color.light.textTertiary);
    }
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
