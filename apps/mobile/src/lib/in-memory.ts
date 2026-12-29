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

/** Where they are in the app. */
let page: NavigationState | undefined;
/** What this person typed. */
let typed: { userId: string; box: DraftBox } | undefined;

export const pageInMemory = (): NavigationState | undefined => page;
export const keepPage = (now: NavigationState | undefined): void => void (page = now);

/** The same one again for the same person, and a new one for anybody else. */
export function draftsInMemory(userId: string): DraftBox {
  if (!typed || typed.userId !== userId) typed = { userId, box: newDraftBox() };
  return typed.box;
}

export function forgetInMemory(): void {
  page = undefined;
  typed = undefined;
}
