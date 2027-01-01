// What stays in the memory of the app while the phone draws all of it anew. Android does that when
// they change the size of the text or of the display in its settings: what runs goes on, but
// every screen begins again. Without this they would be on Home, and what they typed would be gone.
// It is about their health, so it is never put in the storage of the phone, and it goes away when they
// sign out, the session ends or the account can't be used any more: see RootNavigator.

import type { Draft } from "./drafts";
import type { NavigationState } from "@react-navigation/native";

/** All forms that were begun, and who wants to know when one changes. */
export type DraftBox = { all: ReadonlyMap<string, Draft>; heard: Set<() => void> };

export const newDraftBox = (): DraftBox => ({ all: new Map(), heard: new Set() });

/** Where this person is in the app. Its names and IDs say something of them, so it is only theirs. */
let page: { userId: string; state: NavigationState } | undefined;
/** What this person typed. */
let typed: { userId: string; box: DraftBox } | undefined;

/** Undefined for anybody else than the one who was there. */
export const pageInMemory = (userId: string): NavigationState | undefined =>
  page && page.userId === userId ? page.state : undefined;
export function keepPage(userId: string, now: NavigationState | undefined): void {
  page = now && { userId, state: now };
}

/** The same one again for the same person, and a new one for anybody else. */
export function draftsInMemory(userId: string): DraftBox {
  if (!typed || typed.userId !== userId) typed = { userId, box: newDraftBox() };
  return typed.box;
}

export function forgetInMemory(): void {
  page = undefined;
  // Also for what still holds it, such as a save whose answer comes only after they signed out.
  if (typed) typed.box.all = new Map();
  typed = undefined;
}
