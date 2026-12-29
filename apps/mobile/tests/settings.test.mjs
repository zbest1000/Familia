// The addresses that a build of the app gets, and what it may do on an Android phone.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

it("reads Apple Health only while the app is open", () => {
  const plugin = expo.plugins.find(([name]) => name === "@kingstinct/react-native-healthkit");
  expect(plugin[1]).toEqual({ background: false });
});

describe("on Android", () => {
  const { android } = expo;

  it("asks for nothing that the app doesn't use, besides the health data to come", () => {
    // Health Connect's are declared already. Unlocking adds its own (expo-local-authentication).
    // The camera is for a photo of a document. The person is asked when they press the button.
    expect(android.permissions.filter((one) => !one.includes(".permission.health.READ_"))).toEqual([
      "android.permission.CAMERA",
    ]);
    expect(android.permissions).toHaveLength(5);
  it("asks for nothing that the app doesn't use, and only reads health data", () => {
    // One for each kind of src/lib/health-source.ts. Google Play wants a reason for each of them.
    // Unlocking adds its own (expo-local-authentication).
    expect(android.permissions).toEqual(
      ["HEART_RATE", "STEPS", "SLEEP", "OXYGEN_SATURATION", "WEIGHT", "BLOOD_PRESSURE"].map(
        (kind) => `android.permission.health.READ_${kind}`,
      ),
    );
    // Reminders are shown by the phone, also after it was turned off and on. They may come a few
    // minutes late, so the app doesn't ask for exact alarms, which Google allows few apps.
    expect(android.permissions.filter((one) => !one.includes(".permission.health.READ_"))).toEqual([
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.RECEIVE_BOOT_COMPLETED",
    ]);
    expect(android.permissions).toHaveLength(6);
    expect(android.blockedPermissions).toEqual([
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      // These come with expo-notifications: for messages from Google's servers, and for a number
      // on the icon of the app, which it doesn't show. That is ShortcutBadger 1.1.22.
      "com.google.android.c2dm.permission.RECEIVE",
      "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
      "com.android.launcher.permission.READ_SETTINGS",
      "com.android.launcher.permission.WRITE_SETTINGS",
      "com.android.launcher.permission.INSTALL_SHORTCUT",
      "com.android.launcher.permission.UNINSTALL_SHORTCUT",
      "com.sec.android.provider.badge.permission.READ",
      "com.sec.android.provider.badge.permission.WRITE",
      "com.htc.launcher.permission.READ_SETTINGS",
      "com.htc.launcher.permission.UPDATE_SHORTCUT",
      "com.sonyericsson.home.permission.BROADCAST_BADGE",
      "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
      "com.anddoes.launcher.permission.UPDATE_COUNT",
      "com.majeur.launcher.permission.UPDATE_BADGE",
      "com.huawei.android.launcher.permission.CHANGE_BADGE",
      "com.huawei.android.launcher.permission.READ_SETTINGS",
      "com.huawei.android.launcher.permission.WRITE_SETTINGS",
      "android.permission.READ_APP_BADGE",
      "com.oppo.launcher.permission.READ_SETTINGS",
      "com.oppo.launcher.permission.WRITE_SETTINGS",
      "me.everything.badger.permission.BADGE_COUNT_READ",
      "me.everything.badger.permission.BADGE_COUNT_WRITE",
    ]);
  });

  it("takes photos without the microphone, and runs on a tablet that has no camera", async () => {
    const { plugins } = configFor({ config: expo });
    const [, options] = plugins.find(([name]) => name === "expo-image-picker");
    expect(options.microphonePermission).toBe(false);
    const [withOptionalCamera] = plugins.find(
      (plugin) => typeof plugin[0] === "function" && plugin[0].name === "withOptionalCamera",
    );
    const { mods } = withOptionalCamera({ name: "a", slug: "a" });
    const manifest = { "uses-feature": [{ $: { "android:name": "android.hardware.camera" } }] };
    const run = (context) =>
      mods.android.manifest({ ...context, modRequest: { nextMod: (next) => next } });
    const { modResults } = await run({ modResults: { manifest } });
    expect(modResults.manifest["uses-feature"].map(({ $ }) => Object.values($))).toEqual([
      ["android.hardware.camera", "false"],
      ["android.hardware.camera.autofocus", "false"],
    ]);
  it("has an answer to each permission that expo-notifications wants", () => {
    const root = dirname(require.resolve("expo-notifications/package.json"));
    const read = (file) => readFileSync(join(root, "android", file), "utf8");
    const wanted = [
      ...read("src/main/AndroidManifest.xml").matchAll(/uses-permission android:name="([^"]+)"/g),
    ];
    expect(wanted).not.toEqual([]);
    const known = [...android.permissions, ...android.blockedPermissions];
    expect(wanted.map(([, name]) => name).filter((name) => !known.includes(name))).toEqual([]);
    // Another version can want more. Then look at its manifest, and at the list above.
    expect(read("build.gradle")).toContain("me.leolin:ShortcutBadger:1.1.22@aar");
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

it("the reminders on Android move to another time zone while the app is closed", async () => {
  const { compileModsAsync } = require("expo/config-plugins");
  const withZoneChanges = configFor({ config: expo }).plugins.find(
    ({ name }) => name === "withZoneChanges",
  );
  const root = fileURLToPath(new URL("..", import.meta.url));
  const bare = () => ({ name: "a", slug: "a", android: { package: "a.b" } });
  // Before the next step, which adds more to it.
  const config = withZoneChanges(bare());
  const copy = config.mods.android.dangerous;
  const options = { projectRoot: root, introspect: true, platforms: ["android"] };
  const { _internal } = await compileModsAsync(config, options);
  const [{ receiver: receivers }] = _internal.modResults.android.manifest.manifest.application;
  expect(receivers).toEqual([
    {
      $: {
        "android:name": "com.familia.reminders.ZoneChangedReceiver",
        "android:exported": "false",
      },
      "intent-filter": [
        { action: [{ $: { "android:name": "android.intent.action.TIMEZONE_CHANGED" } }] },
      ],
    },
  ]);

  // And its code is where Android's build finds it.
  const made = mkdtempSync(join(tmpdir(), "familia-"));
  await copy({ ...bare(), modRequest: { platformProjectRoot: made } });
  const file = join(made, "app/src/main/java/com/familia/reminders/ZoneChangedReceiver.kt");
  expect(readFileSync(file, "utf8")).toContain("package com.familia.reminders\n");
  rmSync(made, { recursive: true });
});
