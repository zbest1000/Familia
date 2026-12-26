// The Content-Security-Policy of every response: what a page may load, run and
// contact. It keeps trackers out even if one gets into a page.
//
// Each response needs a nonce of its own, which Next.js reads from the policy in
// the REQUEST and puts on its scripts. The usual place for this is a middleware,
// but with one Next.js keeps a copy of every request body in memory, uploads
// included. So it is done as each request arrives, as in connection-address.ts.

import { randomBytes } from "node:crypto";
import { subscribe } from "node:diagnostics_channel";

import type { IncomingMessage, ServerResponse } from "node:http";

const HEADER = "content-security-policy";

/** `development`: Next.js reloads code with eval() and adds styles to the page. */
export function pagePolicy(nonce: string, development: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${development ? " 'unsafe-inline'" : ""}`,
    "img-src 'self' blob: data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

// Next.js may load this file more than once.
const store = globalThis as { familiaSendsPolicy?: true };

/** Call once, when the server starts. */
export function sendPagePolicy(): void {
  if (store.familiaSendsPolicy) return;
  store.familiaSendsPolicy = true;
  const development = process.env.NODE_ENV === "development";
  subscribe("http.server.request.start", (message) => {
    const { request, response } = message as { request: IncomingMessage; response: ServerResponse };
    const policy = pagePolicy(randomBytes(16).toString("base64"), development);
    // Replaces whatever the visitor sent, or they could choose the nonce.
    request.headers[HEADER] = policy;
    response.setHeader(HEADER, policy);
  });
}

/**
 * Stops a page that has no policy. The root layout calls it, so that a mistake
 * here, or a change in Next.js, breaks the site and does not leave it open.
 */
export function requirePagePolicy(headers: { get(name: string): string | null }): void {
  if (!headers.get(HEADER)?.includes("'nonce-")) {
    throw new Error("this request has no Content-Security-Policy");
  }
}
