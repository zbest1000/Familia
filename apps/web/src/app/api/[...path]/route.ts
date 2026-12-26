// Forwards /api/* to the API, so that the session cookie belongs to this site
// and the browser never learns the API's address.

import { NextResponse, type NextRequest } from "next/server";

import { apiPath, ARRIVED_WITH_HEADER, proxySettings, visitorAddress } from "@/lib/api-proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TIMEOUT_MS = 60_000;

// As in next.config.mjs. Next.js cuts off a longer body without an error, so
// refuse it here, and refuse one that does not say how long it is. Browsers do.
const MAX_BODY_BYTES = 26 * 1024 * 1024;

// All that the API needs. Anything else, such as a header that claims to be
// from another proxy, stops here.
const REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "cookie",
  "idempotency-key",
  "origin",
  "user-agent",
  "x-requested-with",
];

// About one connection, not about the content. This server sets its own.
const CONNECTION_HEADERS = [
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

async function forward(req: NextRequest): Promise<Response> {
  const path = apiPath(req.nextUrl.pathname);
  if (!path) return fail(404, "not_found");
  if (req.headers.has("transfer-encoding")) return fail(411, "length_required");
  if (Number(req.headers.get("content-length")) > MAX_BODY_BYTES) return fail(413, "too_large");

  const { apiUrl, secret, trustedHops } = proxySettings();
  const headers = new Headers({ "accept-encoding": "identity" });
  for (const name of REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  // Next.js set x-forwarded-for to the connection's address: see middleware.ts.
  const address = visitorAddress(
    req.headers.get(ARRIVED_WITH_HEADER),
    req.headers.get("x-forwarded-for"),
    trustedHops,
  );
  if (secret && address) {
    headers.set("x-familia-client-address", address);
    headers.set("x-familia-proxy-secret", secret);
  }

  const init: RequestInit & { duplex: "half" } = {
    method: req.method,
    headers,
    body: req.body,
    duplex: "half", // Needed to send a body as it arrives.
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.any([req.signal, AbortSignal.timeout(TIMEOUT_MS)]),
  };
  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl}${path}${req.nextUrl.search}`, init);
  } catch (err) {
    // The reason names the API's address, so it goes no further than the name.
    if (!req.signal.aborted) console.error(`could not reach the API: ${(err as Error).name}`);
    return fail(502, "api_unavailable");
  }

  const responseHeaders = new Headers(upstream.headers);
  const listed = (upstream.headers.get("connection") ?? "").split(",").map((name) => name.trim());
  for (const name of [...CONNECTION_HEADERS, ...listed]) {
    if (name) responseHeaders.delete(name);
  }
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
