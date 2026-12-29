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
    expect(android.blockedPermissions).toEqual([
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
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
