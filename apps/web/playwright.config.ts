import { randomBytes } from "node:crypto";

import { defineConfig } from "@playwright/test";

// Browser tests against the real API and the server that ships. Build both first:
//
//   pnpm turbo run build --filter=@familia/api --filter=@familia/web
//   pnpm --filter @familia/web exec playwright test --trace off
//
// They need Postgres and Redis (MIGRATION_DATABASE_URL and REDIS_URL, as the API
// tests do). They make their own database and remove it.

// Nine in a row, and then one for each worker. Set E2E_FIRST_PORT if another copy of these tests is running.
const FIRST_PORT = Number(process.env.E2E_FIRST_PORT ?? 3111);

/** Fixed, because the web app's address is part of the API's settings. */
export const PORTS = {
  web: FIRST_PORT,
  otherWeb: FIRST_PORT + 1,
  api: FIRST_PORT + 2,
  control: FIRST_PORT + 3,
  otherApi: FIRST_PORT + 4,
  noFamilyWeb: FIRST_PORT + 5,
  noFamilyApi: FIRST_PORT + 6,
  noFamilyControl: FIRST_PORT + 7,
  /** Another site, for the tests that must not reach one. */
  elsewhere: FIRST_PORT + 8,
  /** For tests that start a web server themselves. Workers run them at the same time. */
  ownWeb: FIRST_PORT + 9 + Number(process.env.TEST_PARALLEL_INDEX ?? 0),
};
export const WEB = `http://localhost:${PORTS.web}`;
/** The same build, with no proxy in front and another API behind it. */
export const OTHER_WEB = `http://localhost:${PORTS.otherWeb}`;
/** The same build again, with an API of its own, and family features off in both. */
export const NO_FAMILY_WEB = `http://localhost:${PORTS.noFamilyWeb}`;

/** New for each run. The API and the web servers below must have the same one. */
const proxySecret = randomBytes(32).toString("hex");
const START_WEB =
  "mkdir -p .next/standalone/apps/web/.next/static && " +
  "cp -R .next/static/. .next/standalone/apps/web/.next/static/ && " +
  "exec node --import ./.next/standalone/apps/web/preload.mjs .next/standalone/apps/web/server.js";

/** The real API with a database of its own. */
const apiServer = (port: number, controlPort: number, origin: string, env = {}) => ({
  command: "exec node --import tsx tests/support/e2e-api.ts",
  cwd: "../api",
  url: `http://localhost:${port}/health/ready`,
  gracefulShutdown: { signal: "SIGTERM", timeout: 20_000 } as const,
  timeout: 60_000,
  env: {
    PORT: String(port),
    CONTROL_PORT: String(controlPort),
    WEB_ORIGINS: origin,
    WEB_PROXY_SECRET: proxySecret,
    LOG_LEVEL: "warn",
    // As the website, for what only a test version shows.
    TESTERS_ONLY: "1",
    ...env,
  },
});

const webServer = (port: number, api: string, env: Record<string, string>) => ({
  command: START_WEB,
  url: `http://localhost:${port}`,
  env: {
    PORT: String(port),
    API_INTERNAL_URL: api,
    WEB_PROXY_SECRET: proxySecret,
    SUPPORT_EMAIL: "support@example.com",
    TESTERS_ONLY: "1",
    ...env,
  },
});

export default defineConfig({
  testDir: "e2e",
  // The tests share one API and its email, so one at a time.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: WEB, browserName: "chromium" },
  // TRUSTED_PROXY_HOPS is 1 as behind an Ingress. See `test` in e2e/people.ts.
  webServer: [
    apiServer(PORTS.api, PORTS.control, WEB),
    apiServer(PORTS.noFamilyApi, PORTS.noFamilyControl, NO_FAMILY_WEB, {
      FAMILY_ENABLED: "0",
      CONNECT_SYSTEMS: "",
      // Only here, so that the other site is as before the owner registers with Google and Apple.
      E2E_WALLETS: "1",
    }),
    webServer(PORTS.web, `http://localhost:${PORTS.api}`, { TRUSTED_PROXY_HOPS: "1" }),
    webServer(PORTS.otherWeb, `http://localhost:${PORTS.otherApi}/base/`, {
      TRUSTED_PROXY_HOPS: "0",
    }),
    webServer(PORTS.noFamilyWeb, `http://localhost:${PORTS.noFamilyApi}`, {
      TRUSTED_PROXY_HOPS: "1",
      FAMILY_ENABLED: "0",
    }),
  ],
});
