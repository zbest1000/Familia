// Starting and signing out, with the real session code on a pretend phone and API.

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as Session from "../src/lib/api";

const store = vi.hoisted(() => ({
  kept: new Map<string, string>(),
  broken: false,
}));
const check = () => {
  if (store.broken) throw new Error("the key store can't be read");
};
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => (check(), store.kept.get(key) ?? null),
  setItemAsync: async (key: string, value: string) => (check(), void store.kept.set(key, value)),
  deleteItemAsync: async (key: string) => (check(), void store.kept.delete(key)),
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { apiBaseUrl: "http://api.example.com" } } },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("@react-navigation/bottom-tabs", () => ({
  createBottomTabNavigator: () => ({ Navigator: "Tabs", Screen: "Tab" }),
}));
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
      "POST /auth/refresh Bearer old",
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

describe("asking who is signed in", () => {
  const renewed = { accessToken: "new", refreshToken: "refresh-2", accessTtlSeconds: 900 };
  const tooOld = (path: string, token: string | null) => {
    if (path === "/auth/refresh") return json(200, renewed);
    return token === "Bearer new" ? json(200, { accountState: "ready" }) : json(401);
  };
  const renewals = () => got.filter((request) => request.includes("/auth/refresh"));

  it("renews a token that is too old, once, and keeps the new ones", async () => {
    answer(tooOld);
    await session.bootstrapSession();
    const answers = await Promise.all([session.whoIsSignedIn(), session.whoIsSignedIn()]);
    expect(answers).toEqual([{ accountState: "ready" }, { accountState: "ready" }]);
    expect(renewals()).toHaveLength(1);
    expect(store.kept.get("familia.accessToken")).toBe("new");
    expect(store.kept.get("familia.refreshToken")).toBe("refresh-2");
    expect(store.kept.get("familia.userId")).toBe("ada");
  });

  it("signs out here when the session has ended, and not when the API can't be reached", async () => {
    await session.bootstrapSession();
    answer((path) => (path === "/auth/refresh" ? json(429) : json(401)));
    await expect(session.whoIsSignedIn()).rejects.toThrow();
    expect(session.getAccessToken()).toBe("old");
    answer(() => json(401));
    expect(await session.whoIsSignedIn()).toBeNull();
    expect(session.getAccessToken()).toBeNull();
  });

  it("ends the renewed session when they sign out meanwhile", async () => {
    let renew = () => {};
    const renewing = new Promise<void>((resolve) => (renew = resolve));
    answer(async (path, token) => {
      if (path === "/auth/refresh") await renewing;
      return path === "/auth/signout" && token === "Bearer new"
        ? new Response(null, { status: 204 })
        : tooOld(path, token);
    });
    await session.bootstrapSession();
    const asking = session.whoIsSignedIn();
    await vi.waitFor(() => expect(renewals()).toHaveLength(1));
    const signingOut = session.signOut();
    // Time enough to send something with the old token.
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    renew();
    expect(await signingOut).toBe(true);
    await asking.catch(() => undefined);
    expect(renewals()).toHaveLength(1);
    expect(got).toContain("DELETE /auth/signout Bearer new");
    expect(session.getAccessToken()).toBeNull();
    expect([...store.kept.keys()]).toEqual(["familia.deviceId"]);
  });
});

describe("starting", () => {
  const start = async () => {
    const { RootNavigator } = await import("../src/navigation/RootNavigator");
    await act(async () => {
      shown = create(<RootNavigator />);
    });
    return JSON.stringify(shown?.toJSON());
  };

  it("shows the tabs to someone who is signed in", async () => {
    answer(() => json(200, { accountState: "ready" }));
    expect(await start()).toContain('"Tabs"');
  });

  it("goes to sign-in when what is kept can't be read", async () => {
    store.broken = true;
    expect(await start()).toContain('"AuthStack"');
  });
});
