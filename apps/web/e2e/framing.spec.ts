// One visitor's broken request must never affect another visitor. Each test sends
// a bad request, written byte by byte, and then a normal one from another
// connection, 20 times.

import { createServer, type Server } from "node:http";
import { connect, type Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";

import { expect, test } from "@playwright/test";

import { PORTS } from "../playwright.config";

import { startWeb, stopWeb } from "./own-web";

import type { ChildProcess } from "node:child_process";

const TIMES = 20;
const COOKIE = "Cookie: __Host-session=x\r\n";
// If the bytes of a body are ever read as a request, it is this one.
const SMUGGLED = "GET /smuggled HTTP/1.1\r\nHost: api\r\n\r\n";
const BODY = SMUGGLED.padEnd(40, "x");

let api: Server;
let web: ChildProcess;
let connections = 0;
/** What the stand-in API understood, in order. */
const received: string[] = [];

test.beforeAll(async () => {
  api = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://api.invalid");
    const mode = url.searchParams.get("mode");
    received.push(`${req.method} ${url.pathname}`);
    if (mode === "early") {
      // Answers at once and leaves the body unread.
      res.writeHead(413, { "Content-Length": "5" }).end("early");
      return;
    }
    if (mode === "short") {
      res.writeHead(200, { "Content-Length": "100" });
      res.write("0123456789", () => res.socket?.destroy());
      return;
    }
    if (mode === "endless") {
      res.writeHead(200);
      const timer = setInterval(() => res.write("x".repeat(1000)), 10);
      res.on("close", () => clearInterval(timer));
      return;
    }
    if (mode === "not-modified") {
      res.writeHead(304, { "Content-Encoding": "gzip" }).end();
      return;
    }
    if (mode === "upgrade") {
      res.socket?.write(
        "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n",
      );
      return;
    }
    if (mode === "gzip") {
      res.writeHead(200, { "Content-Encoding": "gzip" }).end(gzipSync("packed"));
      return;
    }
    let size = 0;
    const answer = () => {
      const { "content-length": length, "transfer-encoding": encoding, expect } = req.headers;
      res.end(JSON.stringify({ n: url.searchParams.get("n"), size, length, encoding, expect }));
    };
    // Like the real API, which does not look for a body here.
    if (req.method === "GET" || req.method === "HEAD") {
      answer();
      return;
    }
    req.on("data", (chunk: Buffer) => (size += chunk.length));
    req.on("error", () => {});
    req.on("end", answer);
  });
  api.on("connection", () => connections++);
  web = await startWeb(api, 1);
});

test.afterAll(() => stopWeb(api, web));

test.beforeEach(() => {
  received.splice(0);
  connections = 0;
});

type Raw = { socket: Socket; text: () => string; closed: () => boolean };

function open(bytes: string): Raw {
  const socket = connect(PORTS.ownWeb, "127.0.0.1");
  let text = "";
  let closed = false;
  socket.on("data", (chunk) => (text += chunk.toString("latin1")));
  socket.on("error", () => {});
  socket.on("close", () => (closed = true));
  socket.write(bytes);
  return { socket, text: () => text, closed: () => closed };
}

async function until(condition: () => boolean, ms = 5_000): Promise<void> {
  const end = Date.now() + ms;
  while (!condition() && Date.now() < end) await sleep(5);
}

/** The status of the final response, after any "100 Continue". */
const statusOf = (raw: Raw) =>
  Number([...raw.text().matchAll(/^HTTP\/1\.1 (\d+)/gm)].map((m) => m[1]).find((s) => s !== "100"));

/** Sends the bytes and waits for the status. */
async function exchange(bytes: string): Promise<number> {
  const raw = open(bytes);
  await until(() => statusOf(raw) > 0 || raw.closed());
  const status = statusOf(raw);
  raw.socket.destroy();
  return status;
}

const head = (line: string, ...headers: string[]) =>
  [`${line} HTTP/1.1`, "Host: localhost", ...headers].join("\r\n") + `\r\n${COOKIE}\r\n`;

/** Runs `bad`, then a normal request, again and again. Gives what `bad` returned. */
async function repeatedly<T>(bad: () => Promise<T>): Promise<T[]> {
  const results: T[] = [];
  const normal: string[] = [];
  const expected: string[] = [];
  for (let i = 0; i < TIMES; i++) {
    results.push(await bad());
    const res = await fetch(`http://127.0.0.1:${PORTS.ownWeb}/api/users/me?n=${i}`);
    const answer = (await res.json().catch(() => null)) as { n?: string } | null;
    normal.push(`${res.status} ${answer?.n}`);
    expected.push(`200 ${i}`);
  }
  expect(normal).toEqual(expected);
  // Never one that has already served someone else.
  expect(connections).toBe(received.length);
  expect(received.filter((line) => line.includes("smuggled"))).toEqual([]);
  return results;
}

const all = <T>(value: T) => Array<T>(TIMES).fill(value);

test("every request has its own connection to the API, which is then closed", async () => {
  for (let i = 0; i < 15; i++) await repeatedly(async () => {});
  expect(connections).toBe(15 * TIMES);
  const left = () => new Promise((resolve) => api.getConnections((_err, count) => resolve(count)));
  await expect.poll(left).toBe(0);
});

for (const method of ["GET", "HEAD"]) {
  for (const extra of [[], ["Expect: 100-continue"]]) {
    test(`${method} with a body ${extra.join()}`, async () => {
      const bytes = head(`${method} /api/users/me`, "Content-Length: 40", ...extra) + BODY;
      expect(await repeatedly(() => exchange(bytes))).toEqual(all(400));
    });
  }

  test(`${method} that declares a body and sends none`, async () => {
    const bytes = head(`${method} /api/users/me`, "Content-Length: 40");
    expect(await repeatedly(() => exchange(bytes))).toEqual(all(400));
  });

  test(`${method} with a chunked body`, async () => {
    const bytes =
      head(`${method} /api/users/me`, "Transfer-Encoding: chunked") +
      `28\r\n${BODY.slice(0, 40)}\r\n0\r\n\r\n`;
    expect(await repeatedly(() => exchange(bytes))).toEqual(all(400));
  });

  test(`${method} that declares an empty body`, async () => {
    const bytes = head(`${method} /api/users/me`, "Content-Length: 0");
    expect(await repeatedly(() => exchange(bytes))).toEqual(all(200));
  });
}

for (const method of ["POST", "PATCH", "DELETE"]) {
  const path = method === "POST" ? "/api/vault/documents" : "/api/users/me";

  for (const extra of [[], ["Expect: 100-continue"]]) {
    test(`${method} with a whole body ${extra.join()}`, async () => {
      const bytes = head(`${method} ${path}`, `Content-Length: ${BODY.length}`, ...extra) + BODY;
      const answers = await repeatedly(async () => {
        const raw = open(bytes);
        await until(() => raw.text().includes("}"));
        raw.socket.destroy();
        return /\{.*\}/.exec(raw.text())?.[0];
      });
      const { length } = BODY;
      expect(answers).toEqual(
        all(JSON.stringify({ n: null, size: length, length: String(length) })),
      );
    });
  }

  test(`${method} with no body`, async () => {
    expect(await repeatedly(() => exchange(head(`${method} ${path}`)))).toEqual(all(200));
  });

  test(`${method} from a visitor who disconnects halfway`, async () => {
    const bytes = head(`${method} ${path}`, "Content-Length: 1000") + SMUGGLED;
    await repeatedly(async () => {
      const before = received.length;
      const raw = open(bytes);
      await until(() => received.length > before);
      raw.socket.destroy();
      await sleep(10);
    });
  });

  test(`${method} that the API answers before the body is finished`, async () => {
    // Half of them never send the rest, and the others send it after the answer.
    let count = 0;
    const statuses = await repeatedly(async () => {
      const raw = open(head(`${method} ${path}?mode=early`, "Content-Length: 1000") + SMUGGLED);
      await until(() => statusOf(raw) > 0);
      if (count++ % 2) raw.socket.write("x".repeat(1000 - SMUGGLED.length));
      await sleep(10);
      raw.socket.destroy();
      return statusOf(raw);
    });
    expect(statuses).toEqual(all(413));
  });
}

test("an upload that stalls", async () => {
  test.setTimeout(60_000);
  const bytes = head("POST /api/vault/documents", "Content-Length: 1000") + SMUGGLED;
  expect(await repeatedly(() => exchange(bytes))).toEqual(all(408));
});

for (const [what, bytes, status] of [
  ["an unlisted path", head("POST /api/not-listed", "Content-Length: 40") + BODY, 404],
  ["too large a body", head("POST /api/users/me", "Content-Length: 200000") + BODY, 413],
  [
    "no declared length",
    head("POST /api/users/me", "Transfer-Encoding: chunked") + `5\r\nhello\r\n0\r\n\r\n`,
    411,
  ],
] as const) {
  test(`a request that is refused for ${what}`, async () => {
    expect(await repeatedly(() => exchange(bytes))).toEqual(all(status));
    expect(received).toEqual(all("GET /users/me"));
  });
}

test("an API response that is cut short", async () => {
  // The visitor must see that it is not complete.
  const results = await repeatedly(() =>
    fetch(`http://127.0.0.1:${PORTS.ownWeb}/api/exports/x?mode=short`)
      .then((res) => res.text())
      .then(
        () => "complete",
        () => "cut off",
      ),
  );
  expect(results).toEqual(all("cut off"));
});

test("a visitor who disconnects during a download", async () => {
  await repeatedly(async () => {
    const raw = open(head("GET /api/exports/x?mode=endless"));
    await until(() => raw.text().includes("xxx"));
    raw.socket.destroy();
  });
});

test("an API response that is compressed, although we ask for none", async () => {
  const get = async () =>
    (await fetch(`http://127.0.0.1:${PORTS.ownWeb}/api/exports/x?mode=gzip`)).status;
  expect(await repeatedly(get)).toEqual(all(502));
});

test("a response without a body may name an encoding", async () => {
  const url = `http://127.0.0.1:${PORTS.ownWeb}/api/exports/x?mode=`;
  expect((await fetch(`${url}gzip`, { method: "HEAD" })).status).toBe(200);
  expect((await fetch(`${url}not-modified`)).status).toBe(304);
});

test("an API that wants to change the protocol", async () => {
  const get = () => exchange(head("GET /api/exports/x?mode=upgrade"));
  expect(await repeatedly(get)).toEqual(all(502));
});
