// Starting and signing out, with the real session code on a pretend phone and API.

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { JPEG } from "./photos";

import type * as Session from "../src/lib/api";

const store = vi.hoisted(() => ({
  kept: new Map<string, string>(),
  broken: false,
  /** Keys that can't be removed. */
  stuck: [] as string[],
  /** How long it takes to write, in milliseconds. */
  slow: 0,
}));
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const check = () => {
  if (store.broken) throw new Error("the key store can't be read");
};
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => (check(), store.kept.get(key) ?? null),
  setItemAsync: async (key: string, value: string) => {
    check();
    await wait(store.slow);
    store.kept.set(key, value);
  },
  // Faster, so that it would overtake a write.
  deleteItemAsync: async (key: string) => {
    check();
    if (store.stuck.includes(key)) throw new Error("it can't be removed");
    store.kept.delete(key);
  },
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("../src/navigation/AuthStack", () => ({ AuthStack: "AuthStack" }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** What the API got: method, path and token. */
let got: string[];
let session: typeof Session;
let shown: ReactTestRenderer | undefined;

const json = (status: number, body: object = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(async () => {
  got = [];
  store.broken = false;
  store.stuck = [];
  store.slow = 0;
  store.kept = new Map([
    ["familia.accessToken", "old"],
    ["familia.refreshToken", "refresh"],
    ["familia.userId", "ada"],
  ]);
  vi.resetModules();
  session = await import("../src/lib/api");
});

afterEach(async () => {
  await act(async () => shown?.unmount());
  shown = undefined;
  vi.unstubAllGlobals();
});

type Reply = (path: string, token: string | null) => Response | Promise<Response>;
function answer(reply: Reply): void {
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    const token = request.headers.get("Authorization");
    got.push(`${request.method} ${path} ${token ?? ""}`.trim());
    return reply(path, token);
  });
}

describe("signing out", () => {
  it("ends the session at the API, also when the access token is too old", async () => {
    answer((path, token) => {
      if (path === "/auth/refresh")
        return json(200, { accessToken: "new", refreshToken: "refresh-2", accessTtlSeconds: 900 });
      return token === "Bearer new" ? new Response(null, { status: 204 }) : json(401);
    });
    await session.bootstrapSession();
    await session.signOut();
    expect(got).toEqual([
      "DELETE /auth/signout Bearer old",
      "POST /auth/refresh",
      "DELETE /auth/signout Bearer new",
    ]);
    expect([...store.kept.keys()]).toEqual(["familia.deviceId"]);
    expect(session.getAccessToken()).toBeNull();
  });

  it("asks once when the token still works", async () => {
    answer(() => new Response(null, { status: 204 }));
    await session.bootstrapSession();
    await session.signOut();
    expect(got).toEqual(["DELETE /auth/signout Bearer old"]);
    expect(session.getAccessToken()).toBeNull();
  });

  it("removes the copy of the emergency card, every part of it", async () => {
    answer(() => new Response(null, { status: 204 }));
    store.kept.set("familia.card", "2").set("familia.card.0", "{").set("familia.card.1", "}");
    await session.bootstrapSession();
    await session.signOut();
    expect([...store.kept.keys()].filter((key) => key.startsWith("familia.card"))).toEqual([]);
  });

  it("says whether the API knows", async () => {
    const told = async (reply: (path: string) => Response) => {
      store.kept = new Map([
        ["familia.accessToken", "old"],
        ["familia.refreshToken", "refresh"],
      ]);
      answer(reply);
      await session.bootstrapSession();
      const result = await session.signOut();
      expect(session.getAccessToken()).toBeNull();
      return result;
    };
    expect(await told(() => new Response(null, { status: 204 }))).toBe(true);
    // It had ended already.
    expect(await told(() => json(401))).toBe(true);
    // Offline.
    const offline = () => {
      throw new TypeError("Network request failed");
    };
    expect(await told(offline)).toBe(false);
    expect(await told(() => json(500))).toBe(false);
    // Too old, and the connection goes away before it can be renewed.
    expect(await told((path) => (path === "/auth/refresh" ? offline() : json(401)))).toBe(false);
  });

  it("signs out here in any case", async () => {
    answer(() => json(401));
    await session.bootstrapSession();
    const heard = vi.fn();
    session.onAuthChange(heard);
    store.broken = true;
    await session.signOut().catch(() => undefined);
    expect(session.getAccessToken()).toBeNull();
    expect(heard).toHaveBeenCalledWith(null);
  });
});

/** An API where a refresh token works once, and each renewal ends the session before. */
function rotatingApi() {
  const live = new Map([["refresh", "current"]]); // refresh token: access token
  let made = 0;
  const api = {
    live,
    /** Takes the place of the next renewal's answer, which has worked at the API. */
    beforeRenewalAnswers: undefined as (() => Promise<void>) | undefined,
    renewals: () => got.filter((request) => request.includes("/auth/refresh")).length,
  };
  vi.stubGlobal("fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    const token = request.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    got.push(`${request.method} ${path} ${token}`.trim());
    if (path === "/auth/refresh") {
      const { refreshToken } = (await request.json()) as { refreshToken: string };
      if (!live.delete(refreshToken)) return json(401);
      made++;
      const tokens = { accessToken: `access-${made}`, refreshToken: `refresh-${made}` };
      live.set(tokens.refreshToken, tokens.accessToken);
      await api.beforeRenewalAnswers?.();
      return json(200, { ...tokens, accessTtlSeconds: 900 });
    }
    // "old" belongs to a session too, but its time is over.
    const [found] = [...live].filter(([, access]) => access === token);
    if (!found) return json(401);
    if (path !== "/auth/signout")
      return json(200, { accountState: "ready", firstName: "Ada", path });
    live.delete(found[0]);
    return new Response(null, { status: 204 });
  });
  return api;
}

describe("an access token that is too old", () => {
  it("is renewed once for requests at the same moment, and each is sent again", async () => {
    const api = rotatingApi();
    await session.bootstrapSession();
    const answers = await Promise.all([
      session.whoIsSignedIn(),
      session.api.listMedications(),
      session.api.submitCheckIn({ pain: 3, symptoms: [] }),
    ]);
    expect(answers).toHaveLength(3);
    expect(api.renewals()).toBe(1);
    expect(got.filter((request) => request.endsWith("access-1"))).toHaveLength(3);
    await vi.waitFor(() => expect(store.kept.get("familia.refreshToken")).toBe("refresh-1"));
    expect(store.kept.get("familia.accessToken")).toBe("access-1");
    expect(store.kept.get("familia.userId")).toBe("ada");
  });

  it("signs out here only if the API refuses to renew it", async () => {
    await session.bootstrapSession();
    const heard = vi.fn();
    session.onAuthChange(heard);
    for (const failure of [429, 500]) {
      answer((path) => (path === "/auth/refresh" ? json(failure) : json(401)));
      await expect(session.api.submitCheckIn({ symptoms: [] })).rejects.toThrow();
    }
    // Renewed, but refused all the same.
    const tokens = { accessToken: "new", refreshToken: "refresh-2", accessTtlSeconds: 900 };
    answer((path) => (path === "/auth/refresh" ? json(200, tokens) : json(401)));
    await expect(session.api.listMedications()).rejects.toThrow();
    expect(heard).not.toHaveBeenCalled();
    expect(session.getAccessToken()).toBe("new");

    answer(() => json(401));
    expect(await session.whoIsSignedIn()).toBeNull();
    expect(heard.mock.calls).toEqual([[null]]);
    await vi.waitFor(() => expect([...store.kept.keys()]).toEqual(["familia.deviceId"]));
  });

  it.each(["the request", "the renewal"])(
    "a late refusal of %s doesn't end the next person's session",
    async (late) => {
      await session.bootstrapSession();
      let refuse = () => {};
      const refused = new Promise<void>((resolve) => (refuse = resolve));
      const isLate = (path: string) =>
        path === (late === "the request" ? "/users/me" : "/auth/refresh");
      answer(async (path) => {
        if (path === "/auth/signout") return new Response(null, { status: 204 });
        if (isLate(path)) await refused;
        return json(401);
      });
      const asking = session.whoIsSignedIn().catch(() => undefined);
      await vi.waitFor(() =>
        expect(got.some((request) => isLate(request.split(" ")[1] ?? ""))).toBe(true),
      );
      await session.setSession({ userId: "ben", accessToken: "ben-1", refreshToken: "ben-2" });
      const before = got.length;
      refuse();
      await asking;
      await wait(5);
      expect(session.getAccessToken()).toBe("ben-1");
      expect(store.kept.get("familia.refreshToken")).toBe("ben-2");
      expect(got.slice(before)).toEqual([]);
    },
  );
});

describe("signing out while a token is renewed", () => {
  const nothingLeft = async (api: ReturnType<typeof rotatingApi>) => {
    await wait(60);
    expect(session.getAccessToken()).toBeNull();
    expect([...api.live]).toEqual([]);
    expect([...store.kept.keys()]).toEqual(["familia.deviceId"]);
  };

  it("before the request is refused: nothing else renews", async () => {
    const api = rotatingApi();
    await session.bootstrapSession();
    const asking = session.whoIsSignedIn();
    const signingOut = session.signOut();
    expect(await signingOut).toBe(true);
    expect(await asking).toBeNull();
    expect(api.renewals()).toBe(1);
    await nothingLeft(api);
  });

  it("while it is renewed: ends the renewed session, and stores nothing of it", async () => {
    const api = rotatingApi();
    let go = () => {};
    const waiting = new Promise<void>((resolve) => (go = resolve));
    api.beforeRenewalAnswers = () => waiting;
    await session.bootstrapSession();
    const asking = session.whoIsSignedIn().catch(() => null);
    await vi.waitFor(() => expect(api.renewals()).toBe(1));
    const signingOut = session.signOut();
    await wait(20);
    go();
    expect(await signingOut).toBe(true);
    await asking;
    expect(api.renewals()).toBe(1);
    expect(got).not.toContain("GET /users/me access-1");
    await nothingLeft(api);
  });

  it("stores nothing of a renewal that ends after they are signed out", async () => {
    let go = () => {};
    const waiting = new Promise<void>((resolve) => (go = resolve));
    const tokens = { accessToken: "new", refreshToken: "refresh-2", accessTtlSeconds: 900 };
    answer(async (path) => {
      if (path === "/auth/refresh") return waiting.then(() => json(200, tokens));
      return json(path === "/auth/signout" ? 403 : 401);
    });
    await session.bootstrapSession();
    const asking = session.whoIsSignedIn().catch(() => null);
    await vi.waitFor(() => expect(got).toContain("POST /auth/refresh"));
    expect(await session.signOut()).toBe(false);
    go();
    await asking;
    await wait(20);
    expect(session.getAccessToken()).toBeNull();
    expect([...store.kept.keys()]).toEqual(["familia.deviceId"]);
  });

  it("while the new tokens are stored slowly: they are removed again", async () => {
    const api = rotatingApi();
    store.slow = 15;
    await session.bootstrapSession();
    await session.whoIsSignedIn();
    expect(await session.signOut()).toBe(true);
    await nothingLeft(api);
  });

  it("twice: ends it once", async () => {
    const api = rotatingApi();
    await session.bootstrapSession();
    expect(await Promise.all([session.signOut(), session.signOut()])).toEqual([true, true]);
    expect(got.filter((request) => request.startsWith("DELETE"))).toHaveLength(2);
    await nothingLeft(api);
  });

  it("doesn't say that the API knows if the answer to a renewal was lost", async () => {
    const api = rotatingApi();
    api.beforeRenewalAnswers = () => Promise.reject(new TypeError("Network request failed"));
    await session.bootstrapSession();
    await session.api.submitCheckIn({ symptoms: [] }).catch(() => undefined);
    expect(api.live.size).toBe(1); // a session that this phone has no tokens for
    expect(await session.signOut()).toBe(false);
    expect(session.getAccessToken()).toBeNull();
  });
});

describe("starting", () => {
  const start = async () => {
    const { RootNavigator } = await import("../src/navigation/RootNavigator");
    await act(async () => {
      shown = create(<RootNavigator />);
    });
    await act(() => wait(20));
    return JSON.stringify(shown?.toJSON());
  };

  it("shows the five places to someone who is signed in", async () => {
    const answers: Record<string, object> = {
      "/users/me": { accountState: "ready", firstName: "Ada" },
      "/health-profile": { answers: {}, familyHistory: [] },
      "/medication-day": { doses: [], medications: [] },
    };
    // eslint-disable-next-line security/detect-object-injection -- a path of our own API
    answer((path) => json(200, answers[path] ?? []));
    expect(await start()).toContain('"tablist"');
  });

  it("plans the reminders for who is signed in, and none is left when they sign out", async () => {
    const planned = [
      {
        ...{ id: "a", reminderId: "a", kind: "dose", text: null },
        ...{ at: "2999-01-01T08:00:00.000Z", local: "2999-01-01T08:00" },
      },
    ];
    const answers: Record<string, object> = {
      "/users/me": { accountState: "ready", firstName: "Ada" },
      "/health-profile": { answers: {}, familyHistory: [] },
      "/medication-day": { doses: [], medications: [] },
      "/reminders/plan": { timeZone: "UTC", until: "", planned },
    };
    // eslint-disable-next-line security/detect-object-injection -- a path of our own API
    answer((path) => json(200, answers[path] ?? []));
    const { phone } = await import("./notifications");
    phone.may = { status: "granted", canAskAgain: true };
    await start();
    expect([...phone.scheduled.keys()]).toEqual(["dose@2999-01-01T08:00"]);
    const asked = () => got.filter((request) => request.includes("/reminders/plan")).length;
    expect(asked()).toBe(1);
    // Something of theirs was changed on any screen, so another one may be next.
    await act(async () => void (await session.api.submitCheckIn({ symptoms: [] })));
    await act(() => wait(5));
    expect(asked()).toBe(2);
    await act(async () => void (await session.signOut()));
    await act(() => wait(5));
    expect(phone.scheduled.size).toBe(0);

    // One that could not be removed then goes at the next start.
    phone.scheduled.set("dose@", { identifier: "dose@", content: {}, trigger: {} } as never);
    await act(async () => shown?.unmount());
    expect(await start()).toContain('"AuthStack"');
    expect(phone.scheduled.size).toBe(0);
  });

  it("removes everything that the features keep, and tries again if one of them can't", async () => {
    const HEALTH = "familia.health.ada";
    store.kept.set(HEALTH, '{"steps":{"last":null}}').set("familia.card", "1");
    store.kept.set("familia.card.0", "{}");
    answer((path) => json(200, path === "/users/me" ? { accountState: "ready" } : []));
    await session.bootstrapSession();
    // The features say what they keep when the screens are loaded.
    await import("../src/navigation/RootNavigator");
    const { phone } = await import("./notifications");
    const water = { identifier: "water@", content: {}, trigger: {} } as never;
    phone.scheduled.set("water@", water);
    store.stuck = [HEALTH];
    await session.signOut();
    expect(phone.scheduled.size).toBe(0);
    // What is left, whose it is, and that it still has to go.
    expect([...store.kept.keys()].sort()).toEqual([
      ...["familia.deviceId", HEALTH, "familia.sessionOver", "familia.userId"],
    ]);

    store.stuck = [];
    vi.resetModules();
    session = await import("../src/lib/api");
    expect(await start()).toContain('"AuthStack"');
    expect([...store.kept.keys()]).toEqual(["familia.deviceId"]);
  });

  const TOKENS = ["familia.accessToken", "familia.refreshToken", "familia.userId"];
  const offline = () => {
    throw new TypeError("Network request failed");
  };
  /** The app is closed and opened again. */
  const reopen = async () => {
    vi.resetModules();
    session = await import("../src/lib/api");
    got = [];
  };

  it.each([...TOKENS, "all of them"])(
    "removes what was left of a session that was signed out: %s",
    async (key) => {
      // The API doesn't know that it is over, and would still take the tokens.
      answer(offline);
      await session.bootstrapSession();
      store.stuck = key === "all of them" ? TOKENS : [key];
      expect(await session.signOut()).toBe(false);
      // The others are gone at once.
      expect(TOKENS.filter((name) => store.kept.has(name))).toEqual(store.stuck);

      // Still not possible: nobody is signed in, all the same.
      answer(() => json(200, { accountState: "ready", firstName: "Ada" }));
      await reopen();
      expect(await start()).toContain('"AuthStack"');
      await act(async () => shown?.unmount());

      store.stuck = [];
      await reopen();
      expect(await start()).toContain('"AuthStack"');
      expect(got).toEqual([]);
      expect([...store.kept.keys()]).toEqual(["familia.deviceId"]);
    },
  );

  it("keeps the next person signed in, after what was left has been replaced", async () => {
    answer(offline);
    await session.bootstrapSession();
    store.stuck = TOKENS;
    await session.signOut();
    await session.setSession({ userId: "ben", accessToken: "ben-1", refreshToken: "ben-2" });
    await reopen();
    expect(await session.bootstrapSession()).toEqual({ accessToken: "ben-1", userId: "ben" });
  });

  const COPIES = ["file:///cache/ImagePicker/a.jpg", "file:///cache/DocumentPicker/b.pdf"];
  /** The files of the phone, as the app that starts next sees them. */
  const filesWithCopies = async () => {
    const { onPhone } = await import("./files");
    for (const uri of COPIES) onPhone.set(uri, JPEG);
    return onPhone;
  };

  it("deletes the files that were chosen before the app was closed", async () => {
    answer(offline);
    const onPhone = await filesWithCopies();
    onPhone.set("file:///cache/other.txt", JPEG);
    await start();
    expect([...onPhone.keys()]).toEqual(["file:///cache/other.txt"]);
  });

  it("deletes them at sign out, also if nothing was chosen since the app started", async () => {
    answer(offline);
    await start();
    const onPhone = await filesWithCopies();
    await act(async () => void (await session.signOut()));
    expect(onPhone.size).toBe(0);
  });

  it("goes to sign-in when what is kept can't be read", async () => {
    store.broken = true;
    expect(await start()).toContain('"AuthStack"');
  });
});
