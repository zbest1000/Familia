// Forwards /api/* to the API, so that the session cookie belongs to this site
// and the browser never learns the API's address.

import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";

import { NextResponse, type NextRequest } from "next/server";

import { apiPath, isUpload, maxBodyBytes, proxySettings, visitorAddress } from "@/lib/api-proxy";
import { connectionAddress } from "@/lib/connection-address";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// All that the API needs. Anything else, such as a header that claims to be
// from another proxy, stops here.
const REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "authorization",
  "content-length",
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

/** The reason to refuse a request, from its headers alone: its body is still unread. */
function refusal(req: NextRequest, path: string): Response | null {
  const upload = isUpload(req.method, path);
  // Only a guess at whether they are signed in, but it stops most strangers here.
  if (upload && !/(?:^|;\s*)__Host-session=[^;\s]/.test(req.headers.get("cookie") ?? "")) {
    return fail(401, "not_signed_in");
  }
  // Browsers always say how long a body is.
  if (req.headers.has("transfer-encoding")) return fail(411, "length_required");
  if (Number(req.headers.get("content-length")) > maxBodyBytes(upload)) {
    return fail(413, "too_large");
  }
  return null;
}

class Stalled extends Error {
  constructor(readonly uploading: boolean) {
    super("nothing moved for too long");
    this.name = "Stalled";
  }
}

/**
 * Sends the request to the API and gives back its response as soon as that starts.
 * Bodies pass through as they arrive, no faster than the other side takes them.
 *
 * Not with fetch(): the one in Next.js keeps a copy of each request body in memory.
 */
function send(
  req: NextRequest,
  url: string,
  headers: Record<string, string>,
  stallMs: number,
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const request = url.startsWith("https:") ? httpsRequest : httpRequest;
    const upstream = request(url, { method: req.method, headers, signal: req.signal }, resolve);
    // Has no effect once the response has started. The response then fails itself.
    upstream.on("error", reject);

    let uploading = false;
    // Counts from the last time that anything moved, in either direction.
    upstream.setTimeout(stallMs, () => upstream.destroy(new Stalled(uploading)));

    if (!req.body) {
      upstream.end();
      return;
    }
    uploading = true;
    const body = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
    body.on("end", () => (uploading = false));
    body.on("error", (err) => upstream.destroy(err));
    // If the API answers early, such as to refuse a file, read and drop the rest.
    // The browser may not look at the answer until it has sent everything.
    upstream.on("close", () => body.resume());
    body.pipe(upstream);
  });
}

async function forward(req: NextRequest): Promise<Response> {
  const path = apiPath(req.nextUrl.pathname);
  if (!path) return fail(404, "not_found");
  const refused = refusal(req, path);
  if (refused) return refused;

  const { apiUrl, secret, trustedHops, stallMs } = proxySettings();
  const headers: Record<string, string> = { "accept-encoding": "identity" };
  for (const name of REQUEST_HEADERS) {
    const value = req.headers.get(name);
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    if (value !== null) headers[name] = value;
  }
  const address = visitorAddress(
    req.headers.get("x-forwarded-for"),
    connectionAddress(req.headers),
    trustedHops,
  );
  if (secret && address) {
    headers["x-familia-client-address"] = address;
    headers["x-familia-proxy-secret"] = secret;
  }

  let upstream: IncomingMessage;
  try {
    upstream = await send(req, `${apiUrl}${path}${req.nextUrl.search}`, headers, stallMs);
  } catch (err) {
    if (err instanceof Stalled && err.uploading) {
      // The visitor stopped sending. Close, or the connection would wait for the rest.
      const res = fail(408, "upload_stalled");
      res.headers.set("Connection", "close");
      return res;
    }
    // The reason names the API's address, so it goes no further than the name.
    if (!req.signal.aborted) console.error(`could not reach the API: ${(err as Error).name}`);
    return fail(502, "api_unavailable");
  }

  const status = upstream.statusCode ?? 502;
  const responseHeaders = new Headers();
  const skipped = [
    ...CONNECTION_HEADERS,
    ...(upstream.headers.connection ?? "").split(",").map((name) => name.trim().toLowerCase()),
  ];
  for (const [name, values] of Object.entries(upstream.headersDistinct)) {
    if (skipped.includes(name)) continue;
    for (const value of values ?? []) responseHeaders.append(name, value);
  }
  responseHeaders.set("Cache-Control", "no-store");

  if ([204, 205, 304].includes(status)) {
    upstream.resume();
    return new Response(null, { status, headers: responseHeaders });
  }
  const body = Readable.toWeb(upstream) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers: responseHeaders });
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
