// A web server of a test's own, with a stand-in API behind it.

import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";

import { expect } from "@playwright/test";

import { PORTS } from "../playwright.config";

import type { Server as HttpServer } from "node:http";
import type { AddressInfo, Server } from "node:net";

export async function startWeb(api: Server, stallSeconds: number): Promise<ChildProcess> {
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  const web = spawn(process.execPath, [".next/standalone/apps/web/server.js"], {
    env: {
      NODE_ENV: "production",
      PATH: process.env.PATH,
      PORT: String(PORTS.ownWeb),
      API_INTERNAL_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
      WEB_PROXY_SECRET: "x".repeat(32),
      API_STALL_SECONDS: String(stallSeconds),
    },
    stdio: "ignore",
  });
  await expect
    .poll(async () => (await fetch(`http://127.0.0.1:${PORTS.ownWeb}/`).catch(() => null))?.status)
    .toBe(200);
  return web;
}

export async function stopWeb(api: Server | HttpServer, web: ChildProcess): Promise<void> {
  if (web.exitCode === null) {
    web.kill();
    await once(web, "exit");
  }
  if ("closeAllConnections" in api) api.closeAllConnections();
  api.close();
}
