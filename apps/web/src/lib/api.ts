// The API client for the website's pages.
//
// Requests go to this site's own /api, and the browser adds the session cookie.
// The cookie is HttpOnly: no script can read it, and nothing about the session
// is kept in browser storage.

import { FamiliaClient } from "@familia/sdk";

type Listener = (why: { sessionEnded: boolean }) => void;
let listener: Listener | null = null;

/** Calls `fn` when a request fails because nobody is signed in. One at a time. */
export function onUnauthorized(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export const api = new FamiliaClient({
  baseUrl: "/api",
  // Shows the API that a request comes from our own pages (its CsrfGuard).
  headers: { "X-Requested-With": "familia" },
  onUnauthorized: (why) => listener?.(why),
});
