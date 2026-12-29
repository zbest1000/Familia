// The addresses that a build of the app gets, and what it may do on an Android phone.

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const configFor = require("../app.config.js");
const { expo } = require("../app.json");
const settings = () => configFor({ config: expo }).extra;

beforeEach(() => vi.stubEnv("NODE_ENV", "development")); // as with `expo start`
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
  vi.stubEnv("EXPO_PUBLIC_SUPPORT_EMAIL", "help@example.com");
  expect(settings().supportEmail).toBe("help@example.com");
  for (const address of [undefined, "", "http://app.example.com", "app.example.com"]) {
    vi.stubEnv("EXPO_PUBLIC_WEB_BASE_URL", address);
    expect(settings, address).toThrow("EXPO_PUBLIC_WEB_BASE_URL");
  }
});

it.each(["production", undefined])("NODE_ENV %s needs to know what it is for", (mode) => {
  vi.stubEnv("NODE_ENV", mode);
  expect(settings).toThrow("EXPO_PUBLIC_ENV");
  vi.stubEnv("EXPO_PUBLIC_ENV", "development");
  expect(settings().webBaseUrl).toBe("http://localhost:3001");
});

describe("on Android", () => {
  const { android } = expo;

  it("asks for nothing that the app doesn't use, besides the health data to come", () => {
    // Health Connect's are declared already. Unlocking adds its own (expo-local-authentication).
    expect(android.permissions.filter((one) => !one.includes(".permission.health.READ_"))).toEqual(
      [],
    );
    expect(android.permissions).toHaveLength(4);
    expect(android.blockedPermissions).toEqual([
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ]);
  });

  it("is not copied into the person's Google backup", () => {
    expect(android.allowBackup).toBe(false);
  });

  it("has all its pictures", () => {
    const { foregroundImage, monochromeImage } = android.adaptiveIcon;
    const splash = expo.plugins.find(([name]) => name === "expo-splash-screen")[1].image;
    for (const file of [expo.icon, foregroundImage, monochromeImage, splash]) {
      expect(existsSync(fileURLToPath(new URL(`../${file}`, import.meta.url))), file).toBe(true);
    }
  });

  it("sends things without https only in development", () => {
    const plain = () =>
      configFor({ config: expo }).plugins.filter((plugin) => typeof plugin === "function");
    expect(plain()).toHaveLength(1);
    vi.stubEnv("EXPO_PUBLIC_WEB_BASE_URL", "https://app.example.com");
    vi.stubEnv("EXPO_PUBLIC_SUPPORT_EMAIL", "help@example.com");
    for (const profile of ["preview", "production"]) {
      vi.stubEnv("EXPO_PUBLIC_ENV", profile);
      expect(plain()).toEqual([]);
    }
  });

  it("has an app file for testers, and the kind that Google Play takes", () => {
    const { build } = require("../eas.json");
    expect(build.preview.android.buildType).toBe("apk");
    expect(build.production.android.buildType).toBe("app-bundle");
  });
});
