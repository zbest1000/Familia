// Large, slow and stalled transfers through /api, on a web server of its own
// with a stand-in API behind it.

import { execFile, type ChildProcess } from "node:child_process";
import { Agent, createServer, request, type IncomingMessage, type Server } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { expect, test } from "@playwright/test";

import { PORTS } from "../playwright.config";

import { startWeb, stopWeb } from "./own-web";

const MB = 1024 * 1024;
const STALL_SECONDS = 2;
const COOKIE = { Cookie: "__Host-session=x" };

const agent = new Agent({ keepAlive: true });

let api: Server;
let web: ChildProcess;
/** Bytes that the stand-in API received, for each request. */
const received: number[] = [];

test.beforeAll(async () => {
  api = createServer((req, res) => {
    const mode = new URL(req.url ?? "/", "http://api.invalid").searchParams.get("mode");
    const index = received.push(0) - 1;
    void (async () => {
      if (mode === "silent") return;
      if (mode === "refuse") {
        // Reads nothing of the body.
        res.writeHead(415).end("refused");
        return;
      }
      if (mode === "drip" || mode === "stall") {
        res.writeHead(200);
        for (let i = 0; i < 4; i++) {
          res.write("x");
          if (mode === "stall") return;
          await sleep((STALL_SECONDS * 1000) / 2);
        }
        res.end();
        return;
      }
      for await (const chunk of req) {
        received[index] = (received[index] ?? 0) + (chunk as Buffer).length;
        // Slower than the visitors, so whatever waits must wait somewhere.
        if (mode === "slow") await sleep(2);
      }
      res.end("done");
    })().catch(() => {});
  });
  web = await startWeb(api, STALL_SECONDS);
});

test.afterAll(async () => {
  agent.destroy();
  await stopWeb(api, web);
});

test.beforeEach(() => void received.splice(0));

type Result = { status: number; body: string; complete: boolean };

/** Sends `size` bytes and gives back the status, or 0 if the connection ended first. */
function post(
  path: string,
  size: number,
  headers: Record<string, string>,
  write: (req: ReturnType<typeof request>) => void = (req) => req.end(Buffer.alloc(size)),
): Promise<Result> {
  return new Promise((resolve) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: PORTS.ownWeb,
        path,
        method: "POST",
        headers: { "Content-Length": String(size), ...headers },
        // As browsers do.
        agent,
      },
      (res: IncomingMessage) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("error", () => {});
        res.on("close", () => {
          resolve({ status: res.statusCode ?? 0, body, complete: res.complete });
          req.destroy();
        });
      },
    );
    req.on("error", () => resolve({ status: 0, body: "", complete: false }));
    write(req);
  });
}

async function memoryMb(): Promise<number> {
  const { stdout } = await promisify(execFile)("ps", ["-o", "rss=", "-p", String(web.pid)]);
  return Number(stdout) / 1024;
}

/** How much the web server's memory grows during `load`, at most. */
async function growthDuring(load: Promise<unknown>, what: string): Promise<number> {
  const before = await memoryMb();
  let peak = before;
  let running = true;
  const done = load.finally(() => (running = false));
  while (running) {
    peak = Math.max(peak, await memoryMb());
    await sleep(20);
  }
  await done;
  // eslint-disable-next-line no-console -- the numbers are the point
  console.log(`${what}: ${before.toFixed(0)} MB before, ${peak.toFixed(0)} MB at most`);
  return peak - before;
}

const parallel = <T>(count: number, run: () => Promise<T>) =>
  Promise.all(Array.from({ length: count }, run));

for (const [what, path, size, headers, status] of [
  ["an unlisted path", "/api/not-listed", 20 * MB, COOKIE, 404],
  ["no session cookie", "/api/vault/documents", 20 * MB, {}, 401],
  ["a file that is too large", "/api/vault/documents", 40 * MB, COOKIE, 413],
  ["a large body where none belongs", "/api/users/me", 20 * MB, COOKIE, 413],
] as const) {
  test(`uses no memory for uploads with ${what}`, async () => {
    let results: Result[] = [];
    const load = parallel(12, () => post(path, size, headers)).then((r) => (results = r));
    expect(await growthDuring(load, what)).toBeLessThan(100);
    expect(results.map((r) => r.status)).toEqual(Array(12).fill(status));
    expect(received).toEqual([]);
  });
}

test("answers before the body arrives when it will refuse it", async () => {
  // Only the headers are sent.
  const only = (path: string, size: number, headers = {}) =>
    post(path, size, headers, (req) => req.flushHeaders());
  expect((await only("/api/not-listed", 20 * MB)).status).toBe(404);
  expect((await only("/api/vault/documents", 20 * MB)).status).toBe(401);
  expect((await only("/api/vault/documents", 40 * MB, COOKIE)).status).toBe(413);
});

test("passes on an early refusal by the API, which reads none of the file", async () => {
  const results: Result[] = [];
  for (let i = 0; i < 20; i++) {
    results.push(await post("/api/vault/documents?mode=refuse", 5 * MB, COOKIE));
  }
  expect(results).toEqual(results.map(() => ({ status: 415, body: "refused", complete: true })));
  const open = () => new Promise((resolve) => api.getConnections((_err, n) => resolve(n)));
  await expect.poll(open).toBe(0);
});

test("keeps no copy of 12 uploads at once", async () => {
  let results: Result[] = [];
  const load = parallel(12, () => post("/api/vault/documents?mode=slow", 20 * MB, COOKIE));
  expect(
    await growthDuring(
      load.then((r) => (results = r)),
      "12 valid uploads",
    ),
  ).toBeLessThan(120);
  expect(results.map((r) => r.status)).toEqual(Array(12).fill(200));
  expect(received).toEqual(Array(12).fill(20 * MB));
});

test("gives up when the API does not begin to answer", async () => {
  const start = Date.now();
  const res = await fetch(`http://127.0.0.1:${PORTS.ownWeb}/api/users/me?mode=silent`);
  expect(res.status).toBe(502);
  expect(Date.now() - start).toBeLessThan(STALL_SECONDS * 1000 + 2_000);
});

test("lets slow transfers finish, however long they take", async () => {
  const [download, upload] = await Promise.all([
    fetch(`http://127.0.0.1:${PORTS.ownWeb}/api/exports/x?mode=drip`).then((res) => res.text()),
    post("/api/vault/documents", 4, COOKIE, (req) => {
      void (async () => {
        for (let i = 0; i < 4; i++) {
          req.write("x");
          await sleep((STALL_SECONDS * 1000) / 2);
        }
        req.end();
      })();
    }),
  ]);
  expect(download).toBe("xxxx");
  expect(upload).toMatchObject({ status: 200, body: "done" });
});

test("ends a transfer that has stalled", async () => {
  const start = Date.now();
  const [download, upload] = await Promise.all([
    fetch(`http://127.0.0.1:${PORTS.ownWeb}/api/exports/x?mode=stall`).then((res) =>
      res.text().then(
        () => "complete",
        () => "cut off",
      ),
    ),
    post("/api/vault/documents", 4, COOKIE, (req) => req.write("x")),
  ]);
  expect(download).toBe("cut off");
  expect(upload.status).toBe(408);
  expect(Date.now() - start).toBeLessThan(STALL_SECONDS * 1000 + 3_000);
});
