// The API client for the website's pages. Every request of the site goes through it.
//
// Requests go to this site's own /api, and the browser adds the session cookie.
// The cookie is HttpOnly: no script can read it, and nothing about the session
// is kept in browser storage.
//
// All tabs share that cookie, so it may be someone else's by the time a page sends
// something. Each request therefore names the person that the page was opened for, and
// the API refuses it if the cookie is not theirs (its page-person.ts).

import { FamiliaClient, type Me } from "@familia/sdk";

import { fetchWithShownNames } from "@/lib/names";

type Listener = {
  /** Nobody is signed in, or not any more. */
  onSignedOut: () => void;
  /** Someone else is signed in than the person that this page was opened for. */
  onOtherPerson: () => void;
  /** Their account can't be used, or not until they have done something. */
  onNotReady: () => void;
};
let listener: Listener | null = null;

/**
 * Who this page was opened for. Only in memory, and gone with the page. Set once: it must
 * never name anyone else while a request of this page could still be sent. Another person
 * gets a new page, which the browser loads from the start.
 */
let person: string | null = null;

export const pagePerson = () => person;

/** False if the page was opened for someone else. The first person that it hears of has it. */
export function isPageOf(id: string): boolean {
  person ??= id;
  return person === id;
}

/** Tells `it` when a request was refused because of the person or their account. One at a time. */
export function onRefused(it: Listener): () => void {
  listener = it;
  return () => {
    if (listener === it) listener = null;
  };
}

/** Until when the API asked to wait, after too many requests. In milliseconds. */
let waitUntil = 0;

/** The seconds until another try makes sense, or 0. */
export const secondsToWait = () => Math.max(0, Math.ceil((waitUntil - Date.now()) / 1000));

const settings = {
  baseUrl: "/api",
  // Shows the API that a request comes from our own pages (its CsrfGuard).
  headers: { "X-Requested-With": "familia" },
  getPerson: pagePerson,
  fetch: fetchWithShownNames,
  onTooMany: (seconds: number) => {
    waitUntil = Date.now() + seconds * 1000;
  },
};

export const api = new FamiliaClient({
  ...settings,
  onUnauthorized: () => listener?.onSignedOut(),
  onOtherPerson: () => listener?.onOtherPerson(),
  onNotReady: () => listener?.onNotReady(),
});

/** For what works without signing in: a session that has ended would be refused there. */
export const apiSignedOut = new FamiliaClient({
  baseUrl: settings.baseUrl,
  headers: settings.headers,
  onTooMany: settings.onTooMany,
  fetch: (request, init) => fetchWithShownNames(request, { ...init, credentials: "omit" }),
});

export type SignedIn =
  | { is: "person"; user: Me }
  | { is: "nobody"; sessionEnded: boolean }
  /** Not the person that this page was opened for. */
  | { is: "other" }
  /** No answer, or none that tells. */
  | { is: "unknown" };

/**
 * Asks who is signed in. Without the listener above: whoever asks must first see whether
 * a newer question was answered already.
 */
export async function whoIsSignedIn(): Promise<SignedIn> {
  let refused: SignedIn = { is: "unknown" };
  const asking = new FamiliaClient({
    ...settings,
    onUnauthorized: ({ sessionEnded }) => (refused = { is: "nobody", sessionEnded }),
    onOtherPerson: () => (refused = { is: "other" }),
  });
  try {
    return { is: "person", user: await asking.me() };
  } catch {
    return refused;
  }
}
