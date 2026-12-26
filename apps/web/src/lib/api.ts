// The API client for the website's pages. Every request of the site goes through it.
//
// Requests go to this site's own /api, and the browser adds the session cookie.
// The cookie is HttpOnly: no script can read it, and nothing about the session
// is kept in browser storage.
//
// All tabs share that cookie, so it may be someone else's by the time a page sends
// something. Each request therefore names the person that the page was opened for, and
// the API refuses it if the cookie is not theirs (its page-person.ts).

import { FamiliaClient } from "@familia/sdk";

type Listener = {
  /** Nobody is signed in, or not any more. */
  onSignedOut: (why: { sessionEnded: boolean }) => void;
  /** Someone else is signed in than the person that this page was opened for. */
  onOtherPerson: () => void;
};
let listener: Listener | null = null;

/** Who this page was opened for. Only in memory, and gone with the page. */
let person: string | null = null;

export const pagePerson = () => person;

export function setPagePerson(id: string | null): void {
  person = id;
}

/** Tells `it` when a request was refused because of who is signed in. One at a time. */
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

export const api = new FamiliaClient({
  baseUrl: "/api",
  // Shows the API that a request comes from our own pages (its CsrfGuard).
  headers: { "X-Requested-With": "familia" },
  getPerson: pagePerson,
  onUnauthorized: (why) => listener?.onSignedOut(why),
  onOtherPerson: () => listener?.onOtherPerson(),
  onTooMany: (seconds) => {
    waitUntil = Date.now() + seconds * 1000;
  },
});
