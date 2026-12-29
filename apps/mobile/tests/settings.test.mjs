// The addresses that a build of the app gets, and what it may do on an Android phone.

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const configFor = require("../app.config.js");
const { expo } = require("../app.json");
const settings = () => configFor({ config: expo }).extra;

/** As the owner would write them. */
const REAL = {
  EXPO_PUBLIC_API_BASE_URL: "https://api.our-app.test",
  EXPO_PUBLIC_WEB_BASE_URL: "https://app.our-app.test",
  EXPO_PUBLIC_SUPPORT_EMAIL: "help@our-app.org",
};
const stubReal = () => Object.entries(REAL).forEach(([name, value]) => vi.stubEnv(name, value));

beforeEach(() => vi.stubEnv("NODE_ENV", "development")); // as with `expo start`
afterEach(() => vi.unstubAllEnvs());

it("the addresses of the API, the website and support come from the build", () => {
  expect(settings()).toMatchObject({
    apiBaseUrl: "http://localhost:3000",
    webBaseUrl: "http://localhost:3001",
  });
  stubReal();
  vi.stubEnv("EXPO_PUBLIC_ENV", "production");
  expect(settings()).toMatchObject({
    apiBaseUrl: REAL.EXPO_PUBLIC_API_BASE_URL,
    webBaseUrl: REAL.EXPO_PUBLIC_WEB_BASE_URL,
    supportEmail: REAL.EXPO_PUBLIC_SUPPORT_EMAIL,
  });
});

describe.each(["preview", "production"])("a %s build", (profile) => {
  const { env } = require("../eas.json").build[profile];

  it.each(Object.keys(REAL))("needs a real %s, and not the one in eas.json", (name) => {
    stubReal();
    vi.stubEnv("EXPO_PUBLIC_ENV", profile);
    expect(settings()).toMatchObject({ supportEmail: REAL.EXPO_PUBLIC_SUPPORT_EMAIL });
    const isEmail = name.endsWith("EMAIL");
    const wrong = isEmail
      ? ["help@example.com", "help@mail.example.com", "help"]
      : ["http://app.our-app.test", "app.our-app.test", "https://example.com", "https://"];
    for (const value of [env[name], undefined, "", ...wrong]) {
      vi.stubEnv(name, value);
      expect(settings, value).toThrow(isEmail ? "SUPPORT_EMAIL" : name);
    }
  });

  it("takes an address that only looks a little like an example", () => {
    stubReal();
    vi.stubEnv("EXPO_PUBLIC_ENV", profile);
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://api.myexample.com");
    expect(settings().apiBaseUrl).toBe("https://api.myexample.com");
  });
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
    // Reminders are shown by the phone, also after it was turned off and on. They may come a few
    // minutes late, so the app doesn't ask for exact alarms, which Google allows few apps.
    expect(android.permissions.filter((one) => !one.includes(".permission.health.READ_"))).toEqual([
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.RECEIVE_BOOT_COMPLETED",
    ]);
    expect(android.permissions).toHaveLength(6);
    // The others come with expo-notifications: for messages from Google's servers, and for a
    // number on the icon of the app, which it doesn't show.
    const [files, moreFiles, window, ...others] = android.blockedPermissions;
    expect([files, moreFiles, window]).toEqual([
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ]);
    expect(others).toContain("com.google.android.c2dm.permission.RECEIVE");
    expect(others.filter((one) => android.permissions.includes(one))).toEqual([]);
  });

  it("is not copied into the person's Google backup", () => {
    expect(android.allowBackup).toBe(false);
  });

  it("has all its pictures", () => {
    const { foregroundImage, monochromeImage } = android.adaptiveIcon;
    const pictureOf = (plugin, key) => expo.plugins.find(([name]) => name === plugin)[1][key];
    const splash = pictureOf("expo-splash-screen", "image");
    const notification = pictureOf("expo-notifications", "icon");
    for (const file of [expo.icon, foregroundImage, monochromeImage, splash, notification]) {
      expect(existsSync(fileURLToPath(new URL(`../${file}`, import.meta.url))), file).toBe(true);
    }
  });

  it("sends things without https only in development", () => {
    const plain = () =>
      configFor({ config: expo }).plugins.filter(({ name }) => name === "withPlainHttp");
    expect(plain()).toHaveLength(1);
    stubReal();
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

it("no build can get notifications from the servers of Google or Apple", async () => {
  const { compileModsAsync } = require("expo/config-plugins");
  const plugins = require("expo-notifications/app.plugin.js");
  const [withoutPush, ...rest] = configFor({ config: expo }).plugins;
  expect(withoutPush.name).toBe("withoutPush");
  expect(rest.some((plugin) => plugin.name === "withoutPush")).toBe(false);
  const bare = () => ({
    ...{ name: "a", slug: "a", ios: { bundleIdentifier: "a.b" }, android: { package: "a.b" } },
  });
  const root = fileURLToPath(new URL("..", import.meta.url));
  const made = async (config) => {
    const { _internal } = await compileModsAsync(config, { projectRoot: root, introspect: true });
    return _internal.modResults;
  };
  const withNotifications = (config) => (plugins.default ?? plugins)(config, {});
  // What it would be otherwise, so that this can't pass for nothing.
  expect((await made(withNotifications(bare()))).ios.entitlements).toHaveProperty([
    "aps-environment",
  ]);
  const { ios, android } = await made(withNotifications(withoutPush(bare())));
  expect(ios.entitlements).not.toHaveProperty(["aps-environment"]);
  const [application] = android.manifest.manifest.application;
  const removed = [application.service, application.provider, application.receiver]
    .flat()
    .filter(({ $ }) => $["tools:node"] === "remove")
    .map(({ $ }) => $["android:name"].split(".").at(-1));
  expect(removed).toEqual([
    "ExpoFirebaseMessagingService",
    "FirebaseMessagingService",
    "FirebaseInitProvider",
    "FirebaseInstanceIdReceiver",
  ]);
});
