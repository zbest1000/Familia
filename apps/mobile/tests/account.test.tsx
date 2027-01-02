// What someone gets on the phone in each state of their account, with the real session
// code on a pretend phone and API.

import { t } from "@familia/copy";
import { NavigationContainer } from "@react-navigation/native";
import { AccessibilityInfo, AppState, BackHandler, Linking } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { askAnew } from "../src/lib/account";
import { setSession, signOut } from "../src/lib/api";
import { draftsInMemory, forgetInMemory, keepPage, pageInMemory } from "../src/lib/in-memory";
import { forgetLock } from "../src/lib/lock/lock";
import { notice } from "../src/lib/notice";
import { RootNavigator } from "../src/navigation/RootNavigator";

import { strict } from "./navigation";
import { phone } from "./notifications";
import { keepPin, unlock } from "./unlock";

import type { NavigationState } from "@react-navigation/native";

const { kept } = vi.hoisted(() => ({ kept: new Map<string, string>() }));
vi.mock("expo-secure-store", () => ({
  canUseBiometricAuthentication: () => false,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 2,
  getItemAsync: async (key: string) => kept.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void kept.set(key, value),
  deleteItemAsync: async (key: string) => void kept.delete(key),
}));
vi.mock("expo-constants", () => ({
  default: {
    expoConfig: {
      extra: {
        apiBaseUrl: "http://api.example.com",
        webBaseUrl: "https://www.example.com/",
        supportEmail: "help@example.com",
      },
    },
  },
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "11111111-1111-4111-8111-111111111111",
  getRandomBytes: (count: number) => new Uint8Array(count).fill(1),
}));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  // Without the warning, for each test, that this renderer is deprecated.
  IS_REACT_NATIVE_TEST_ENVIRONMENT: true,
});
/** As it is without the second setting above, and as in the app. */
const CONCURRENT = { createNodeMock: () => null, unstable_isConcurrent: true };

type State =
  | "ready"
  | "needs_details"
  | "needs_consent"
  | "needs_guardian"
  | "consent_withdrawn"
  | "restricted";

let state: State;
let offline: boolean;
/** Takes the place of the next answer about the account. */
let nextMe: (() => Response | Promise<Response>) | undefined;
let got: string[];
let shown: ReactTestRenderer;
/** Who hears that the app goes away or comes back. */
const hearing = new Set<(state: string) => void>();
const hear = (now: string) => hearing.forEach((heard) => heard(now));
const said = vi.spyOn(notice, "show");
const open = vi.spyOn(Linking, "openURL");
const announced = vi.spyOn(AccessibilityInfo, "announceForAccessibility");

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const me = (accountState: State = state) => {
  const about = { id: "ada", email: "ada@example.com", firstName: "Ada", country: "US" };
  return json(200, { ...about, consents: [], familyEnabled: false, accountState });
};

beforeEach(() => {
  state = "ready";
  offline = false;
  nextMe = undefined;
  got = [];
  kept.clear();
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", "ada");
  keepPin(kept);
  hearing.clear();
  vi.spyOn(AppState, "addEventListener").mockImplementation(((_: string, heard: typeof hear) => {
    hearing.add(heard);
    return { remove: () => void hearing.delete(heard) };
  }) as never);
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    got.push(`${request.method} ${path}`);
    if (offline) throw new TypeError("Network request failed");
    if (path === "/users/me") {
      const instead = nextMe;
      nextMe = undefined;
      return instead ? instead() : me();
    }
    if (path === "/emergency/shown") return json(200, { card: null });
    // These two are for a teen who waits too.
    if (path === "/guardians") return json(200, { guardian: null, teens: [], notices: [] });
    if (path === "/guardians/invite") return json(200, { link: null });
    if (path === "/auth/signout") return new Response(null, { status: 204 });
    if (state !== "ready") return json(403, { error: "account_not_ready", state });
    if (path === "/health-profile") return json(200, { answers: {}, familyHistory: [] });
    if (path === "/medication-day") return json(200, { doses: [], medications: [] });
    const about = { status: "active", source: "manual", sensitivity: "standard" };
    return json(200, [{ id: "1", name: "Levothyroxine", ...about }]);
  });
});
afterEach(async () => {
  await act(async () => shown.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const wait = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
/** Without a connection, a request is tried twice more, for about a second. */
const settle = () => wait(offline ? 1500 : 20);
async function start(): Promise<void> {
  await act(async () => {
    shown = create(<RootNavigator />, CONCURRENT);
  });
  await settle();
  await unlock(shown.root);
}
const words = () => JSON.stringify(shown.toJSON());
/** What Home says of the conditions, medications and allergies: that there is one of each. */
const COUNT = "1 now";
async function comeBack(): Promise<void> {
  await act(async () => {
    hear("background");
    hear("active");
  });
  await settle();
}
const button = (label: string) => {
  const [found] = shown.root.findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      // An arrow has no words to see, only a name.
      (node.props.accessibilityLabel === label ||
        node.findAll((inner) => inner.props.children === label).length > 0),
  );
  if (!found) throw new Error(`no button "${label}" in:\n${words()}`);
  return found;
};
async function press(label: string): Promise<void> {
  await act(async () => button(label).props.onPress());
  await settle();
}

const FINISH = "Finish setting up on the website";
/** The title, and what "Check again" says when nothing has changed. */
const NOT_READY: [State, string, string][] = [
  ["needs_details", FINISH, "This account isn't ready yet."],
  ["needs_consent", FINISH, "This account isn't ready yet."],
  ["needs_guardian", t("en", "teen.wait.title"), t("en", "teen.wait.notYet")],
  ["consent_withdrawn", "You withdrew your agreement", "You haven't agreed again yet."],
  ["restricted", "You can't use this account right now", "Nothing has changed."],
];

describe("what is in memory for when the phone draws the app anew", () => {
  const typed = () => draftsInMemory("ada").all.size;
  beforeEach(() => {
    keepPage("ada", { routes: [{ name: "Records", key: "r" }] } as never);
    draftsInMemory("ada").all = new Map([["note", { values: "Secretitis" }]]);
  });
  afterEach(forgetInMemory);

  it("stays while their account loads and is ready", async () => {
    await start();
    expect(pageInMemory("ada")?.routes[0]?.name).toBe("Records");
    expect(typed()).toBe(1);
  });

  it("goes away when they sign out, or when nobody is signed in", async () => {
    await start();
    await act(async () => void (await signOut()));
    expect(pageInMemory("ada")).toBeUndefined();
    expect(typed()).toBe(0);
    await act(async () => shown.unmount());
    keepPage("ada", { routes: [] } as never);
    kept.clear();
    await start();
    expect(pageInMemory("ada")).toBeUndefined();
  });

  it("goes away when the account can't be used any more", async () => {
    state = "restricted";
    await start();
    expect(pageInMemory("ada")).toBeUndefined();
    expect(typed()).toBe(0);
  });
});

it("a finished account sees its records", async () => {
  await start();
  expect(words()).toContain(COUNT);
  expect(words()).not.toContain(FINISH);
});

it("closes every page at once after they withdrew here, also without an answer", async () => {
  await start();
  expect(words()).toContain(COUNT);
  offline = true;
  await act(async () => askAnew());
  expect(words()).not.toContain(COUNT);
  await settle();
  expect(words()).not.toContain(COUNT);
  offline = false;
  state = "consent_withdrawn";
  await comeBack();
  expect(words()).toContain("You withdrew your agreement");
  expect(pageInMemory("ada")).toBeUndefined();
});

describe.each(NOT_READY)("an account that is %s", (notReady, title, still) => {
  beforeEach(() => {
    state = notReady;
  });

  it("says so, which is not an error, and asks for no health data", async () => {
    await start();
    expect(words()).toContain(title);
    expect(words()).not.toMatch(/couldn't|1 now/);
    const ofGuardians = ["GET /guardians/invite", "GET /guardians"];
    expect(got).toEqual(["GET /users/me", ...(notReady === "needs_guardian" ? ofGuardians : [])]);
    expect(said).not.toHaveBeenCalled();
  });

  it("can sign out", async () => {
    await start();
    await press("Sign out");
    expect(got).toContain("DELETE /auth/signout");
    expect(words()).toContain("AuthStack");
    expect(kept.has("familia.accessToken")).toBe(false);
    // Only the one that takes the cover away, which is there for everybody.
    expect(hearing.size).toBe(1);
  });

  it("can check again, and says when nothing has changed", async () => {
    await start();
    await press("Check again");
    expect(words()).toContain(title);
    expect(words()).toContain(still);
    offline = true;
    await press("Check again");
    expect(words()).toContain(title);
    expect(words()).toContain(
      "We couldn't reach our server. Check your internet connection, and try again.",
    );
    offline = false;
    state = "ready";
    await press("Check again");
    expect(words()).toContain(COUNT);
  });

  it("is noticed when the app comes back to the front, and so is a finished one", async () => {
    await start();
    state = "ready";
    await comeBack();
    expect(words()).toContain(COUNT);
    state = notReady;
    await comeBack();
    expect(words()).toContain(title);
    expect(words()).not.toContain(COUNT);
  });
});

it.each([
  ["needs_details", "/setup/account"],
  ["needs_consent", "/setup/account"],
  ["consent_withdrawn", "/home"],
] as const)("opens the website for %s, with nothing about the account", async (notReady, path) => {
  state = notReady;
  await start();
  await press("Open the website");
  expect(open.mock.calls).toEqual([[`https://www.example.com${path}`]]);
});

describe("a teen who waits for a guardian", () => {
  beforeEach(() => {
    state = "needs_guardian";
    strict.is = true;
  });
  afterEach(() => void (strict.is = false));

  it("can see what they agreed to and come back, and asks nothing that is refused", async () => {
    await start();
    await press(t("en", "phone.ui.agreed"));
    expect(words()).toContain(t("en", "phone.acct.privacy"));
    await act(async () => void (BackHandler as unknown as { press: () => boolean }).press());
    await press(t("en", "teen.wait.check"));
    expect(words()).toContain(t("en", "teen.wait.notYet"));
    expect(words()).not.toContain(t("en", "phone.acct.privacy"));
    expect(new Set(got)).toEqual(
      new Set(["GET /users/me", "GET /guardians", "GET /guardians/invite"]),
    );
  });

  it("goes on by itself once someone has confirmed them, and asks for a PIN first", async () => {
    kept.delete("familia.lock.pin");
    kept.delete("familia.lock.has");
    await forgetLock();
    await start();
    expect(words()).toContain(t("en", "teen.wait.title"));
    state = "ready";
    await comeBack();
    expect(words()).not.toContain(t("en", "teen.wait.title"));
    expect(words()).toContain(t("en", "phone.lock.make"));
    expect(words()).not.toContain(COUNT);
    expect(got.filter((what) => what.includes("/health"))).toEqual([]);
  });
});

it("says that someone who withdrew can agree again on the website", async () => {
  state = "consent_withdrawn";
  await start();
  expect(words()).toContain("You can agree again on our website");
  expect(words()).toContain("help@example.com");
});

it("needs no navigator while nobody knows whether the account can be used, or while it can't", async () => {
  strict.is = true;
  try {
    nextMe = () => json(500, {});
    await start();
    expect(shown.root.findAllByType(NavigationContainer)).toHaveLength(0);
    state = "restricted";
    await act(async () => shown.unmount());
    await start();
    expect(words()).toContain("You can't use this account right now");
    expect(shown.root.findAllByType(NavigationContainer)).toHaveLength(0);
  } finally {
    strict.is = false;
  }
});

describe("the page that was open before the phone drew the app anew", () => {
  const page = { index: 0, routes: [{ key: "a", name: "CycleDay" }] } as unknown as NavigationState;
  const opensWith = () =>
    (shown.root.findByType(NavigationContainer).props as { initialState?: object }).initialState;
  beforeEach(() => keepPage("ada", page));
  afterEach(forgetInMemory);

  it("is open again for the same person", async () => {
    await start();
    expect(opensWith()).toBe(page);
  });

  it("is not there for another one, after the session was refused before any page was drawn", async () => {
    nextMe = () => json(401, {});
    const signedIn = globalThis.fetch;
    vi.stubGlobal("fetch", async (request: Request) =>
      new URL(request.url).pathname === "/auth/refresh" ? json(401, {}) : signedIn(request),
    );
    await start();
    expect(words()).toContain("AuthStack");
    expect(opensWith()).toBeUndefined();
    nextMe = () =>
      json(200, { id: "ben", email: "b@example.com", firstName: "Ben", accountState: "ready" });
    await act(async () => setSession({ userId: "ben", accessToken: "b", refreshToken: "b" }));
    await settle();
    await unlock(shown.root);
    expect(words()).toContain("tablist");
    expect(opensWith()).toBeUndefined();
  });

  it("is not there for another one, after an account that can't be used", async () => {
    state = "restricted";
    await start();
    expect(pageInMemory("ada")).toBeUndefined();
  });
});

it("a restricted account gets the support address, and nothing to do on the website", async () => {
  state = "restricted";
  await start();
  expect(words()).not.toContain("Open the website");
  // Only support can help, so that is what the page offers first.
  const names = shown.root
    .findAll((node) => String(node.type) === "Pressable")
    .map((node) => String(node.props.accessibilityLabel));
  // Once, with the address below it to copy, as it is and without signs that nobody sees.
  expect(names).toEqual(["Write to support", "Check again", "Sign out"]);
  const [address] = shown.root.findAll(
    (node) => String(node.type) === "Text" && node.props.children === "help@example.com",
  );
  expect(address?.props.selectable).toBe(true);
  await press("Write to support");
  expect(open.mock.calls).toEqual([["mailto:help@example.com"]]);
});

describe("when a request is refused because the account is not ready any more", () => {
  /** The state changes between the answer about the account and the one about records. */
  const changeMeanwhile = () => {
    nextMe = () => {
      state = "needs_consent";
      return me("ready");
    };
  };

  it("shows what to do in place of the tabs", async () => {
    changeMeanwhile();
    await start();
    expect(got).toContain("GET /health/medications");
    expect(words()).toContain(FINISH);
    expect(words()).not.toMatch(/couldn't|Hello/);
    expect(said).not.toHaveBeenCalled();
  });

  it("shows nothing of the tabs either if the new state can't be asked for", async () => {
    const { api } = await import("../src/lib/api");
    await start();
    state = "consent_withdrawn";
    nextMe = () => json(429, {});
    await act(async () => void (await api.listMedications().catch(() => undefined)));
    await settle();
    expect(words()).not.toContain(COUNT);
    expect(words()).toContain("Try again in 60 seconds.");
    await press("Try again");
    expect(words()).toContain("You withdrew your agreement");
  });
});

it("an older answer doesn't replace a newer one", async () => {
  state = "needs_details";
  await start();
  let answerLate = (_: Response) => {};
  nextMe = () => new Promise<Response>((resolve) => (answerLate = resolve));
  await comeBack();
  state = "ready";
  await press("Check again");
  expect(words()).toContain(COUNT);
  await act(async () => answerLate(me("needs_details")));
  await settle();
  expect(words()).toContain(COUNT);
});

it("coming back asks again for a finished account, and changes nothing without a connection", async () => {
  await start();
  const before = got.length;
  await comeBack();
  offline = true;
  await comeBack();
  expect(words()).toContain(COUNT);
  // The records may have been changed on the website.
  expect(new Set(got.slice(before))).toEqual(
    new Set([
      "GET /users/me",
      // Whether there is news of a guardian or a teen.
      "GET /guardians",
      // Whether they want to see these two on Home.
      "GET /cycle/settings",
      "GET /weeks/home",
      // Whether there is one of today.
      "GET /health/conditions",
      "GET /health/medications",
      "GET /health/allergies",
      "GET /health/immunizations",
      "GET /health/visits",
      "GET /health/lab-results",
      "GET /health-profile",
      "GET /medication-day",
    ]),
  );
});

it("says so when the account can't be asked for at the start, and each time after", async () => {
  offline = true;
  await start();
  expect(words()).toContain(
    "We couldn't reach our server. Check your internet connection, and try again.",
  );
  expect(button("Sign out")).toBeTruthy();
  for (const _ of [1, 2]) {
    announced.mockClear();
    await press("Try again");
    expect(words()).toContain("We tried again, and it didn't work.");
    expect(announced.mock.calls).toEqual([["We tried again, and it didn't work."]]);
  }
  offline = false;
  await press("Try again");
  expect(words()).toContain(COUNT);
});

it("asks again by itself until it knows, without a word", async () => {
  offline = true;
  await start();
  offline = false;
  announced.mockClear();
  await wait(5_100);
  expect(words()).toContain(COUNT);
  expect(announced).not.toHaveBeenCalledWith("We tried again, and it didn't work.");
}, 15_000);

it("doesn't call it a missing connection when our server answers that it is broken", async () => {
  nextMe = () => json(400, { error: "bad" });
  await start();
  expect(words()).toContain("We couldn't check your account.");
  expect(words()).not.toContain("internet connection");
});

describe("the reminders of a phone that is in another time zone now", () => {
  const clock = () => vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
  const goTo = (timeZone: string) =>
    clock().mockReturnValue({ timeZone, locale: "en-US" } as Intl.ResolvedDateTimeFormatOptions);
  const local = "2999-01-01T08:00";
  const whenPlanned = () => phone.scheduled.get("water")?.content.data.at;
  beforeEach(() => {
    phone.reset();
    phone.may = { status: "granted", canAskAgain: true };
    const data = { at: "2999-01-01T13:00:00.000Z", local, zone: "America/New_York" };
    const content = { title: "Drink some water.", body: null, data };
    phone.scheduled.set("water", { identifier: "water", content, trigger: {} });
    goTo("Asia/Tokyo");
  });
  afterEach(() => {
    clock().mockRestore();
    phone.reset();
  });

  it("move with it when the app starts and comes back without a connection", async () => {
    offline = true;
    await start();
    expect(words()).toContain(
      "We couldn't reach our server. Check your internet connection, and try again.",
    );
    expect(whenPlanned()).toBe("2998-12-31T23:00:00.000Z");
    goTo("Europe/Berlin");
    await comeBack();
    expect(whenPlanned()).toBe("2999-01-01T07:00:00.000Z");
  });

  it("move before it is known who is signed in", async () => {
    nextMe = () => new Promise<Response>(() => {});
    await start();
    expect(whenPlanned()).toBe("2998-12-31T23:00:00.000Z");
  });
});

it("a screen reader hears what took the place of the tabs, and finds its title", async () => {
  await start();
  expect(announced).not.toHaveBeenCalled();
  const titleOf = () =>
    // The first one is the title of the page.
    shown.root.findAllByProps({ accessibilityRole: "header" })[0]?.findByType("Text" as never).props
      .children as string;
  state = "needs_consent";
  await comeBack();
  expect(titleOf()).toBe(FINISH);
  state = "restricted";
  await comeBack();
  expect(titleOf()).toBe("You can't use this account right now");
  expect(announced.mock.calls).toEqual([[FINISH], ["You can't use this account right now"]]);
});

it("coming back to the front shares a check that is running, unless the app was away", async () => {
  state = "needs_details";
  await start();
  const asked = () => got.filter((request) => request === "GET /users/me").length;
  const never = () => new Promise<Response>(() => {});
  const before = asked();
  nextMe = never;
  await act(async () => {
    hear("inactive");
    hear("active");
    hear("inactive");
    hear("active");
  });
  await settle();
  expect(asked()).toBe(before + 1);
  // They may have finished on the website since that question.
  state = "ready";
  await comeBack();
  expect(asked()).toBeGreaterThan(before + 1);
  expect(words()).toContain(COUNT);
});

it("what shows that it loads has a name", async () => {
  nextMe = () => new Promise<Response>(() => {});
  await start();
  await act(async () => new Promise((resolve) => setTimeout(resolve, 320)));
  const [waiting] = shown.root.findAll(
    ({ type, props }) => String(type) === "View" && props.accessibilityRole === "progressbar",
  );
  expect(waiting?.props.accessibilityLabel).toBe("Loading");
});

/** Kept on this phone, for Ada. */
function keepCard(country: string | null = "GB"): void {
  const lists = { allergies: [], medications: [], conditions: [], contacts: [] };
  const card = { ...lists, name: "Ada", country, updatedAt: "2026-05-01T10:00:00.000Z" };
  kept.set("familia.userId", "ada");
  kept.set("familia.card", "1");
  kept.set("familia.card.0", JSON.stringify({ owner: "ada", card }));
}

/** The kept card asks nobody, so there is no try without a connection to wait for. */
async function tap(label: string): Promise<void> {
  await act(async () => button(label).props.onPress());
  await wait(20);
}

describe("the kept emergency card", () => {
  // Numbers that nobody has reviewed are only in the test version.
  beforeEach(() => void vi.stubEnv("EXPO_PUBLIC_ENV", "preview"));
  afterEach(() => void vi.unstubAllEnvs());

  it.each([...NOT_READY.map(([one]) => one), "offline"] as const)(
    "opens and closes, for an account that is %s",
    async (now) => {
      keepCard();
      if (now === "offline") offline = true;
      else state = now;
      await start();
      const before = got.length;
      await tap("Open my emergency card");
      expect(words()).toContain("This is the copy");
      // The number to call is there once, and before the card.
      expect(words().match(/\["Call 999"\]/g)).toHaveLength(1);
      expect(words().indexOf("Call 999")).toBeLessThan(words().indexOf("This is the copy"));
      expect(words()).toContain("United Kingdom");
      expect(button("Another country")).toBeTruthy();
      await tap("Call 999");
      expect(open.mock.lastCall).toEqual(["tel:999"]);
      expect(got).toHaveLength(before);
      // Nothing else is in the way.
      expect(words()).not.toContain("Sign out");
      await tap("Close the card");
      expect(button("Sign out")).toBeTruthy();
    },
  );

  it("says that it knows no number when the card has no country, and asks for one", async () => {
    keepCard(null);
    offline = true;
    await start();
    await tap("Open my emergency card");
    expect(words()).toContain("This is the copy");
    expect(words()).toContain(t("en", "emergency.call.noCountry"));
    expect(words()).not.toMatch(/"Call \d/);
  });

  it("has its way back at the top, where it stays, and the Back button does the same", async () => {
    keepCard();
    offline = true;
    await start();
    await tap("Open my emergency card");
    const closing = shown.root.findAll(
      (node) =>
        String(node.type) === "Pressable" && node.props.accessibilityLabel === "Close the card",
    );
    expect(closing).toHaveLength(1);
    // Not on the part that scrolls away.
    const [scrolls] = shown.root.findAll(({ type }) => String(type) === "ScrollView");
    expect(scrolls?.findAll((node) => node === closing[0])).toEqual([]);
    expect(words().indexOf("Close the card")).toBeLessThan(words().indexOf("Call 999"));
    await act(async () => {
      expect((BackHandler as unknown as { press: () => boolean }).press()).toBe(true);
    });
    expect(button("Sign out")).toBeTruthy();
  });

  it("stays open, with its number, while the app learns who is signed in", async () => {
    keepCard();
    let answer: (response: Response) => void = () => {};
    nextMe = () => new Promise<Response>((resolve) => (answer = resolve));
    await start();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 3100)));
    expect(words()).toContain("This is taking longer than usual. Check your connection.");
    expect(button("Try again")).toBeTruthy();
    await tap("Open my emergency card");
    // They chose where they are now, and that stays too.
    await tap("Another country");
    const before = words();
    offline = true;
    await act(async () => answer(new Response(null, { status: 503 })));
    await settle();
    expect(words()).toBe(before);
    // And when the app gets through after all.
    offline = false;
    await comeBack();
    expect(words()).toBe(before);
    await tap("Close the card");
    await settle();
    expect(words()).toContain(COUNT);
  });

  it("asks again who is signed in as soon as it is closed", async () => {
    keepCard();
    offline = true;
    await start();
    await tap("Open my emergency card");
    offline = false;
    await tap("Close the card");
    await settle();
    expect(words()).toContain(COUNT);
  });

  it("is gone once they are signed out", async () => {
    keepCard();
    offline = true;
    await start();
    await tap("Open my emergency card");
    await act(async () => void (await signOut()));
    await settle();
    expect(words()).not.toContain("This is the copy");
  });

  it("is of nobody else", async () => {
    keepCard();
    kept.set("familia.userId", "grace");
    keepPin(kept, "grace");
    state = "restricted";
    await start();
    expect(() => button("Open my emergency card")).toThrow();
  });
});

it("a kept emergency card follows the one on the website, wherever they are in the app", async () => {
  keepCard();
  await start();
  expect(words()).toContain(COUNT);
  expect(got).toContain("GET /emergency/shown");
  // It was deleted there.
  expect(kept.has("familia.card")).toBe(false);
  expect(kept.has("familia.card.0")).toBe(false);
});
