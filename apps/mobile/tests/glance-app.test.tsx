// When the running app writes what the widgets show, and when it wipes it: with the real pages and
// the real session code, on a pretend iPhone that has the module.

import { AppState } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, setSession, signOut } from "../src/lib/api";
import { forget, turnSwitch } from "../src/lib/glance/keep";
import { ownerOf } from "../src/lib/glance/whose";
import { RootNavigator } from "../src/navigation/RootNavigator";

import { newPhone, phone, say } from "./glance-module";
import { close, comeBack, show } from "./helpers";
import { kept, lock } from "./secure-store";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));
vi.mock("../src/navigation/MainNavigator", () => ({ MainNavigator: "MainNavigator" }));

let offline: boolean;
/** What the API says when the session is to be renewed. Null: it doesn't have to be. */
let renewal: number | null;
let state: string;
/** The actions that the API got, with the token that each came with. */
let marked: { id: unknown; as: string | null }[];

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const wait = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const until = (isSo: () => void) =>
  vi.waitFor(async () => {
    await wait(5);
    isSo();
  });
const open = async () => {
  await show(<RootNavigator />);
  await wait(20);
};
const theirs = () => ["glance", "doses"].filter((name) => phone.files.has(name as never));
const writes = () => phone.calls.filter((one) => one === "write glance").length;
/** All that was done, but for looking whether something from the watch is too old. */
const done = () => phone.calls.filter((one) => one !== "actions" && one !== "read settled");
/** Everything that was begun is done. */
const quiet = async () => {
  await wait(30);
  phone.calls.length = 0;
};

/** Pressed on the watch just now, and kept by the native part. */
const pressed = async (tappedAt = new Date()) => {
  const id = "00000000-0000-4000-9000-000000000001";
  const action = {
    ...{ v: 1, id, owner: await ownerOf("ada"), from: "watch", n: 1, is: "mark", state: "taken" },
    ...{ tappedAt: tappedAt.toISOString(), timeZone: "Europe/Madrid", at: "2027-01-04T08:00" },
    medicationIds: ["00000000-0000-4000-8000-000000000001"],
  };
  phone.actions.set(id, { json: JSON.stringify(action), triedAt: null });
  return id;
};

const signIn = () => {
  kept.set("familia.accessToken", "secret-token");
  kept.set("familia.refreshToken", "secret-refresh");
  kept.set("familia.userId", "ada");
};

beforeEach(async () => {
  offline = false;
  renewal = null;
  state = "ready";
  marked = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (offline) throw new TypeError("Network request failed");
    if (path === "/users/me") {
      return json(200, {
        id: "ada",
        email: "ada@example.com",
        firstName: "Ada",
        accountState: state,
      });
    }
    if (path === "/auth/refresh") return json(renewal ?? 500, {});
    if (path === "/medication-day/actions" && renewal !== null) return json(401, {});
    if (path === "/medication-day/actions") {
      const { id, medicationIds } = (await request.json()) as {
        id: string;
        medicationIds: string[];
      };
      marked.push({ id, as: request.headers.get("Authorization") });
      const doses = medicationIds.map((medicationId) => ({
        ...{ medicationId, went: "created", state: "taken" },
      }));
      return json(200, { doses });
    }
    if (path === "/medication-day/coming") {
      return json(200, { now: "2027-01-04T07:00", hasTimes: false, doses: [] });
    }
    return json(200, []);
  });
  newPhone();
  await forget("signedOut");
  newPhone();
  kept.clear();
  signIn();
  await setSession({
    userId: "ada",
    accessToken: "secret-token",
    refreshToken: "secret-refresh",
  } as never);
  await turnSwitch("nextDose", true);
  await turnSwitch("siri", true);
  expect(theirs()).toEqual(["glance", "doses"]);
  phone.calls.length = 0;
});
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

describe("it is written", () => {
  it("when the app opens", async () => {
    phone.files.delete("glance");
    await open();
    await until(() => expect(phone.files.has("glance")).toBe(true));
  });

  it.each([
    ["the app comes to the front", () => comeBack()],
    ["something was saved", () => act(async () => void (await api.undoLateDoses("an-id")))],
    ["the phone is in another time zone", () => act(async () => say("zoneChanged"))],
  ])("when %s", async (_, happens) => {
    await open();
    await quiet();
    expect(writes()).toBe(0);
    await happens();
    await until(() => expect(writes()).toBeGreaterThan(0));
  });

  it("no more once the pages are gone", async () => {
    await open();
    await quiet();
    await close();
    await comeBack();
    await act(async () => void (await api.undoLateDoses("an-id")));
    say("zoneChanged");
    await wait(20);
    expect(writes()).toBe(0);
  });
});

describe("it is wiped", () => {
  it("while the account can't be used, and is there again after that", async () => {
    await open();
    state = "restricted";
    await comeBack();
    await until(() => expect(theirs()).toEqual([]));
    await quiet();
    expect(theirs()).toEqual([]);

    state = "ready";
    await comeBack();
    await until(() => expect(theirs()).toEqual(["glance", "doses"]));
  });

  it("at the next look at the app, if it could not be removed at first", async () => {
    await open();
    state = "restricted";
    phone.fails.set("remove glance", "failed");
    await comeBack();
    await until(() => expect(theirs()).toEqual(["glance"]));
    await comeBack();
    expect(theirs()).toEqual(["glance"]);

    phone.fails.clear();
    await comeBack();
    await until(() => expect(theirs()).toEqual([]));
    // And then there is nothing more to do.
    await quiet();
    await comeBack();
    await wait(20);
    expect(done()).toEqual([]);
  });

  it("not while the account is not known", async () => {
    const before = new Map(phone.files);
    offline = true;
    await open();
    await comeBack();
    await wait(20);
    expect(phone.files).toEqual(before);
    expect(done()).toEqual([]);
  });

  it("at a start without anyone", async () => {
    for (const name of ["accessToken", "refreshToken", "userId"]) kept.delete(`familia.${name}`);
    await open();
    await until(() => expect(phone.files.size).toBe(0));
    expect(kept.has("familia.glance.switches")).toBe(false);
  });
});

it("what was pressed on the watch waits while the account can't be used, and is sent after that", async () => {
  await open();
  state = "restricted";
  await comeBack();
  await until(() => expect(theirs()).toEqual([]));
  const id = await pressed();
  await act(async () => say("action"));
  await quiet();
  expect(marked).toEqual([]);

  state = "ready";
  await comeBack();
  await until(() => expect(phone.actions.size).toBe(0));
  expect(marked).toEqual([{ id, as: "Bearer secret-token" }]);
});

it.each([400, 404, 410, 429, 500])(
  "what was pressed on the watch stays if the session can't be renewed now: %s",
  async (status) => {
    renewal = status;
    await pressed();
    await open();
    await wait(30);
    // Nobody has judged the action itself.
    expect(phone.actions.size).toBe(1);
    expect(phone.told.size).toBe(0);

    renewal = null;
    await comeBack();
    await until(() => expect(phone.actions.size).toBe(0));
    expect(marked).toHaveLength(1);
  },
);

describe("what was pressed more than 7 days ago goes", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const old = () => pressed(new Date(Date.now() - 9 * DAY));
  const waits = () => phone.actions.size;

  it("at a start without a connection", async () => {
    await old();
    offline = true;
    await open();
    await until(() => expect(waits()).toBe(0));
    expect(theirs()).toEqual(["glance", "doses"]);
  });

  it("when the app comes to the front, while the account is not known", async () => {
    offline = true;
    await open();
    await old();
    await comeBack();
    await until(() => expect(waits()).toBe(0));
  });

  it("when the app comes to the front, while the account can't be used", async () => {
    await open();
    state = "restricted";
    await comeBack();
    await until(() => expect(theirs()).toEqual([]));
    await quiet();
    await old();
    await comeBack();
    await until(() => expect(waits()).toBe(0));
  });

  it("and not one of today", async () => {
    offline = true;
    await pressed();
    await open();
    await comeBack();
    await wait(30);
    expect(waits()).toBe(1);
  });
});

describe("when the phone is unlocked, also while the app stays at the back", () => {
  afterEach(() => {
    lock.isOn = false;
    AppState.currentState = "active";
  });

  it("keeps what it could not keep while it was locked", async () => {
    await open();
    AppState.currentState = "background";
    lock.isOn = true;
    await setSession({
      userId: "ada",
      accessToken: "new-token",
      refreshToken: "new-refresh",
    } as never);
    expect(kept.get("familia.refreshToken")).toBe("secret-refresh");

    lock.isOn = false;
    await act(async () => say("unlocked"));
    await until(() => expect(kept.get("familia.refreshToken")).toBe("new-refresh"));
    expect(kept.get("familia.accessToken")).toBe("new-token");
  });

  it("keeps nothing once nobody is signed in", async () => {
    await open();
    await act(async () => void (await signOut()));
    const before = new Map(kept);
    await act(async () => say("unlocked"));
    await wait(20);
    expect(kept).toEqual(before);
  });

  it("finds out who is signed in, if that could not be read at the start", async () => {
    AppState.currentState = "background";
    lock.isOn = true;
    await open();
    await quiet();
    expect(writes()).toBe(0);
    expect(theirs()).toEqual(["glance", "doses"]);

    // It says so while it is still locked for the app: then nothing is known, and nothing goes.
    await act(async () => say("unlocked"));
    await wait(20);
    expect(theirs()).toEqual(["glance", "doses"]);

    lock.isOn = false;
    await act(async () => say("unlocked"));
    await until(() => expect(writes()).toBeGreaterThan(0));
    expect(theirs()).toEqual(["glance", "doses"]);
  });

  it("sends what was pressed on the watch, also if the app was started while it was locked", async () => {
    AppState.currentState = "background";
    const id = await pressed();
    lock.isOn = true;
    phone.isUnlocked = false;
    await open();
    await act(async () => say("action"));
    await quiet();
    expect(marked).toEqual([]);
    expect(phone.actions.size).toBe(1);

    lock.isOn = false;
    phone.isUnlocked = true;
    await act(async () => say("unlocked"));
    await until(() => expect(phone.actions.size).toBe(0));
    expect(marked).toEqual([{ id, as: "Bearer secret-token" }]);
    expect(phone.told.get(id)).toBe("saved");
  });
});
