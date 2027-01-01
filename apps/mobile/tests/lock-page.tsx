// For the tests of the pages of the lock: who is signed in, and the lock with one line behind it.

import { act } from "react-test-renderer";
import { vi } from "vitest";

import { setSession, signOut } from "../src/lib/api";
import { forgetLock, useLockWatch } from "../src/lib/lock/lock";
import { notice } from "../src/lib/notice";
import { LockGate } from "../src/navigation/LockGate";
import { KeptCardOver } from "../src/screens/me/KeptCard";

import { close, show } from "./helpers";
import { newCover } from "./lock-module";
import { AccessibilityInfo } from "./react-native";
import { kept, keptWith, lock, newFaces } from "./secure-store";
import { keepPin } from "./unlock";

import type { ReactNode } from "react";

/** What only someone who is in may see. */
export const INSIDE = "What is behind the lock";

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

function App({ children }: { children: ReactNode }) {
  useLockWatch();
  return (
    <KeptCardOver>
      <LockGate>{children}</LockGate>
    </KeptCardOver>
  );
}

export async function openApp(inside: ReactNode = INSIDE): Promise<void> {
  await show(<App>{inside}</App>);
  await settle();
}
/** The app was closed: all that it knew is gone, and only what is kept is still there. */
export async function closeApp(): Promise<void> {
  const before = [...kept];
  const with_ = [...keptWith];
  await close();
  await forgetLock();
  before.forEach(([key, value]) => kept.set(key, value));
  with_.forEach(([key, options]) => keptWith.set(key, options));
}

export const keepCard = (): void => {
  const lists = { allergies: [], medications: [], conditions: [], contacts: [] };
  const card = { ...lists, name: "Ada", country: "GB", updatedAt: "2026-05-01T10:00:00.000Z" };
  kept.set("familia.card", "1");
  kept.set("familia.card.0", JSON.stringify({ owner: "ada", card }));
};

/** What a screen reader was told, in order. */
export const said: string[] = [];
/** An iPhone is told how many digits there are. They are apart, as they come with each press. */
export const counted: string[] = [];

/** Ada is signed in, and has a PIN. */
export async function begin(): Promise<void> {
  vi.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation((text: string) => {
    (text.endsWith(" of 6 entered") ? counted : said).push(text);
  });
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("Network request failed");
  });
  newCover();
  newFaces();
  lock.isOn = false;
  kept.clear();
  keptWith.clear();
  await forgetLock();
  await setSession({ userId: "ada", accessToken: "secret-token", refreshToken: "secret-refresh" });
  keepPin(kept);
  said.length = 0;
  counted.length = 0;
}
export async function end(): Promise<void> {
  await close();
  await signOut();
  notice.clear();
  vi.unstubAllGlobals();
}
