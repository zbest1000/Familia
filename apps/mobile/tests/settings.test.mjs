// The addresses that a build of the app gets, and what it may do on an Android phone.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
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

it("says once that it has no encryption of its own, or prebuild warns", () => {
  const { ios } = configFor({ config: expo });
  expect(ios.config.usesNonExemptEncryption).toBe(false);
  expect(ios.infoPlist).not.toHaveProperty("ITSAppUsesNonExemptEncryption");
});

it("reads Apple Health only while the app is open", () => {
  const plugin = expo.plugins.find(([name]) => name === "@kingstinct/react-native-healthkit");
  expect(plugin[1]).toEqual({ background: false });
});

describe("the letters", () => {
  const plugin = expo.plugins.find(([name]) => name === "expo-font");
  const { fonts } = plugin[1];
  /** The PostScript name inside a font file, which is name 6 of its table "name". */
  function nameIn(file) {
    const all = readFileSync(file);
    const tables = Array.from({ length: all.readUInt16BE(4) }, (_, i) => 12 + i * 16);
    const at = tables.find((one) => all.toString("latin1", one, one + 4) === "name");
    const table = all.readUInt32BE(at + 8);
    const texts = table + all.readUInt16BE(table + 4);
    const names = Array.from({ length: all.readUInt16BE(table + 2) }, (_, i) => table + 6 + i * 12);
    // As Windows and Unicode have it: two bytes for each letter.
    const one = names.find((i) => all.readUInt16BE(i) === 3 && all.readUInt16BE(i + 6) === 6);
    const start = texts + all.readUInt16BE(one + 10);
    const text = Buffer.from(all.subarray(start, start + all.readUInt16BE(one + 8)));
    return text.swap16().toString("utf16le");
  }

  it("are built in, each under its PostScript name, with their licence", () => {
    // Android finds a font by the name of its file, and an iPhone by the name inside it.
    const root = new URL("../", import.meta.url);
    const names = fonts.map((font) => {
      const file = fileURLToPath(new URL(font, root));
      expect(nameIn(file)).toBe(basename(file, ".ttf"));
      return basename(file, ".ttf");
    });
    expect(names).toEqual(["MonaSans-Regular", "MonaSans-Medium", "MonaSans-SemiBold"]);
    const letters = new URL("../../packages/ui-mobile/src/letters.ts", root);
    const known = [...readFileSync(letters, "utf8").matchAll(/"(MonaSans-\w+)"/g)];
    expect(known.map(([, name]) => name)).toEqual(names);
    const licence = readFileSync(new URL("src/assets/fonts/OFL.txt", root), "utf8");
    expect(licence).toContain("SIL OPEN FONT LICENSE Version 1.1");
  });

  it("and the accent of Android are ink", async () => {
    const { compileModsAsync } = require("expo/config-plugins");
    const { ink } = await import("@familia/tokens");
    const config = require("../plugins/with-ink")({
      ...{ name: "a", slug: "a", android: { package: "a.b" } },
    });
    const { _internal } = await compileModsAsync(config, {
      projectRoot: fileURLToPath(new URL("..", import.meta.url)),
      introspect: true,
    });
    const { colors, styles } = _internal.modResults.android;
    const accent = colors.resources.color.find(({ $ }) => $.name === "colorAccent");
    expect(accent._).toBe(ink[900]);
    const items = styles.resources.style.flatMap(({ item }) => item ?? []);
    expect(items.find(({ $ }) => $.name === "colorAccent")._).toBe("@color/colorAccent");
  });
});

describe("on Android", () => {
  const { android } = expo;

  it("asks for nothing that the app doesn't use, and only reads health data", () => {
    // Unlocking adds its own (expo-local-authentication).
    expect(android.permissions).toEqual([
      // One for each kind of src/lib/health-source.ts. Google Play wants a reason for each of them.
      ...["HEART_RATE", "STEPS", "SLEEP", "OXYGEN_SATURATION", "WEIGHT", "BLOOD_PRESSURE"].map(
        (kind) => `android.permission.health.READ_${kind}`,
      ),
      // For a photo of a document. The person is asked when they press the button.
      "android.permission.CAMERA",
      // Reminders are shown by the phone, also after it was turned off and on. They may come a few
      // minutes late, so the app doesn't ask for exact alarms, which Google allows few apps.
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.RECEIVE_BOOT_COMPLETED",
    ]);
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
    const [, options] = plugins.find((plugin) => plugin[0] === "expo-image-picker");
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
  });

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
  // Beside others, if this computer has made an Android project already.
  const ours = receivers.filter(({ $ }) => $["android:name"].startsWith("com.familia."));
  expect(ours).toEqual([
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
