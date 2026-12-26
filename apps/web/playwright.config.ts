import { randomBytes } from "node:crypto";

import { defineConfig } from "@playwright/test";

// Browser tests against the real API and the server that ships. Build both first:
//
//   pnpm turbo run build --filter=@familia/api --filter=@familia/web
//   pnpm --filter @familia/web exec playwright test --trace off
//
// They need Postgres and Redis (MIGRATION_DATABASE_URL and REDIS_URL, as the API
// tests do). They make their own database and remove it.

/** Fixed, because the web app's address is part of the API's settings. */
export const PORTS = {
  web: 3111,
  otherWeb: 3112,
  api: 3113,
  control: 3114,
  otherApi: 3115,
  /** For tests that start a web server themselves. */
  ownWeb: 3116,
};
export const WEB = `http://localhost:${PORTS.web}`;
/** The same build, with no proxy in front and another API behind it. */
export const OTHER_WEB = `http://localhost:${PORTS.otherWeb}`;

/** New for each run. The API and the web servers below must have the same one. */
const proxySecret = randomBytes(32).toString("hex");
const START_WEB =
  "mkdir -p .next/standalone/apps/web/.next/static && " +
  "cp -R .next/static/. .next/standalone/apps/web/.next/static/ && " +
  "exec node .next/standalone/apps/web/server.js";

export default defineConfig({
  testDir: "e2e",
  // The tests share one API and its email, so one at a time.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: WEB, browserName: "chromium" },
  webServer: [
    {
      command: "exec node --import tsx tests/support/e2e-api.ts",
      cwd: "../api",
      url: `http://localhost:${PORTS.api}/health/ready`,
      gracefulShutdown: { signal: "SIGTERM", timeout: 20_000 },
      timeout: 60_000,
      env: {
        PORT: String(PORTS.api),
        CONTROL_PORT: String(PORTS.control),
        WEB_ORIGINS: WEB,
        WEB_PROXY_SECRET: proxySecret,
        LOG_LEVEL: "warn",
      },
    },
    {
      command: START_WEB,
      url: WEB,
      env: {
        PORT: String(PORTS.web),
        API_INTERNAL_URL: `http://localhost:${PORTS.api}`,
        WEB_PROXY_SECRET: proxySecret,
        // As behind an Ingress. See `test` in e2e/people.ts.
        TRUSTED_PROXY_HOPS: "1",
      },
    },
    {
      command: START_WEB,
      url: OTHER_WEB,
      env: {
        PORT: String(PORTS.otherWeb),
        API_INTERNAL_URL: `http://localhost:${PORTS.otherApi}/base/`,
        WEB_PROXY_SECRET: proxySecret,
        TRUSTED_PROXY_HOPS: "0",
      },
    },
  ],
});
