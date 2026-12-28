// A web server of a test's own, with a stand-in API behind it.

import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";

import { expect, test } from "@playwright/test";

import { PORTS } from "../playwright.config";

import type { Server as HttpServer } from "node:http";
import type { AddressInfo, Server } from "node:net";

const STANDALONE = "./.next/standalone/apps/web";

/** Modules, as text, that Node.js runs before or after the site's own preload.mjs. */
export type Preloads = { before?: string; after?: string };

/** The command that runs the server that ships, as in the Dockerfile. */
export function webCommand({ before, after }: Preloads = {}): string[] {
  const inline = (code?: string) =>
    code ? ["--import", `data:text/javascript,${encodeURIComponent(code)}`] : [];
  return [
    process.execPath,
    ...inline(before),
    "--import",
    `${STANDALONE}/preload.mjs`,
    ...inline(after),
    `${STANDALONE}/server.js`,
  ];
}

export const ownWebEnv = (api: string) => ({
  NODE_ENV: "production" as const,
  PATH: process.env.PATH,
  PORT: String(PORTS.ownWeb),
  API_INTERNAL_URL: api,
  WEB_PROXY_SECRET: "x".repeat(32),
  SUPPORT_EMAIL: "support@example.com",
  TESTERS_ONLY: "1",
});

/** The first page of a new server takes 8 to 10 seconds while the machine is busy. */
const START_MS = 30_000;

/** Resolves when the first page is answered with `status`. Gives the test the time for it. */
export async function startWeb(
  api: Server,
  stallSeconds: number,
  preloads: Preloads = {},
  status = 200,
): Promise<ChildProcess> {
  test.setTimeout(test.info().timeout + START_MS);
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  const [node = "", ...args] = webCommand(preloads);
  const web = spawn(node, args, {
    env: {
      ...ownWebEnv(`http://127.0.0.1:${(api.address() as AddressInfo).port}`),
      API_STALL_SECONDS: String(stallSeconds),
    },
    stdio: "ignore",
  });
  const answer = async () =>
    (await fetch(`http://127.0.0.1:${PORTS.ownWeb}/`).catch(() => null))?.status;
  try {
    await expect.poll(answer, { timeout: START_MS }).toBe(status);
  } catch (err) {
    await stopWeb(api, web);
    throw err;
  }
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
