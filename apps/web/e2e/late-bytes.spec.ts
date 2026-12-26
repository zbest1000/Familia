// If the API ever sent bytes after a finished response, they must reach nobody. On
// a connection that is used again, the next visitor would get them as their answer.

import { get } from "node:http";
import { createServer, type Server, type Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

import { expect, test } from "@playwright/test";

import { PORTS } from "../playwright.config";

import { startWeb, stopWeb } from "./own-web";

import type { ChildProcess } from "node:child_process";

const response = (n: string) => {
  const body = JSON.stringify({ n });
  return `HTTP/1.1 200 OK\r\nContent-Length: ${body.length}\r\n\r\n${body}`;
};

let api: Server;
let web: ChildProcess;
let delay = 0;
let late = 0;
const sockets = new Set<Socket>();

test.beforeAll(async () => {
  // Not an HTTP server of Node.js, which cannot send anything after a response.
  api = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    let pending = "";
    socket.on("data", (chunk) => {
      pending += chunk.toString("latin1");
      for (let end; (end = pending.indexOf("\r\n\r\n")) >= 0; pending = pending.slice(end + 4)) {
        const n = /[?&]n=(\d+)/.exec(pending.slice(0, end))?.[1] ?? "none";
        const write = (text: string) => socket.writable && socket.write(response(text));
        // Takes a moment to answer, so the extra bytes can overtake the next answer.
        setTimeout(() => {
          write(n);
          setTimeout(() => {
            late++;
            write("someone else");
          }, delay);
        }, 10);
      }
    });
  });
  web = await startWeb(api, 2);
});

test.afterAll(async () => {
  for (const socket of sockets) socket.destroy();
  await stopWeb(api, web);
});

/** A visitor with a connection of their own. */
const visit = (n: number) =>
  new Promise<string>((resolve) => {
    const url = `http://127.0.0.1:${PORTS.ownWeb}/api/users/me?n=${n}`;
    get(url, { agent: false }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("close", () => resolve(`${res.statusCode} ${body}`));
    }).on("error", (err) => resolve(err.message));
  });

for (const ms of [5, 50]) {
  test(`each visitor gets their own answer when the API sends more ${ms} ms later`, async () => {
    delay = ms;
    late = 0;
    const answers: string[] = [];
    for (let n = 0; n < 20; n++) {
      answers.push(await visit(n));
      // Mostly the next visitor is already waiting when the extra bytes arrive.
      await sleep(n % 5 === 4 ? ms * 1.5 : 0);
    }
    expect(answers).toEqual(answers.map((_, n) => `200 {"n":"${n}"}`));
    await expect.poll(() => late).toBe(20);
  });
}
