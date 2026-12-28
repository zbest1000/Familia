// Forwards /api/* to the API, so that the session cookie belongs to this site
// and the browser never learns the API's address.

import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable, Transform } from "node:stream";

import { NextResponse, type NextRequest } from "next/server";

import {
  apiPath,
  isUpload,
  maxBodyBytes,
  proxySettings,
  takesPut,
  visitorAddress,
} from "@/lib/api-proxy";
import { connectionAddress } from "@/lib/connection-address";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// All that the API needs. Anything else, such as a header that claims to be
// from another proxy, stops here. Never add one that describes the message itself,
// such as content-length, transfer-encoding or expect: see send().
const REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "cookie",
  "idempotency-key",
  "origin",
  "user-agent",
  "x-familia-person",
  "x-requested-with",
];

// About one message or connection, not about the content. This server sets its own.
const CONNECTION_HEADERS = [
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** How long the visitor says the body is. Node.js has already refused anything but a number. */
const declaredBytes = (req: NextRequest) => Number(req.headers.get("content-length") ?? 0);

const SESSION_COOKIE = "__Host-session=";

const hasSessionCookie = (req: NextRequest) =>
  (req.headers.get("cookie") ?? "")
    .split(";")
    .map((cookie) => cookie.trim())
    .some((cookie) => cookie.startsWith(SESSION_COOKIE) && cookie !== SESSION_COOKIE);

/** The reason to refuse a request, from its headers alone: its body is still unread. */
function refusal(req: NextRequest, path: string): Response | null {
  if (req.method === "PUT" && !takesPut(path)) return fail(405, "method_not_allowed");
  // Next.js would drop the body.
  const bodyless = req.method === "GET" || req.method === "HEAD";
  if (bodyless && (req.headers.has("transfer-encoding") || declaredBytes(req) > 0)) {
    return fail(400, "unexpected_body");
  }
  const upload = isUpload(req.method, path);
  // Only a guess at whether they are signed in, but it stops most strangers here.
  if (upload && !hasSessionCookie(req)) {
    return fail(401, "not_signed_in");
  }
  // Browsers always say how long a body is.
  if (req.headers.has("transfer-encoding")) return fail(411, "length_required");
  if (declaredBytes(req) > maxBodyBytes(req.method, path)) return fail(413, "too_large");
  return null;
}

class Stalled extends Error {
  constructor(readonly uploading: boolean) {
    super("nothing moved for too long");
    this.name = "Stalled";
  }
}

/** Passes on exactly `length` bytes, and fails if there are fewer or more. */
function exactly(length: number): Transform {
  let left = length;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      left -= chunk.length;
      if (left < 0) done(new Error("the body is longer than declared"));
      else done(null, chunk);
    },
    flush(done) {
      done(left > 0 ? new Error("the body is shorter than declared") : null);
    },
  });
}

/**
 * Sends the request to the API and gives back its response as soon as that starts.
 * Bodies pass through as they arrive, no faster than the other side takes them.
 *
 * Each request has its own connection to the API, which is closed afterwards. On a
 * connection that is used again, anything out of step, such as bytes that the API
 * sends too late, would reach the next visitor as their answer.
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
    const length = req.body ? declaredBytes(req) : 0;
    let uploading = length > 0;

    const request = url.startsWith("https:") ? httpsRequest : httpRequest;
    const upstream = request(url, {
      agent: false,
      method: req.method,
      headers: {
        ...headers,
        // We close the connection, not the API. If the API closed it after refusing a
        // file that it has not read, its answer would be lost.
        connection: "keep-alive",
        ...(uploading && { "content-length": String(length) }),
      },
      signal: req.signal,
    });
    upstream.on("response", (response) => {
      // The API answered early, such as to refuse a file, and may not read the rest.
      if (uploading) response.on("end", () => upstream.destroy());
      resolve(response);
    });
    // Status 101. We never ask for another protocol.
    upstream.on("upgrade", (_response, socket) => {
      socket.destroy();
      reject(new Error("the API changed the protocol"));
    });
    // Has no effect once the response has started. The response then fails itself.
    upstream.on("error", reject);
    // Counts from the last time that anything moved, in either direction.
    upstream.setTimeout(stallMs, () => upstream.destroy(new Stalled(uploading)));

    if (!uploading) {
      upstream.end();
      return;
    }
    const body = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);
    const checked = exactly(length);
    checked.on("end", () => (uploading = false));
    for (const part of [body, checked]) part.on("error", (err) => upstream.destroy(err));
    body.pipe(checked).pipe(upstream);
    upstream.on("close", () => {
      // Read and drop the rest. The browser may not look at an early answer until
      // it has sent everything.
      body.unpipe();
      body.resume();
    });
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
  const bodiless = req.method === "HEAD" || [204, 205, 304].includes(status);

  // We asked for none. Next.js removes this header from what we return, so the
  // visitor would get bytes that they cannot read.
  if (!bodiless && (upstream.headers["content-encoding"] ?? "identity") !== "identity") {
    upstream.destroy();
    console.error("the API compressed a response, although asked not to");
    return fail(502, "api_unavailable");
  }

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

  if (bodiless) {
    upstream.resume();
    return new Response(null, { status, headers: responseHeaders });
  }
  const body = Readable.toWeb(upstream) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers: responseHeaders });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
