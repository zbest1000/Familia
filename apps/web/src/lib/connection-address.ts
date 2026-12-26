// Tells the /api handler who is connected. Next.js gives a route handler only the
// headers, and a visitor can write any header. So Node.js adds one to each request
// as it arrives, before Next.js sees it, with a value that only this process knows.
//
// This is not a middleware, because Next.js keeps a copy of every request body in
// memory while there is one.

import { randomBytes } from "node:crypto";
import { subscribe } from "node:diagnostics_channel";

import type { IncomingMessage } from "node:http";

const HEADER = "x-familia-connection";

// Next.js builds this file twice, for instrumentation.ts and for the handler.
// Both copies need the same value.
const store = globalThis as { familiaConnectionProof?: string };

/** Call once, when the server starts. */
export function recordConnections(): void {
  if (store.familiaConnectionProof) return;
  const proof = randomBytes(32).toString("hex");
  store.familiaConnectionProof = proof;
  subscribe("http.server.request.start", (message) => {
    const { request } = message as { request: IncomingMessage };
    request.headers[HEADER] = `${proof} ${request.socket.remoteAddress ?? ""}`;
  });
}

/** The connection's own address, or null if this process did not record it. */
export function connectionAddress(headers: Headers): string | null {
  const [proof, address] = (headers.get(HEADER) ?? "").split(" ");
  return proof && proof === store.familiaConnectionProof && address ? address : null;
}
