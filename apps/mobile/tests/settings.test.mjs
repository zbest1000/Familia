// The addresses that a build of the app gets.

import { createRequire } from "node:module";

import { afterEach, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const configFor = require("../app.config.js");
const { expo } = require("../app.json");
const settings = () => configFor({ config: expo }).extra;

afterEach(() => vi.unstubAllEnvs());

it("the website and the support address come from the build", () => {
  expect(settings().webBaseUrl).toBe("http://localhost:3001");
  vi.stubEnv("EXPO_PUBLIC_WEB_BASE_URL", "https://app.example.com");
  vi.stubEnv("EXPO_PUBLIC_SUPPORT_EMAIL", "help@example.com");
  vi.stubEnv("EXPO_PUBLIC_ENV", "production");
  expect(settings()).toMatchObject({
    webBaseUrl: "https://app.example.com",
    supportEmail: "help@example.com",
  });
});

it.each(["preview", "production"])("a %s build needs a real support address", (profile) => {
  const { env } = require("../eas.json").build[profile];
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  expect(settings).toThrow("SUPPORT_EMAIL");
  vi.stubEnv("EXPO_PUBLIC_SUPPORT_EMAIL", undefined);
  expect(settings).toThrow("SUPPORT_EMAIL");
});
