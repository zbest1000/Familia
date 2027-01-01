"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";

import { pagePerson } from "@/lib/api";

// The secret of a link that someone was given: to join a family, or to confirm a teen's account.
// Whoever has it can use it, so it is never in a request's address, a title, the history or a
// log. It comes after the "#", which browsers send to nobody, and leaves the address bar at once.
//
// Until it is used, it is kept for this one tab: phones load a page again when someone looks
// at their email, as they do for the sign-up code.

/** As the API makes them: 32 random bytes. */
export const WELL_FORMED = /^[A-Za-z0-9_-]{43}$/;

/** Where the token of one kind of link is kept. */
type Keeper = ReturnType<typeof keeperOf>;

function keeperOf(key: string) {
  /** The ID of who was signed in while it was kept, if anyone was. */
  const whoseKey = `${key}.whose`;
  /** In case the browser allows no storage: then it lasts until the page is loaded again. */
  let inMemory: string | null = null;
  /** The page that shows what the link opens, if this is one. */
  let onForgotten: (() => void) | null = null;

  function kept(): string | null {
    try {
      return window.sessionStorage.getItem(key) ?? inMemory;
    } catch {
      return inMemory;
    }
  }

  function keep(token: string): void {
    inMemory = token;
    try {
      window.sessionStorage.setItem(key, token);
      // Known already if it was scanned or pasted, or opened in a tab that has this page.
      const person = pagePerson();
      if (person) window.sessionStorage.setItem(whoseKey, person);
      else window.sessionStorage.removeItem(whoseKey);
    } catch {
      // Only in memory, then.
    }
  }

  function forget(): void {
    inMemory = null;
    try {
      window.sessionStorage.removeItem(key);
      window.sessionStorage.removeItem(whoseKey);
    } catch {
      // It was never there.
    }
    onForgotten?.();
  }

  /** This person is signed in. Someone else's invitation is not for them. */
  function isFor(userId: string): void {
    if (!kept()) return;
    try {
      const whose = window.sessionStorage.getItem(whoseKey);
      if (whose && whose !== userId) forget();
      else window.sessionStorage.setItem(whoseKey, userId);
    } catch {
      // Only in memory, so it does not outlast the page.
    }
  }

  return {
    keys: [key, whoseKey],
    kept,
    keep,
    forget,
    isFor,
    onForgotten: (tell: (() => void) | null) => {
      onForgotten = tell;
    },
  };
}

export const joinTokens = keeperOf("familia.join");
export const guardianTokens = keeperOf("familia.guardian");
const ALL = [joinTokens, guardianTokens];

/** RemoveOldTokens (lib/session.tsx) leaves these. */
export const isAboutALink = (key: string) => ALL.some(({ keys }) => keys.includes(key));

/**
 * When it was used, declined or skipped, and when someone signs out, in any tab. Not when a
 * session ends by itself: the same person then signs in again.
 */
export function forgetLinkTokens(): void {
  for (const { forget } of ALL) forget();
}

export function linkTokensAreFor(userId: string): void {
  for (const { isFor } of ALL) isFor(userId);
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
function takeToken(keeper: Keeper): string | null {
  const token = window.location.hash.slice(1);
  if (!token) return keeper.kept();
  cleanAddress();
  if (WELL_FORMED.test(token)) keeper.keep(token);
  // A link that was cut off, for example. Another one from before must not take its place.
  else keeper.forget();
  return keeper.kept();
}

/**
 * The token of the link that this page was opened with, or that waits in this tab. Undefined
 * until the page has looked. `isCutOff`: the address had something else after the "#".
 */
export function useLinkToken(keeper: Keeper) {
  const [token, setToken] = useState<string | null>();
  const [isCutOff, setIsCutOff] = useState(false);

  // Before the page is drawn, and again when another link is opened in the same tab.
  useLayoutEffect(() => {
    const look = () => {
      const hadOne = window.location.hash.length > 1;
      const taken = takeToken(keeper);
      setIsCutOff(hadOne && !taken);
      setToken(taken);
    };
    const lookAgain = () => {
      look();
      tellRouter();
    };
    look();
    keeper.onForgotten(() => setToken(null));
    window.addEventListener("hashchange", lookAgain);
    return () => {
      keeper.onForgotten(null);
      window.removeEventListener("hashchange", lookAgain);
    };
  }, [keeper]);
  useEffect(() => {
    // After all other effects, because Next.js listens only from then on.
    const timer = setTimeout(tellRouter);
    return () => clearTimeout(timer);
  }, []);

  const keep = useCallback(
    (next: string) => {
      keeper.keep(next);
      setIsCutOff(false);
      setToken(next);
    },
    [keeper],
  );
  const forget = useCallback(() => {
    keeper.forget();
    setIsCutOff(false);
  }, [keeper]);
  return { token, isCutOff, keep, forget };
}
