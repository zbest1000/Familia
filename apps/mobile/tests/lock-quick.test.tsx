// The lock without its pages: what opens it, what doesn't, and what the phone keeps meanwhile.

import { AppState as RealAppState, Platform } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAll } from "../src/lib/at-sign-out";
import { onErrand } from "../src/lib/lock/away";
import { NO_TRIES, readGrace, readPin, readTries, writeTries } from "../src/lib/lock/kept";
import {
  changePin,
  confirmPin,
  forgetLock,
  makePin,
  readLock,
  setGrace,
  tryPin,
  tryQuick,
  turnQuick,
  useGrace,
  useLock,
  useLockWatch,
  useQuickOn,
  type LockView,
} from "../src/lib/lock/lock";
import { canQuick } from "../src/lib/lock/quick";
import { notice } from "../src/lib/notice";

import { AuthenticationType, kinds } from "./local-authentication";
import { cover, newCover, startPhone, wait } from "./lock-module";
import {
  asksToKeep,
  changeFaces,
  faces,
  kept,
  keptWith,
  lock,
  newFaces,
  setItemAsync,
} from "./secure-store";

import type { AppState as StandIn } from "./react-native";

const AppState = RealAppState as unknown as typeof StandIn;

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  IS_REACT_NATIVE_TEST_ENVIRONMENT: true,
});

const { who } = vi.hoisted(() => ({
  who: { id: "ada" as string | null, hears: new Set<(token: string | null) => void>() },
}));
vi.mock("../src/lib/api", () => ({
  getUserId: () => who.id,
  onAuthChange: (fn: (token: string | null) => void) => {
    who.hears.add(fn);
    return () => who.hears.delete(fn);
  },
}));

const PIN = "402817";
const OTHER = "135790";

let view: LockView;
/** As the pages in Me see them. */
let inMe: { isQuick: boolean; grace: number };
const isQuickOn = () => inMe.isQuick;
let page: ReactTestRenderer;
function Watch() {
  view = useLock();
  inMe = { isQuick: useQuickOn(), grace: useGrace() };
  useLockWatch();
  return null;
}
/** The app is closed and opened again: nothing that it had in memory is there. */
async function start(id = "ada"): Promise<void> {
  who.id = id;
  who.hears.forEach((hear) => hear("another token"));
  // As another one who was there before, so that it reads anew.
  who.id = null;
  who.hears.forEach((hear) => hear(null));
  who.id = id;
  await act(() => readLock(id));
}
const doing = async <T,>(job: () => Promise<T>): Promise<T> => {
  let got: T;
  await act(async () => void (got = await job()));
  return got!;
};
const go = (state: string) => act(async () => AppState.say(state));
async function away(ms: number): Promise<void> {
  await go("background");
  wait(ms);
  await go("active");
}
const SECRET = "familia.lock.quick";

beforeEach(async () => {
  kept.clear();
  keptWith.clear();
  lock.isOn = false;
  newFaces();
  newCover();
  who.id = "ada";
  AppState.currentState = "active";
  await act(async () => void (page = create(<Watch />)));
  await start();
  setItemAsync.mockClear();
});
afterEach(async () => {
  await act(() => forgetLock().catch(() => undefined));
  await act(async () => page.unmount());
  Platform.OS = "ios";
  asksToKeep.is = false;
  kinds.list = [AuthenticationType.FACIAL_RECOGNITION];
  notice.clear();
  vi.restoreAllMocks();
});

const withPin = async () => {
  await doing(() => makePin("ada", PIN));
  expect(view.is).toBe("open");
};
const locked = async () => {
  await withPin();
  await start();
  expect(view.is).toBe("locked");
};

describe("making a PIN", () => {
  it("opens, and keeps only a hash of it, only here", async () => {
    expect(view).toEqual({ is: "none" });
    await withPin();
    expect([...kept.keys()].sort()).toEqual(["familia.lock.has", "familia.lock.pin"]);
    expect([...kept.values()].join()).not.toContain(PIN);
    expect(keptWith.get("familia.lock.pin")?.keychainAccessible).toBe("whenUnlockedThisDeviceOnly");
    expect(setItemAsync.mock.calls.map(([key]) => key)).toEqual([
      "familia.lock.pin",
      "familia.lock.has",
    ]);
  });

  it("refuses a weak one, and one that is none", async () => {
    for (const no of ["123456", "40281", ""]) {
      await expect(doing(() => makePin("ada", no))).rejects.toThrow();
    }
    expect(view.is).toBe("none");
    expect(kept.size).toBe(0);
  });

  it("leaves nothing if the phone can't keep all of it", async () => {
    setItemAsync.mockImplementationOnce(async (key, value) => void kept.set(key, value));
    setItemAsync.mockRejectedValueOnce(new Error("full"));
    await expect(doing(() => makePin("ada", PIN))).rejects.toThrow();
    expect(view.is).toBe("none");
    expect(kept.size).toBe(0);
  });

  it("works only if there is none", async () => {
    await locked();
    await expect(doing(() => makePin("ada", OTHER))).rejects.toThrow();
    expect(view.is).toBe("locked");
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "right" });
    await expect(doing(() => makePin("ada", OTHER))).rejects.toThrow();
  });

  it("is for who is signed in, also at its end", async () => {
    setItemAsync.mockImplementationOnce(async () => void (who.id = "bob"));
    await expect(doing(() => makePin("ada", PIN))).rejects.toThrow();
    expect(view.is).not.toBe("open");
    expect(kept.size).toBe(0);
  });
});

describe("what is found at a start", () => {
  it("is a lock, with the PIN of this person", async () => {
    await locked();
    expect(view).toEqual({
      ...{ is: "locked", quick: false, quickChanged: false, tries: NO_TRIES },
    });
  });

  it("is lost, if they had one and it isn't here", async () => {
    await withPin();
    for (const broken of [null, "{"]) {
      if (broken) kept.set("familia.lock.pin", broken);
      else kept.delete("familia.lock.pin");
      await start();
      expect(view).toEqual({ is: "lost" });
    }
  });

  it("is nothing for someone else, and that of the one before goes", async () => {
    await withPin();
    await start("bob");
    expect(view).toEqual({ is: "none" });
    expect(kept.size).toBe(0);
  });

  it("goes on with signing out after ten tries, whatever else is there", async () => {
    await withPin();
    await writeTries({ count: 10, last: null });
    for (const key of ["familia.lock.none", "familia.lock.pin", "familia.lock.has"]) {
      kept.delete(key);
      await start();
      expect(view).toEqual({ is: "signingOut" });
    }
  });

  it("opens nothing if the phone can't read it, and reads again", async () => {
    await withPin();
    lock.isOn = true;
    await start();
    expect(view).toEqual({ is: "cantRead" });
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "cantCheck" });
    lock.isOn = false;
    await act(() => readLock("ada"));
    expect(view.is).toBe("locked");
  });

  it("reading again never closes or opens anything", async () => {
    await withPin();
    await act(() => readLock("ada"));
    expect(view.is).toBe("open");
  });
});

describe("trying a PIN", () => {
  it("opens with the right one, and forgets the wrong ones", async () => {
    await locked();
    expect(await doing(() => tryPin(OTHER))).toMatchObject({ is: "wrong", tries: { count: 1 } });
    expect(view).toMatchObject({ is: "locked", tries: { count: 1 } });
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "right" });
    expect(view).toEqual({ is: "open" });
    expect(await readTries()).toEqual(NO_TRIES);
  });

  it("counts before it checks, so that closing the app gives no free try", async () => {
    await locked();
    const trying = doing(() => tryPin(OTHER));
    // The hash begins after the screen has drawn.
    await Promise.resolve();
    await trying;
    const counted = setItemAsync.mock.calls.filter(([key]) => key === "familia.lock.tries");
    expect(counted).toHaveLength(1);
    setItemAsync.mockRejectedValueOnce(new Error("full"));
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "cantCheck" });
    expect(view.is).toBe("locked");
  });

  it("checks once if the last digit is pressed twice", async () => {
    await locked();
    await doing(() => Promise.all([tryPin(OTHER), tryPin(OTHER)]));
    expect(await readTries()).toMatchObject({ count: 1 });
  });

  it("waits after the third, and a restart doesn't make it shorter", async () => {
    await locked();
    for (let count = 1; count <= 3; count++) await doing(() => tryPin(OTHER));
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "wait", ms: 30_000 });
    wait(20_000);
    await start();
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "wait", ms: 10_000 });
    startPhone();
    await start();
    wait(1000);
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "wait", ms: 29_000 });
    // Only once for each start of the phone.
    await start();
    wait(29_000);
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "right" });
  });

  it("signs out with the tenth wrong one, and checks none after it", async () => {
    await locked();
    for (let count = 1; count <= 9; count++) {
      expect(await doing(() => tryPin(OTHER))).toMatchObject({ is: "wrong" });
      wait(3_600_000);
    }
    expect(await doing(() => tryPin(OTHER))).toEqual({ is: "out" });
    expect(view).toEqual({ is: "signingOut" });
    expect(await doing(() => tryPin(PIN))).not.toEqual({ is: "right" });
    expect(await readTries()).toMatchObject({ count: 10 });
  });

  it("opens nothing for someone else who is signed in by then", async () => {
    await locked();
    const trying = doing(() => tryPin(PIN));
    who.id = "bob";
    expect(await trying).toEqual({ is: "cantCheck" });
    expect(view.is).not.toBe("open");
  });

  it("only looks, for Me, and shares the count", async () => {
    await withPin();
    expect(await doing(() => confirmPin(PIN))).toEqual({ is: "right" });
    for (let count = 1; count <= 3; count++) await doing(() => confirmPin(OTHER));
    expect(await doing(() => confirmPin(PIN))).toMatchObject({ is: "wait" });
    expect(await doing(() => changePin(PIN, OTHER))).toMatchObject({ is: "wait" });
    expect(await doing(() => turnQuick(true, PIN))).toMatchObject({ is: "wait" });
    expect(view.is).toBe("open");
    await away(60_000);
    expect(view).toMatchObject({ is: "locked", tries: { count: 3 } });
    expect(await doing(() => confirmPin(PIN))).toEqual({ is: "right" });
    expect(view.is).toBe("locked");
  });
});

describe("changing the PIN", () => {
  it("needs the old one", async () => {
    await withPin();
    expect(await doing(() => changePin(OTHER, "975310"))).toMatchObject({ is: "wrong" });
    await expect(doing(() => changePin(PIN, "111111"))).rejects.toThrow();
    expect(await doing(() => changePin(PIN, OTHER))).toEqual({ is: "right" });
    await start();
    expect(await doing(() => tryPin(PIN))).toMatchObject({ is: "wrong" });
    expect(await doing(() => tryPin(OTHER))).toEqual({ is: "right" });
  });

  it("leaves the quick way as it was, and the old PIN if the new one can't be kept", async () => {
    await withPin();
    await doing(() => turnQuick(true, PIN));
    const { quick } = (await readPin())!;
    await doing(() => changePin(PIN, OTHER));
    expect((await readPin())?.quick).toBe(quick);
    // The count is kept first, and then the PIN.
    setItemAsync.mockImplementationOnce(async (key, value) => void kept.set(key, value));
    setItemAsync.mockRejectedValueOnce(new Error("full"));
    await expect(doing(() => changePin(OTHER, PIN))).rejects.toThrow();
    expect(await doing(() => confirmPin(OTHER))).toEqual({ is: "right" });
  });
});

describe("the quick way", () => {
  const withQuick = async () => {
    await withPin();
    expect(await doing(() => turnQuick(true, PIN))).toEqual({ is: "right" });
    await start();
    expect(view).toMatchObject({ is: "locked", quick: true });
    faces.asked = 0;
  };

  it("has the name that people know", async () => {
    expect(await canQuick()).toBe("faceId");
    kinds.list = [AuthenticationType.FINGERPRINT];
    expect(await canQuick()).toBe("touchId");
    Platform.OS = "android";
    expect(await canQuick()).toBe("android");
    faces.isThere = false;
    expect(await canQuick()).toBeNull();
  });

  it("is a secret behind the face, and only its hash lies beside the PIN", async () => {
    await withQuick();
    const secret = kept.get(SECRET)!;
    expect(secret).toHaveLength(64);
    expect(kept.get("familia.lock.pin")).not.toContain(secret);
    expect(keptWith.get(SECRET)).toMatchObject({
      requireAuthentication: true,
      keychainAccessible: "whenPasscodeSet",
      keychainService: SECRET,
    });
  });

  it("opens, and forgets the wrong tries", async () => {
    await withQuick();
    for (let count = 1; count <= 4; count++) await doing(() => tryPin(OTHER));
    // While a wait runs, a face is not guessing.
    expect(await doing(tryQuick)).toBe("yes");
    expect(view.is).toBe("open");
    expect(await readTries()).toEqual(NO_TRIES);
  });

  it.each(["cancelled", "notRecognized", "lockedOut"] as const)(
    "%s opens nothing, turns nothing off and counts nothing",
    async (says) => {
      await withQuick();
      faces.says = says;
      expect(await doing(tryQuick)).toBe("no");
      expect(view).toEqual({
        ...{ is: "locked", quick: true, quickChanged: false, tries: NO_TRIES },
      });
      faces.says = "yes";
      expect(await doing(tryQuick)).toBe("yes");
    },
  );

  it.each([
    ["a face was added", changeFaces],
    ["another secret is there", () => void kept.set(SECRET, "ab".repeat(32))],
  ])("goes off if %s", async (_, change) => {
    await withQuick();
    change();
    expect(await doing(tryQuick)).toBe("changed");
    expect(view).toMatchObject({ is: "locked", quick: false, quickChanged: true });
    expect(kept.has(SECRET)).toBe(false);
    expect(await doing(tryQuick)).toBe("no");
    await start();
    expect(view).toMatchObject({ is: "locked", quick: false });
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "right" });
  });

  it("can't be turned on without the PIN", async () => {
    await withPin();
    expect(await doing(() => turnQuick(true, OTHER))).toMatchObject({ is: "wrong" });
    expect(faces.asked).toBe(0);
    expect(isQuickOn()).toBe(false);
    expect(kept.has(SECRET)).toBe(false);
  });

  it("leaves no secret if turning it on fails, on both phones", async () => {
    await withPin();
    faces.says = "cancelled";
    for (const isAndroid of [false, true]) {
      Platform.OS = isAndroid ? "android" : "ios";
      asksToKeep.is = isAndroid;
      expect(await doing(() => turnQuick(true, PIN))).toEqual({ is: "refused" });
      expect(kept.has(SECRET)).toBe(false);
      expect(isQuickOn()).toBe(false);
    }
  });

  it("asks once when it is turned on, and goes off at once", async () => {
    await withPin();
    for (const isAndroid of [false, true]) {
      Platform.OS = isAndroid ? "android" : "ios";
      asksToKeep.is = isAndroid;
      faces.asked = 0;
      expect(await doing(() => turnQuick(true, PIN))).toEqual({ is: "right" });
      expect(faces.asked).toBe(1);
      expect(isQuickOn()).toBe(true);
      await doing(() => turnQuick(false));
      expect(isQuickOn()).toBe(false);
      expect(kept.has(SECRET)).toBe(false);
    }
  });

  it("doesn't keep the PIN waiting while it asks, and then opens nothing twice", async () => {
    await withQuick();
    let answer = () => {};
    faces.waits = new Promise((resolve) => (answer = resolve));
    const asking = tryQuick();
    await doing(async () => undefined);
    expect(onErrand()).toBe(true);
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "right" });
    answer();
    expect(await doing(() => asking)).toBe("no");
    expect(view.is).toBe("open");
    expect(onErrand()).toBe(false);
  });
});

describe("leaving and coming back", () => {
  it("locks from a minute on, and clears what was on the screen", async () => {
    await withPin();
    await away(59_999);
    expect(view.is).toBe("open");
    notice.show("Saved");
    await away(60_000);
    expect(view.is).toBe("locked");
    expect(notice.now()).toBeNull();
  });

  it("doesn't count the moment when the phone only draws something over it", async () => {
    await withPin();
    await doing(() => setGrace(0));
    await go("inactive");
    wait(600_000);
    await go("active");
    expect(view.is).toBe("open");
  });

  it("goes by what they chose, at once and after a start", async () => {
    await withPin();
    expect(await readGrace()).toBe(60_000);
    expect(inMe.grace).toBe(60_000);
    await doing(() => setGrace(300_000));
    await away(299_999);
    expect(view.is).toBe("open");
    await doing(() => setGrace(0));
    expect(await readGrace()).toBe(0);
    expect(inMe.grace).toBe(0);
    await away(0);
    expect(view.is).toBe("locked");
    await start();
    await doing(() => tryPin(PIN));
    await away(0);
    expect(view.is).toBe("locked");
  });

  it("keeps the old time if the new one can't be kept", async () => {
    await withPin();
    setItemAsync.mockRejectedValueOnce(new Error("full"));
    await expect(doing(() => setGrace(300_000))).rejects.toThrow();
    await away(60_000);
    expect(view.is).toBe("locked");
  });

  it("locks if the phone was started meanwhile", async () => {
    await withPin();
    await go("background");
    startPhone();
    await go("active");
    expect(view.is).toBe("locked");
  });

  it("counts the time from when they left, also if the check ended only after that", async () => {
    await locked();
    await go("background");
    expect(await doing(() => tryPin(PIN))).toEqual({ is: "right" });
    wait(60_000);
    await go("active");
    expect(view.is).toBe("locked");
  });

  it("lifts the cover each time, and never before something is known to be drawn", async () => {
    await withPin();
    cover.calls.length = 0;
    await away(10);
    expect(cover.calls).toEqual(["lift"]);
  });

  it("needs the cover before anything else than the lock is shown", async () => {
    await locked();
    cover.calls.length = 0;
    await doing(() => tryPin(PIN));
    expect(cover.calls).toEqual(["needed", "lift"]);
  });
});

describe("forgetting", () => {
  it("is part of signing out, and removes all five", async () => {
    await withPin();
    await doing(() => turnQuick(true, PIN));
    await doing(() => setGrace(0));
    await doing(() => confirmPin(OTHER));
    expect(kept.size).toBe(5);
    await doing(() => forgetAll("ada", "signedOut"));
    expect(kept.size).toBe(0);
    expect(view).toEqual({ is: "reading" });
  });

  it("says if something may be left, so that the next start tries again", async () => {
    await withPin();
    lock.isOn = true;
    await expect(doing(() => forgetAll("ada", "ended"))).rejects.toThrow();
  });
});
