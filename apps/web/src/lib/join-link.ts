"use client";

import { type CopyKey } from "@familia/copy";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";

import { pagePerson } from "@/lib/api";

// The secret of a link to join a family. Whoever has it can ask to join, so it is never in a
// request's address, a title, the history or a log. It comes after the "#", which browsers
// send to nobody, and leaves the address bar at once.
//
// Until it is used, it is kept for this one tab: phones load a page again when someone looks
// at their email, as they do for the sign-up code.

const JOIN_TOKEN = "familia.join";
/** The ID of who was signed in while it was kept, if anyone was. */
const WHOSE = "familia.join.whose";

/** RemoveOldTokens (lib/session.tsx) leaves these. */
export const isAboutJoining = (key: string) => key === JOIN_TOKEN || key === WHOSE;

/** As the API makes them: 32 random bytes. */
const WELL_FORMED = /^[A-Za-z0-9_-]{43}$/;

/** In case the browser allows no storage: then it lasts until the page is loaded again. */
let inMemory: string | null = null;

/** The page that shows what the link opens, if this is one. */
let onForgotten: (() => void) | null = null;

export function keepJoinToken(token: string): void {
  inMemory = token;
  try {
    window.sessionStorage.setItem(JOIN_TOKEN, token);
    // Known already if it was scanned or pasted, or opened in a tab that has this page.
    const person = pagePerson();
    if (person) window.sessionStorage.setItem(WHOSE, person);
    else window.sessionStorage.removeItem(WHOSE);
  } catch {
    // Only in memory, then.
  }
}

/**
 * When it was used, declined or skipped, and when someone signs out, in any tab. Not when a
 * session ends by itself: the same person then signs in again.
 */
export function forgetJoinToken(): void {
  inMemory = null;
  try {
    window.sessionStorage.removeItem(JOIN_TOKEN);
    window.sessionStorage.removeItem(WHOSE);
  } catch {
    // It was never there.
  }
  onForgotten?.();
}

/** This person is signed in. Someone else's invitation is not for them. */
export function joinTokenIsFor(userId: string): void {
  if (!keptJoinToken()) return;
  try {
    const whose = window.sessionStorage.getItem(WHOSE);
    if (whose && whose !== userId) forgetJoinToken();
    else window.sessionStorage.setItem(WHOSE, userId);
  } catch {
    // Only in memory, so it does not outlast the page.
  }
}

function keptJoinToken(): string | null {
  try {
    return window.sessionStorage.getItem(JOIN_TOKEN) ?? inMemory;
  } catch {
    return inMemory;
  }
}

/**
 * Takes what comes after the "#" out of the address and of the history. Next.js keeps its own
 * state in the history, without which Back would not work here, and has the address in it.
 */
function cleanAddress(): void {
  const { hash, pathname, search } = window.location;
  // Text by text. As a whole, a "\\" in the address would be written in another way.
  const state: unknown = JSON.parse(JSON.stringify(window.history.state), (_, value: unknown) =>
    typeof value === "string" ? value.replaceAll(hash, "") : value,
  );
  window.history.replaceState(state, "", pathname + search);
}

/**
 * Next.js remembers the address that the page was loaded with, and would put it back. It takes
 * the clean one from any change of the history whose state is not its own.
 */
const tellRouter = () => window.history.replaceState(null, "", window.location.href);

/** Takes the token out of the address and keeps it. Or else the one that is kept already. */
export function takeJoinToken(): string | null {
  const token = window.location.hash.slice(1);
  if (!token) return keptJoinToken();
  cleanAddress();
  if (WELL_FORMED.test(token)) keepJoinToken(token);
  // A link that was cut off, for example. Another one from before must not take its place.
  else forgetJoinToken();
  return keptJoinToken();
}

/**
 * The token of the link that this page was opened with, or that waits in this tab. Undefined
 * until the page has looked. `isCutOff`: the address had something else after the "#".
 */
export function useJoinToken() {
  const [token, setToken] = useState<string | null>();
  const [isCutOff, setIsCutOff] = useState(false);

  // Before the page is drawn, and again when another link is opened in the same tab.
  useLayoutEffect(() => {
    const look = () => {
      const hadOne = window.location.hash.length > 1;
      const taken = takeJoinToken();
      setIsCutOff(hadOne && !taken);
      setToken(taken);
    };
    const lookAgain = () => {
      look();
      tellRouter();
    };
    look();
    onForgotten = () => setToken(null);
    window.addEventListener("hashchange", lookAgain);
    return () => {
      onForgotten = null;
      window.removeEventListener("hashchange", lookAgain);
    };
  }, []);
  useEffect(() => {
    // After all other effects, because Next.js listens only from then on.
    const timer = setTimeout(tellRouter);
    return () => clearTimeout(timer);
  }, []);

  const keep = useCallback((next: string) => {
    keepJoinToken(next);
    setIsCutOff(false);
    setToken(next);
  }, []);
  const forget = useCallback(() => {
    forgetJoinToken();
    setIsCutOff(false);
  }, []);
  return { token, isCutOff, keep, forget };
}

/** The token of a link that was scanned or pasted, or why it is none of ours. */
function look(text: string): { token: string } | { problem: CopyKey } {
  const trimmed = text.trim();
  if (!URL.canParse(trimmed) || !/^https?:$/.test(new URL(trimmed).protocol)) {
    return { problem: "join.notALink" };
  }
  const { origin, pathname, hash } = new URL(trimmed);
  if (origin !== window.location.origin) return { problem: "join.otherSite" };
  const token = hash.slice(1);
  if (pathname !== "/join" || !WELL_FORMED.test(token)) return { problem: "join.notAFamilyLink" };
  return { token };
}

/** The token of a link to join a family on this very site. Null for any other text. */
export function readJoinLink(text: string): string | null {
  const found = look(text);
  return "token" in found ? found.token : null;
}

/** What to say when `readJoinLink` gives null. It repeats nothing of the text. */
export function whyNoJoinLink(text: string): CopyKey {
  const found = look(text);
  return "problem" in found ? found.problem : "join.notAFamilyLink";
}
