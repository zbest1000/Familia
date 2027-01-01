// The whole app with its lock: what is there before it opens, what waits, and what goes on meanwhile.
// With the real session code, on a pretend phone and API.

import { t } from "@familia/copy";
import { NavigationContainer } from "@react-navigation/native";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, setSession, signOut } from "../src/lib/api";
import { turnSwitch } from "../src/lib/glance/keep";
import { ownerOf } from "../src/lib/glance/whose";
import { draftsInMemory, forgetInMemory } from "../src/lib/in-memory";
import { forgetLock } from "../src/lib/lock/lock";
import { removeCardCopy } from "../src/lib/me/card-copy";
import { notice } from "../src/lib/notice";
import { RootNavigator } from "../src/navigation/RootNavigator";
import { KeptCardScreen } from "../src/screens/me/KeptCard";

import { newPhone, phone, say } from "./glance-module";
import { button, close, goTo, press, root, show, words } from "./helpers";
import { cover, newCover, wait as later } from "./lock-module";
import { outer } from "./navigation";
import { phone as reminders } from "./notifications";
import { Linking as Address } from "./react-native";
import { changeFaces, kept, keptWith, lock, newFaces } from "./secure-store";
import { enter, keepPin, PIN, unlock } from "./unlock";

const { made } = vi.hoisted(() => ({ made: { pages: 0 } }));
vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));
vi.mock("../src/navigation/MainNavigator", async (real) => {
  const { MainNavigator } = await real<{ MainNavigator: () => React.ReactNode }>();
  return {
    MainNavigator: () => {
      made.pages++;
      return <MainNavigator />;
    },
  };
});

const ASKS = t("en", "phone.lock.title");
const MAKES = t("en", "phone.lock.make");
const IS_COPY = t("en", "phone.card.isCopy");
const CARD = t("en", "phone.home.emergency");

let offline: boolean;
/** What the API got that changes something. */
let sent: string[];
/** What a save waits for. */
let slow: Promise<void>;

const now = "2026-12-28T10:00:00.000Z";
const card = {
  ...{ name: "Ada", birthDate: null, bloodType: null, country: "GB" },
  ...{ allergies: [], medications: [], conditions: [], contacts: [], updatedAt: now },
};
const saved = {
  ...{ id: "00000000-0000-4000-8000-000000000001", userId: "ada", profileId: "p", cadence: null },
  ...{ scoredAt: now, physical: null, mental: null, energy: null, pain: 3, symptoms: [] },
  ...{ freeText: null, createdAt: now, updatedAt: now },
};
const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const settle = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const until = (isSo: () => void) =>
  vi.waitFor(async () => {
    await settle(5);
    isSo();
  });
const page = () => words().split("\n")[0];
const open = async () => {
  await show(<RootNavigator />);
  await settle();
};
const from = async (url: string) => {
  await act(async () => Address.say(url));
  await settle();
};
/** Two minutes at the back. */
const awayForLong = async () => {
  await goTo("background");
  later(120_000);
  await goTo("active");
  await settle();
};
const keepCard = (owner = "ada") => {
  kept.set("familia.card", "1");
  kept.set("familia.card.0", JSON.stringify({ owner, card }));
};
const signIn = async (userId = "ada") => {
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", userId);
  await setSession({
    userId,
    accessToken: "secret-token",
    refreshToken: "secret-refresh",
  });
};

beforeEach(async () => {
  outer.moves = true;
  offline = false;
  sent = [];
  slow = Promise.resolve();
  made.pages = 0;
  newPhone();
  newCover();
  newFaces();
  lock.isOn = false;
  kept.clear();
  keptWith.clear();
  reminders.reset();
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (offline) throw new TypeError("Network request failed");
    if (path === "/auth/signout") return new Response(null, { status: 204 });
    if (request.method !== "GET") sent.push(`${request.method} ${path}`);
    if (path === "/users/me") {
      const id = kept.get("familia.userId") ?? "ada";
      return json(200, { id, email: "a@example.com", firstName: "Ada", accountState: "ready" });
    }
    if (path === "/medication-day/actions") {
      const { medicationIds } = (await request.json()) as { medicationIds: string[] };
      const doses = medicationIds.map((medicationId) => ({
        ...{ medicationId, went: "created", state: "taken" },
      }));
      return json(200, { doses });
    }
    if (request.method === "POST") {
      await slow;
      return json(200, saved);
    }
    if (path === "/emergency/shown") return json(200, { card, hasSensitiveAllergy: false });
    if (path === "/health-profile") return json(200, { answers: {}, familyHistory: [] });
    if (path === "/reminders") return json(200, { timeZone: "UTC", reminders: [] });
    if (path === "/medication-day/coming") {
      return json(200, { now: "2027-01-04T07:00", hasTimes: false, doses: [] });
    }
    if (path === "/medication-day") {
      return json(200, { now: "2026-12-29T10:00", doses: [], medications: [] });
    }
    return json(200, []);
  });
  await forgetLock();
  await signIn();
  keepPin(kept);
});
afterEach(async () => {
  await close();
  await signOut();
  notice.clear();
  forgetInMemory();
  vi.unstubAllGlobals();
});

// The first one here, because an iPhone is asked only once for it while the app runs.
it("the address that started the app waits for the PIN", async () => {
  const start = vi.spyOn(Linking, "getInitialURL").mockResolvedValue("familia://doses");
  await open();
  expect(words()).toContain(ASKS);
  expect(made.pages).toBe(0);
  await unlock(root());
  expect(page()).toBe(t("en", "doses.title"));
  start.mockRestore();
});

describe("before it opens", () => {
  it("a start with a PIN shows only the lock page, and makes no other", async () => {
    await open();
    expect(words()).toContain(ASKS);
    expect(made.pages).toBe(0);
    expect(root().findAllByType(NavigationContainer)).toHaveLength(0);
    // Nothing says whose phone it is.
    expect(words()).not.toContain("Ada");
    await enter(root());
    expect(made.pages).toBeGreaterThan(0);
    expect(words()).not.toContain(ASKS);
  });

  it("without a PIN they make one first, to its very end", async () => {
    kept.delete("familia.lock.pin");
    kept.delete("familia.lock.has");
    await open();
    expect(words()).toContain(MAKES);
    await enter(root());
    await enter(root());
    // The quick way is offered, and the pages still wait.
    expect(words()).toContain(t("en", "phone.lock.offer.faceId"));
    expect(made.pages).toBe(0);
    await press(t("en", "action.notNow"));
    await settle();
    expect(made.pages).toBeGreaterThan(0);
  });

  it("is not asked for an account without health pages, unless there is a PIN", async () => {
    const ready = globalThis.fetch;
    vi.stubGlobal("fetch", async (request: Request) =>
      new URL(request.url).pathname === "/users/me"
        ? json(200, { id: "ada", email: "a@example.com", accountState: "needs_details" })
        : ready(request),
    );
    await open();
    expect(words()).toContain(ASKS);
    await unlock(root());
    expect(words()).toContain(t("en", "phone.finish.title"));
    await close();
    await forgetLock();
    await open();
    expect(words()).toContain(t("en", "phone.finish.title"));
    expect(words()).not.toContain(MAKES);
  });

  it("nothing opens, and nobody is signed out, while the phone can't read it", async () => {
    await open();
    await close();
    await forgetLock();
    keepPin(kept);
    // It is locked as soon as the session was read.
    const reads = vi.spyOn(kept, "get").mockImplementation((key) => {
      if (key === "familia.deviceId") lock.isOn = true;
      return Map.prototype.get.call(kept, key) as string | undefined;
    });
    await show(<RootNavigator />);
    await settle();
    expect(words()).toContain(t("en", "phone.lock.cantRead"));
    expect(made.pages).toBe(0);
    expect(kept.has("familia.accessToken")).toBe(true);
    reads.mockRestore();
    lock.isOn = false;
    await act(async () => say("unlocked"));
    await until(() => expect(words()).toContain(ASKS));
    expect(made.pages).toBe(0);
  });

  it("a PIN that is gone signs out, and says why", async () => {
    kept.delete("familia.lock.pin");
    await open();
    await until(() => expect(words()).toContain(t("en", "phone.lock.out")));
    expect(words()).toContain(t("en", "phone.lock.out.lost"));
    expect(made.pages).toBe(0);
    expect(kept.has("familia.accessToken")).toBe(false);
    expect(root().findAll(({ type }) => String(type) === "AuthStack")).toHaveLength(1);
  });

  it("so does a session that doesn't say whose it is", async () => {
    kept.delete("familia.userId");
    await open();
    await until(() => expect(words()).toContain(t("en", "phone.lock.out")));
    expect(made.pages).toBe(0);
  });
});

describe("coming back", () => {
  it("after two minutes the pages are gone, and after the PIN the same page is there", async () => {
    await open();
    await unlock(root());
    const { onStateChange } = root().findByType(NavigationContainer).props as unknown as {
      onStateChange: (state: object) => void;
    };
    const state = { index: 0, routes: [{ key: "a", name: "CycleDay" }] };
    act(() => onStateChange(state));
    draftsInMemory("ada").all = new Map([["note", { values: "Something they typed" }]]);
    await awayForLong();
    expect(words()).toContain(ASKS);
    expect(root().findAllByType(NavigationContainer)).toHaveLength(0);
    await unlock(root());
    const { initialState } = root().findByType(NavigationContainer).props as {
      initialState?: object;
    };
    expect(initialState).toBe(state);
    expect(draftsInMemory("ada").all.get("note")?.values).toBe("Something they typed");
  });

  it("a short look at another app changes nothing", async () => {
    await open();
    await unlock(root());
    await from("familia://check-in");
    await goTo("background");
    later(59_999);
    await goTo("active");
    expect(page()).toBe(t("en", "home.checkIn"));
  });

  it("the cover is lifted only after the lock page is there", async () => {
    await open();
    await unlock(root());
    await goTo("background");
    later(120_000);
    cover.calls.length = 0;
    const seen: string[] = [];
    const push = vi.spyOn(cover.calls, "push").mockImplementation((call: string) => {
      seen.push(`${call}, ${words().includes(ASKS) ? "lock" : "page"}`);
      return 0;
    });
    await goTo("active");
    push.mockRestore();
    expect(seen.at(-1)).toBe("lift, lock");
    expect(seen.filter((one) => one.startsWith("lift"))).toHaveLength(1);
  });

  it("the cover is needed again before the pages are there", async () => {
    await open();
    expect(cover.isNeeded).toBe(false);
    cover.calls.length = 0;
    const before = made.pages;
    const push = vi.spyOn(cover.calls, "push").mockImplementation((call: string) => {
      if (call === "needed") expect(made.pages).toBe(before);
      push.mockRestore();
      return 0;
    });
    await unlock(root());
    expect(cover.isNeeded).toBe(true);
    expect(made.pages).toBeGreaterThan(before);
  });

  it("the cover also goes away over the sign-in page", async () => {
    await signOut();
    await open();
    cover.calls.length = 0;
    await goTo("background");
    await goTo("active");
    expect(cover.calls).toEqual(["lift"]);
  });
});

describe("what was pressed outside", () => {
  it.each([
    ["familia://check-in", t("en", "home.checkIn")],
    ["familia://doses", t("en", "doses.title")],
    ["familia://card", t("en", "emergency.title")],
  ])("waits for the PIN, and opens once: %s", async (url, title) => {
    await open();
    await from(url);
    expect(words()).toContain(ASKS);
    // Nor does the lock page say what waits.
    expect(words()).not.toContain(title);
    expect(made.pages).toBe(0);
    await unlock(root());
    expect(page()).toBe(title);
    await awayForLong();
    await unlock(root());
    expect(page()).not.toBe(title);
  });

  it("also from Siri", async () => {
    await open();
    await act(async () => say("opened", "familia://doses"));
    await settle();
    expect(words()).toContain(ASKS);
    await unlock(root());
    expect(page()).toBe(t("en", "doses.title"));
  });

  it("a reminder that was tapped too", async () => {
    const id = "own@2026-03-02T08:00";
    const tapped = { at: "", zone: "UTC", local: "2026-03-02T08:00" };
    reminders.tap(id, tapped);
    await open();
    expect(made.pages).toBe(0);
    await unlock(root());
    expect(page()).toBe(t("en", "reminders.title"));
  });

  it("but never for whoever signs in next", async () => {
    reminders.tap("own@2026-03-02T08:00", { at: "", zone: "UTC", local: "2026-03-02T08:00" });
    await open();
    expect(words()).toContain(ASKS);
    await act(async () => void (await signOut()));
    await settle();
    await act(() => signIn("bob"));
    await settle();
    await unlock(root());
    await settle();
    expect(made.pages).toBeGreaterThan(0);
    expect(page()).not.toBe(t("en", "reminders.title"));
  });

  it("the cover is needed over the open card, and not over the lock page again", async () => {
    keepCard();
    await open();
    expect(cover.isNeeded).toBe(false);
    await press(CARD);
    expect(cover.isNeeded).toBe(true);
    await press(t("en", "phone.card.close"));
    expect(cover.isNeeded).toBe(false);
  });

  it("the button is gone as soon as the copy is removed", async () => {
    keepCard();
    await open();
    expect(button(CARD)).toBeTruthy();
    await unlock(root());
    // As "Remove it from this phone" does.
    await act(() => removeCardCopy());
    await awayForLong();
    expect(words()).toContain(ASKS);
    expect(() => button(CARD)).toThrow();
  });

  it("the kept card opens without the PIN, and leads back to the lock", async () => {
    keepCard();
    await open();
    await from("familia://card");
    expect(words()).toContain(IS_COPY);
    expect(made.pages).toBe(0);
    await press(t("en", "phone.card.close"));
    expect(words()).toContain(ASKS);
    await press(CARD);
    expect(words()).toContain(IS_COPY);
    // Anything else closes it, and then waits like before.
    await from("familia://doses");
    expect(words()).toContain(ASKS);
    await unlock(root());
    expect(page()).toBe(t("en", "doses.title"));
  });

  it("the card of somebody else never opens", async () => {
    keepCard("grace");
    await open();
    await from("familia://card");
    expect(words()).not.toContain(IS_COPY);
    expect(() => button(CARD)).toThrow();
    // It waited, as without any copy.
    await unlock(root());
    expect(page()).toBe(t("en", "emergency.title"));
  });

  it("someone who reads the card keeps it when the time is over", async () => {
    keepCard();
    await open();
    await press(CARD);
    await awayForLong();
    expect(root().findAllByType(KeptCardScreen)).toHaveLength(1);
    await press(t("en", "phone.card.close"));
    expect(words()).toContain(ASKS);
  });

  it("without a kept card there is no word about it", async () => {
    await open();
    expect(words()).not.toContain(CARD);
  });
});

describe("while it is locked", () => {
  it("the workers go on: the watch, the widgets and the reminders", async () => {
    await turnSwitch("nextDose", true);
    await turnSwitch("siri", true);
    phone.files.delete("glance");
    const id = "00000000-0000-4000-9000-000000000001";
    const action = {
      ...{ v: 1, id, owner: await ownerOf("ada"), from: "watch", n: 1, is: "mark", state: "taken" },
      ...{ tappedAt: new Date().toISOString(), timeZone: "Europe/Madrid", at: "2027-01-04T08:00" },
      medicationIds: ["00000000-0000-4000-8000-000000000001"],
    };
    await open();
    expect(words()).toContain(ASKS);
    phone.actions.set(id, { json: JSON.stringify(action), triedAt: null });
    await act(async () => say("action"));
    await until(() => expect(sent).toContain("POST /medication-day/actions"));
    await until(() => expect(phone.files.has("glance")).toBe(true));
    expect(words()).toContain(ASKS);
    expect(made.pages).toBe(0);
  });

  it("a save that runs ends, and is not sent twice", async () => {
    await open();
    await unlock(root());
    await from("familia://check-in");
    await act(async () => button("Headache").props.onPress());
    let answer = () => {};
    slow = new Promise((resolve) => (answer = resolve));
    await press(t("en", "journal.save"));
    expect(sent).toHaveLength(1);
    await awayForLong();
    expect(words()).toContain(ASKS);
    await act(async () => answer());
    await settle();
    // The lock page says nothing of it.
    expect(words()).not.toContain(t("en", "form.savedMeanwhile"));
    await unlock(root());
    await settle();
    expect(sent).toHaveLength(1);
    // The form is empty now, and they would enter it again.
    expect(words()).toContain(t("en", "form.savedMeanwhile"));
    expect(words()).toContain(t("en", "form.savedMeanwhile.about"));
  });

  it("nobody who comes after them hears of their save", async () => {
    await open();
    await unlock(root());
    await from("familia://check-in");
    await act(async () => button("Headache").props.onPress());
    let answer = () => {};
    slow = new Promise((resolve) => (answer = resolve));
    await press(t("en", "journal.save"));
    await act(async () => void (await signOut()));
    await act(async () => answer());
    await settle();
    expect(notice.now()).toBeNull();
  });

  it("a notice waits until it is open", async () => {
    await open();
    await act(async () => notice.show("Something about them"));
    expect(words()).not.toContain("Something about them");
    await unlock(root());
    expect(words()).toContain("Something about them");
  });

  it("a session that ended elsewhere ends here too, and the next person begins anew", async () => {
    await open();
    await act(async () => void (await signOut()));
    await settle();
    expect(words()).not.toContain(ASKS);
    await act(() => signIn("bob"));
    await settle();
    expect(words()).toContain(MAKES);
    expect([...kept.keys()].filter((key) => key.startsWith("familia.lock"))).toEqual([]);
    expect(made.pages).toBe(0);
  });
});

it("the tenth wrong PIN leaves nothing behind: no widget, no watch, no reminder, no draft", async () => {
  await turnSwitch("nextDose", true);
  await turnSwitch("siri", true);
  await open();
  await until(() => expect(phone.files.has("glance")).toBe(true));
  reminders.tap("own@2026-03-02T08:00", { at: "", zone: "UTC", local: "2026-03-02T08:00" });
  reminders.scheduled.set("own@2027-03-02T08:00", {} as never);
  draftsInMemory("ada").all = new Map([["note", { values: "Something they typed" }]]);
  for (let time = 0; time < 10; time++) {
    await enter(root(), "582904");
    later(3_600_000);
    await goTo("inactive");
    await goTo("active");
  }
  await until(() => expect(notice.now()?.text).toBe(t("en", "phone.lock.out.tries")));
  await settle();
  // Random numbers of this phone, which say nothing of anybody.
  const ofPhone = ["familia.deviceId", "familia.glance.salt"];
  expect([...kept.keys()].filter((key) => !ofPhone.includes(key))).toEqual([]);
  expect(phone.files.has("glance")).toBe(false);
  expect(reminders.scheduled.size).toBe(0);
  expect(reminders.tapped).toBeNull();
  expect(draftsInMemory("ada").all.size).toBe(0);
  expect(made.pages).toBe(0);
});

describe("the quick way, in the whole app", () => {
  const withQuick = async () => {
    await forgetLock();
    await open();
    await enter(root());
    await enter(root());
    await press(t("en", "phone.lock.use.faceId"));
    await settle();
    expect(made.pages).toBeGreaterThan(0);
  };

  it("opens by itself when they come back", async () => {
    await withQuick();
    made.pages = 0;
    await awayForLong();
    await settle();
    expect(words()).not.toContain(ASKS);
    expect(made.pages).toBeGreaterThan(0);
  });

  it("goes off if somebody added a face, and the PIN still works", async () => {
    await withQuick();
    changeFaces();
    await awayForLong();
    await settle();
    expect(words()).toContain(t("en", "phone.lock.changed.faceId"));
    expect(() => button(t("en", "phone.lock.use.faceId"))).toThrow();
    await enter(root(), PIN);
    expect(words()).not.toContain(ASKS);
  });
});

it("the API is asked for nothing of theirs but what the workers need", async () => {
  const conditions = vi.spyOn(api, "listConditions");
  await open();
  expect(conditions).not.toHaveBeenCalled();
});
