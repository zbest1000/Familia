// What prebuild makes for the lock, on both phones. It runs in a copy, as `expo prebuild` does. If it can
// be built is another question: see BUILD.md.

import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const plist = createRequire(require.resolve("expo/config-plugins"))("@expo/plist").default;
const { APP_NAME } = require("@familia/copy");

const app = fileURLToPath(new URL("..", import.meta.url));
const NOT_COPIED = ["node_modules", "ios", "android", ".expo", ".build"];
const ACTIVITY = "android/app/src/main/java/com/familia/app/MainActivity.kt";

let top;
let root;
const prebuild = (platform) =>
  execFileSync(
    process.execPath,
    [
      join(app, "node_modules/expo/bin/cli"),
      ...["prebuild", "--platform", platform, "--no-install"],
    ],
    {
      cwd: root,
      stdio: "pipe",
      env: {
        ...process.env,
        ...{ CI: "1", EXPO_NO_TELEMETRY: "1", EXPO_OFFLINE: "1" },
        ...{ EXPO_PUBLIC_ENV: "development", NODE_ENV: "development" },
      },
    },
  );
const read = (file) => readFileSync(join(root, file), "utf8");
const howOften = (text, part) => text.split(part).length - 1;

beforeAll(() => {
  top = mkdtempSync(join(tmpdir(), "lock-build-"));
  root = join(top, "apps/mobile");
  mkdirSync(root, { recursive: true });
  for (const name of readdirSync(app).filter((one) => !NOT_COPIED.includes(one))) {
    cpSync(join(app, name), join(root, name), { recursive: true });
  }
  symlinkSync(join(app, "node_modules"), join(root, "node_modules"));
  prebuild("android");
}, 180_000);
afterAll(() => rmSync(top, { recursive: true, force: true }));

describe("the window on Android", () => {
  it("gives the list of recent apps no picture, and blocks screenshots only before Android 13", () => {
    const activity = read(ACTIVITY);
    expect(howOften(activity, "setRecentsScreenshotEnabled(false)")).toBe(1);
    expect(howOften(activity, "FLAG_SECURE")).toBe(1);
    const lines = activity.split("\n").map((line) => line.trim());
    const from = lines.findIndex((line) => line.includes("VERSION_CODES.TIRAMISU"));
    expect(lines.slice(from, from + 5)).toEqual([
      "if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {",
      "setRecentsScreenshotEnabled(false)",
      "} else {",
      "window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)",
      "}",
    ]);
  });

  it("does so when it is made, beside what the widgets need", () => {
    const activity = read(ACTIVITY);
    const at = (part) => activity.indexOf(part);
    expect(at("override fun onCreate(")).toBeLessThan(at("setRecentsScreenshotEnabled"));
    expect(at("setRecentsScreenshotEnabled")).toBeLessThan(at("super.onCreate("));
    expect(howOften(activity, "@generated begin glance-let-go")).toBe(1);
    expect(howOften(activity, "@generated begin glance-keep")).toBe(1);
    expect(howOften(activity, "@generated begin lock-no-picture")).toBe(1);
  });

  it("is the same after prebuild ran once more", () => {
    const before = read(ACTIVITY);
    prebuild("android");
    expect(read(ACTIVITY)).toBe(before);
  }, 120_000);

  it("has the picture that the cover takes", () => {
    const drawables = readdirSync(join(root, "android/app/src/main/res")).flatMap((folder) =>
      readdirSync(join(root, "android/app/src/main/res", folder)),
    );
    expect(drawables).toContain("splashscreen_logo.png");
  });
});

it("an iPhone has our words for Face ID, and the picture that the cover takes", () => {
  prebuild("ios");
  const info = plist.parse(read(`ios/${APP_NAME}/Info.plist`));
  const { t } = require("@familia/copy");
  expect(info.NSFaceIDUsageDescription).toBe(t("en", "permission.faceId"));
  expect(info.NSFaceIDUsageDescription).toContain(APP_NAME);
  expect(info.UILaunchStoryboardName).toBe("SplashScreen");
}, 120_000);

it("both phones know the module by the same name as JavaScript", () => {
  const files = [
    "modules/lock/ios/LockModule.swift",
    "modules/lock/android/src/main/java/com/familia/lock/LockModule.kt",
  ].map(read);
  const js = read("modules/lock/index.ts");
  expect(js).toContain('<Native>("FamiliaLock")');
  const names = (text) => [...text.matchAll(/\bFunction\("(\w+)"\)/g)].map(([, name]) => name);
  for (const file of files) {
    expect(file).toContain('Name("FamiliaLock")');
    expect(names(file)).toEqual(["now", "setNeeded", "lift"]);
  }
  const config = JSON.parse(read("modules/lock/expo-module.config.json"));
  expect(config).toMatchObject({
    apple: { modules: ["LockModule"] },
    android: { modules: ["com.familia.lock.LockModule"] },
  });
});
