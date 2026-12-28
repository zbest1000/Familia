// /api on the web server: what it lets through, and whose address it reports.
// The first web server has the real API behind it. The second runs the same
// build, with a stand-in API that shows exactly what it was sent.

import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer, request, type IncomingMessage, type Server } from "node:http";

import { hasDrafts } from "@familia/copy";
import { expect, test } from "@playwright/test";

import { OTHER_WEB, PORTS, WEB } from "../playwright.config";

import { ownWebEnv, webCommand } from "./own-web";

type Answer = { status: number; headers: IncomingMessage["headers"]; body: Buffer };
type Options = {
  method?: string;
  headers?: Record<string, string>;
  /** Where the visitor connects from. */
  from?: string;
  body?: Iterable<Buffer>;
};

/** A request exactly as written: `fetch` would tidy up the path. */
function send(site: string, path: string, options: Options = {}): Promise<Answer> {
  const { hostname, port } = new URL(site);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: hostname === "localhost" ? "127.0.0.1" : hostname,
        port,
        path,
        method: options.method ?? "GET",
        headers: options.headers,
        localAddress: options.from,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        );
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    for (const chunk of options.body ?? []) req.write(chunk);
    req.end();
  });
}

test.describe("with the real API", () => {
  const NOT_FORWARDED = [
    "/api/health",
    "/api/health/live",
    "/api/health/ready",
    "/api/health/startup",
    "/api/auth/signin/verify",
    "/api/auth/signup/verify",
    "/api/auth/refresh",
    "/api/auth/signout",
    "/api/HEALTH/ready",
    "/api/users/../health/ready",
    "/api/users/%2e%2e/health/ready",
    "/api/users/..%2fhealth/ready",
    "/api/users%2f..%2fhealth%2fready",
    "/api/users\\..\\health\\ready",
    "/api/health%2fready",
    "/api/family/..;/health/ready",
    "/api//health/ready",
    "/api/usersx",
    "/api/@evil.example/users",
    "/api",
  ];
  for (const path of NOT_FORWARDED) {
    test(`does not forward ${path}`, async () => {
      const { status, headers, body } = await send(WEB, path);
      // 308: Next.js tidies "//" and "\" first. The visitor may then ask again.
      expect([404, 308]).toContain(status);
      expect(body.toString()).not.toMatch(/"checks"|"status":"ok"/);
      if (status === 308) {
        const next = await send(WEB, new URL(headers.location ?? "", WEB).pathname);
        expect(next.status).toBe(404);
      }
    });
  }

  test("forwards what the website uses", async () => {
    const res = await send(WEB, "/api/users/me");
    expect(res.status).toBe(401);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  test("limits each visitor by their own address, whatever they claim", async () => {
    let claims = 0;
    // What the Ingress sends: whatever the visitor claimed, then their address.
    const attempt = async (visitor: string) => {
      const claim = `6.6.6.${claims++}`;
      const res = await send(WEB, "/api/auth/signup/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": "2",
          "X-Forwarded-For": `${claim}, ${visitor}`,
          "X-Real-IP": claim,
          Forwarded: `for=${claim}`,
          "X-Familia-Connection": claim,
          "X-Familia-Client-Address": claim,
          "X-Familia-Proxy-Secret": "guess",
        },
        body: [Buffer.from("{}")],
      });
      return res.status;
    };
    for (let i = 0; i < 10; i++) expect(await attempt("198.51.100.7")).toBe(400);
    expect(await attempt("198.51.100.7")).toBe(429);
    // Someone else is not affected.
    expect(await attempt("198.51.100.8")).toBe(400);
  });
});

test.describe("with another API, and no proxy in front", () => {
  let api: Server;
  const received: { url: string; method: string; headers: IncomingMessage["headers"] }[] = [];

  test.beforeAll(async () => {
    api = createServer((req, res) => {
      received.push({ url: req.url ?? "", method: req.method ?? "", headers: req.headers });
      const url = new URL(req.url ?? "/", "http://api.invalid");
      const reply = url.searchParams.get("reply");
      if (reply === "redirect") {
        res.writeHead(302, { Location: "https://files.example/x" }).end();
        return;
      }
      if (reply === "empty") {
        res.writeHead(204).end();
        return;
      }
      if (reply === "file") {
        // Sends the first part, and the rest only when the visitor has read it.
        res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": "x" });
        res.write("first");
        release = () => res.end("second");
        return;
      }
      const hash = createHash("sha256");
      let size = 0;
      req.on("data", (chunk: Buffer) => {
        size += chunk.length;
        hash.update(chunk);
      });
      req.on("end", () => {
        res.writeHead(418, {
          "Content-Type": "application/json",
          "Set-Cookie": ["a=1; Path=/; HttpOnly", "b=2; Path=/"],
          Connection: "keep-alive, X-Hop",
          "X-Hop": "for one connection",
          "Cache-Control": "public, max-age=600",
        });
        res.end(JSON.stringify({ size, sha256: hash.digest("hex") }));
      });
    });
    await new Promise<void>((resolve) => api.listen(PORTS.otherApi, "127.0.0.1", resolve));
  });
  test.afterAll(() => {
    api.closeAllConnections();
    api.close();
  });
  test.beforeEach(() => void received.splice(0));
  let release = () => {};

  test("passes on the status and cookies, but no connection headers or caching", async () => {
    const res = await send(OTHER_WEB, "/api/users/me?a=1&b=%2F..%2F");
    expect(received[0]?.url).toBe("/base/users/me?a=1&b=%2F..%2F");
    expect(res.status).toBe(418);
    expect(res.headers["set-cookie"]).toEqual(["a=1; Path=/; HttpOnly", "b=2; Path=/"]);
    expect(res.headers["x-hop"]).toBeUndefined();
    expect(res.headers["cache-control"]).toBe("no-store");
    // The secret is for the API only.
    expect(JSON.stringify(res.headers)).not.toMatch(/familia/i);
  });

  test("reports the address of the connection, whatever a visitor claims", async () => {
    await send(OTHER_WEB, "/api/users/me", {
      from: "127.0.0.51",
      headers: {
        "X-Forwarded-For": "6.6.6.6, 198.51.100.7",
        "X-Familia-Client-Address": "6.6.6.6",
        "X-Familia-Connection": "6.6.6.6",
      },
    });
    const { headers } = received[0] ?? { headers: {} };
    expect(headers["x-familia-client-address"]).toMatch(/^(::ffff:)?127\.0\.0\.51$/);
    expect(headers["x-familia-proxy-secret"]).toMatch(/.{32}/);
    expect(headers["x-forwarded-for"]).toBeUndefined();
    expect(headers["x-familia-connection"]).toBeUndefined();
  });

  test("does not follow a redirect", async () => {
    const res = await send(OTHER_WEB, "/api/vault/documents?reply=redirect");
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("https://files.example/x");
    expect((await send(OTHER_WEB, "/api/web/auth/session?reply=empty")).status).toBe(204);
  });

  test("sends a large upload whole", async () => {
    const parts = Array.from({ length: 25 }, () => randomBytes(1024 * 1024));
    const res = await send(OTHER_WEB, "/api/vault/documents", {
      method: "POST",
      headers: { Cookie: "__Host-session=x", "Content-Length": String(25 * 1024 * 1024) },
      body: parts,
    });
    const hash = createHash("sha256");
    for (const part of parts) hash.update(part);
    expect(JSON.parse(res.body.toString())).toEqual({
      size: 25 * 1024 * 1024,
      sha256: hash.digest("hex"),
    });
  });

  test("refuses an upload that is too large, instead of sending part of it", async () => {
    const size = 27 * 1024 * 1024;
    const res = await send(OTHER_WEB, "/api/vault/documents", {
      method: "POST",
      headers: { Cookie: "__Host-session=x", "Content-Length": String(size) },
      body: [Buffer.alloc(size)],
    });
    expect(res.status).toBe(413);
    const unknown = await send(OTHER_WEB, "/api/vault/documents", {
      method: "POST",
      headers: { Cookie: "__Host-session=x", "Transfer-Encoding": "chunked" },
      body: [Buffer.from("x")],
    });
    expect(unknown.status).toBe(411);
    expect(received).toEqual([]);
  });

  // 418 is from the API above, so the upload was sent on.
  for (const [cookie, status] of [
    ["__Host-session=x", 418],
    ["a=1; __Host-session=x; b=2", 418],
    ["a=1;__Host-session=x", 418],
    ["__Host-session=", 401],
    ["__Host-session=; a=1", 401],
    ["not__Host-session=x", 401],
    ["a=__Host-session=x", 401],
    ["", 401],
  ] as const) {
    test(`answers ${status} to an upload with the cookies "${cookie}"`, async () => {
      const res = await send(OTHER_WEB, "/api/vault/documents", {
        method: "POST",
        headers: { Cookie: cookie, "Content-Length": "1" },
        body: [Buffer.from("x")],
      });
      expect(res.status).toBe(status);
    });
  }

  test("sends a download as it arrives", async () => {
    const res = await fetch(`${OTHER_WEB}/api/exports/x?reply=file`);
    const reader = res.body?.getReader();
    const first = await reader?.read();
    expect(Buffer.from(first?.value ?? []).toString()).toBe("first");
    release();
    const second = await reader?.read();
    expect(Buffer.from(second?.value ?? []).toString()).toBe("second");
    expect(res.headers.get("content-type")).toBe("application/pdf");
  });
});

test("answers clearly when the API cannot be reached", async () => {
  // Nothing listens there outside the tests above.
  const res = await send(OTHER_WEB, "/api/users/me");
  expect(res.status).toBe(502);
  expect(res.body.toString()).toBe('{"error":"api_unavailable"}');
});

for (const [name, value, why = name] of [
  ["API_INTERNAL_URL", ""],
  ["API_INTERNAL_URL", "familia-api"],
  ["WEB_PROXY_SECRET", "x".repeat(31)],
  ["TRUSTED_PROXY_HOPS", "all"],
  ["API_STALL_SECONDS", "0"],
  ["SUPPORT_EMAIL", ""],
  ["SUPPORT_EMAIL", "support"],
  ["TESTERS_ONLY", "yes"],
  // Once every text is approved, it starts.
  ...(hasDrafts() ? ([["TESTERS_ONLY", "", "these legal texts are drafts"]] as const) : []),
] as const) {
  test(`does not start with ${name}="${value}"`, async () => {
    const [node = "", ...args] = webCommand();
    const child = spawn(node, args, {
      env: { ...ownWebEnv("http://localhost:1"), [name]: value },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 15_000);
    const code = await new Promise((resolve) => child.once("exit", resolve));
    clearTimeout(timer);
    expect(output).toContain(`Refusing to start: ${why}`);
    expect(code).toBeGreaterThan(0);
  });
}
