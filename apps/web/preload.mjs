// Runs before the server, so that it covers the first request too:
//
//   node --import ./preload.mjs server.js
//
// Next.js would run it only after it listens (instrumentation.ts), which is why
// that file only checks that this one ran. As each request arrives, this
//
// - sets the Content-Security-Policy of the response: what a page may load, run
//   and contact. It keeps trackers out even if one gets into a page. Each response
//   needs a nonce of its own, which Next.js reads from the policy in the REQUEST
//   and puts on its scripts.
// - tells the server which page is asked for, and with what query, which a layout can't see.
// - tells the server who is connected. Next.js gives a page or a route handler only
//   the headers, and a visitor can write any header, so what this file adds comes
//   with a value that only this process knows.
//
// This is not a middleware, because with one Next.js keeps a copy of every request
// body in memory, uploads included.

import { randomBytes } from "node:crypto";
import { subscribe } from "node:diagnostics_channel";

const POLICY = "content-security-policy";
// Read in src/lib/page-policy.ts and src/lib/connection-address.ts.
const POLICY_PROOF = "x-familia-policy";
const CONNECTION = "x-familia-connection";
// Read in src/lib/family.ts.
const PATH = "x-familia-path";
const QUERY = "x-familia-query";

/**
 * @param {string} nonce
 * @param {boolean} development Next.js reloads code with eval() and adds styles to the page.
 */
const pagePolicy = (nonce, development) =>
  [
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

// Only the `dev` command loads this file as "./preload.mjs?dev". NODE_ENV would not
// do: a server that people use can have it set to "development" by mistake.
const development = new URL(import.meta.url).searchParams.has("dev");

const proof = randomBytes(32).toString("hex");
globalThis.familiaRequestProof = proof;

subscribe("http.server.request.start", (message) => {
  const { request, response } =
    /** @type {{ request: import("node:http").IncomingMessage, response: import("node:http").ServerResponse }} */ (
      message
    );
  const [path, ...query] = (request.url ?? "").split("?");
  request.headers[PATH] = path;
  request.headers[QUERY] = query.join("?");
  request.headers[CONNECTION] = `${proof} ${request.socket.remoteAddress ?? ""}`;

  const policy = pagePolicy(randomBytes(16).toString("base64"), development);
  // Replaces whatever the visitor sent, or they could choose the nonce.
  request.headers[POLICY] = policy;
  delete request.headers[POLICY_PROOF];
  response.setHeader(POLICY, policy);
  // Last, and only if the response has it: without this no page is served.
  if (response.getHeader(POLICY) === policy) request.headers[POLICY_PROOF] = proof;
});
