// A build without the native part of the lock: nobody covers the page, and nobody knows for how long the
// app was away. So it is stricter.

import { AppState as RealAppState } from "react-native";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";

import { errand } from "../src/lib/lock/away";
import { makePin, readLock, useLock, useLockWatch } from "../src/lib/lock/lock";

import type { AppState as StandIn } from "./react-native";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("../src/lib/api", () => ({ getUserId: () => "ada", onAuthChange: () => () => {} }));
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  IS_REACT_NATIVE_TEST_ENVIRONMENT: true,
});
const AppState = RealAppState as unknown as typeof StandIn;

it("locks as soon as it goes to the back, also on an errand", async () => {
  let is = "";
  const Watch = () => {
    is = useLock().is;
    useLockWatch();
    return null;
  };
  await act(async () => void create(<Watch />));
  await act(() => readLock("ada"));
  await act(() => makePin("ada", "402817"));
  expect(is).toBe("open");
  void errand(() => new Promise(() => {}));
  await act(async () => AppState.say("inactive"));
  expect(is).toBe("open");
  await act(async () => AppState.say("background"));
  expect(is).toBe("locked");
});
