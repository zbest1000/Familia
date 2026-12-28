"use client";

import type { EmergencyView } from "@familia/domain";

// The copy of the emergency card on this device, which opens at /sos without signing in and
// without a network. It is the only thing about a person's health that the site keeps in
// browser storage, and only after the person asked for it here and was told what it means.
//
// The page itself is kept by a service worker (app/sos/worker), which has nothing personal.

/** Not "familia.…", which RemoveOldTokens (lib/session.tsx) clears on every page. */
const KEY = "emergency-card";
const WORKER = "/sos/worker";
const SCOPE = "/sos";
const SETUP_MS = 20_000;

/** `owner`: whose it is, so that it goes when someone else signs in here. */
export type Copy = { owner: string; card: EmergencyView };

const LISTS = ["allergies", "medications", "conditions", "contacts"] as const;

function isCopy(value: unknown): value is Copy {
  if (typeof value !== "object" || value === null) return false;
  const { owner, card } = value as Partial<Copy>;
  if (typeof owner !== "string" || typeof card !== "object" || card === null) return false;
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
  const hasLists = LISTS.every((name) => Array.isArray(card[name]));
  return hasLists && !Number.isNaN(Date.parse(card.updatedAt));
}

/** Null if there is none, or none that this version can read. */
export function deviceCopy(): Copy | null {
  try {
    const copy: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return isCopy(copy) ? copy : null;
  } catch {
    return null;
  }
}

/** Removes the copy of anyone but this person. For wherever a signed-in person becomes known. */
export function deviceCopyIsFor(userId: string): void {
  const copy = deviceCopy();
  if (copy && copy.owner !== userId) removeDeviceCopy();
}

/**
 * Asks the browser not to clear the site's storage by itself. It can say no, and Safari may
 * remove everything after a week without a visit whatever it said, so the page never promises
 * that the copy stays. Firefox asks the person.
 */
export function askToKeepStorage(): void {
  void (async () => navigator.storage?.persist?.())().catch(() => undefined);
}

/**
 * An iPhone or iPad. There, a page on the home screen has storage of its own, without the copy.
 * An iPad says that it is a Mac, but no Mac has a touch screen.
 */
export const isAppleMobile = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

/** False if the browser allows no storage, or has no room left. */
export function putDeviceCopy(copy: Copy): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(copy));
    return true;
  } catch {
    return false;
  }
}

export function removeDeviceCopy(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Without storage there is no copy either.
  }
  void removePage().catch(() => undefined);
}

async function removePage(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  await (await navigator.serviceWorker.getRegistration(SCOPE))?.unregister();
  for (const name of await caches.keys()) {
    if (name.startsWith("emergency-card")) await caches.delete(name);
  }
}

/** Keeps the page, so that it opens without a network. False if this browser can't. */
export async function keepPage(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  try {
    const found = await navigator.serviceWorker.register(WORKER, {
      scope: SCOPE,
      updateViaCache: "none",
    });
    const worker = found.installing ?? found.waiting ?? found.active;
    if (!worker) return false;
    // It works from "activated" on. Before that, it has fetched the page and all its parts.
    return await new Promise<boolean>((done) => {
      const look = () => {
        if (worker.state === "activated") done(true);
        if (worker.state === "redundant") done(false);
      };
      worker.addEventListener("statechange", look);
      setTimeout(() => done(false), SETUP_MS);
      look();
    });
  } catch {
    return false;
  }
}
