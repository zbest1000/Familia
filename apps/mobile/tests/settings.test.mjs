// The addresses that a build of the app gets, and what it may do on an Android phone.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BROUGHT, codeReaderIn, faults } from "../../../tools/android-permissions.mjs";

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

it("an iPhone build has one Xcode by name, and one build number for the app, widgets and watch", () => {
  const { build, cli, submit } = require("../eas.json");
  // With "remote", EAS writes its number only into each Info.plist, and the targets keep another.
  expect(cli.appVersionSource).toBe("local");
  const whole = (one) => (one.extends ? { ...whole(build[one.extends]), ...one } : one);
  const images = new Set(Object.values(build).map((one) => whole(one).ios.image));
  expect([...images]).toEqual([expect.stringMatching(/^macos-.+-xcode-26\.\d+$/)]);
  // An internal build can't go to TestFlight.
  expect(build.testflight).toMatchObject({ extends: "preview", distribution: "store" });
  expect(submit.testflight.ios).toEqual(submit.production.ios);
});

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
      // Comes with androidx.work, which starts the drawing of a widget. Nothing here runs for long
      // enough to need it, and Google wants a reason for it.
      "android.permission.FOREGROUND_SERVICE",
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

  it("reads codes without Google's ML Kit, and without the microphone", async () => {
    const { compileModsAsync } = require("expo/config-plugins");
    const { plugins } = configFor({ config: expo });
    const [, options] = plugins.find((plugin) => plugin[0] === "expo-camera");
    expect(options).toMatchObject({
      ...{ barcodeScannerEnabled: false, recordAudioAndroid: false, microphonePermission: false },
    });
    // The ready-made library has ML Kit whatever the setting says, so ours is compiled here.
    const root = dirname(require.resolve("expo-camera/package.json"));
    const gradle = readFileSync(join(root, "android/build.gradle"), "utf8");
    expect(gradle).toContain("expo.camera.barcode-scanner-enabled");
    const own = require("../package.json").expo.autolinking.android;
    expect(own.buildFromSource).toEqual(["expo-camera"]);
    expect(own.exclude).not.toContain("expo-camera");

    const withCamera = require("expo-camera/app.plugin.js").default;
    const withoutMlKit = plugins.find(({ name }) => name === "withoutMlKit");
    const bare = { name: "a", slug: "a", ios: {}, android: { package: "a.b" } };
    const config = withoutMlKit(withCamera(bare, options));
    const { _internal, android: made } = await compileModsAsync(config, {
      projectRoot: fileURLToPath(new URL("..", import.meta.url)),
      ...{ introspect: true, platforms: ["android"] },
    });
    expect(made.permissions).toEqual(["android.permission.CAMERA"]);
    const { manifest, gradleProperties } = _internal.modResults.android;
    expect(gradleProperties).toContainEqual({
      ...{ type: "property", key: "expo.camera.barcode-scanner-enabled", value: "false" },
    });
    expect(manifest.manifest.application[0]["meta-data"]).toContainEqual({
      $: { "android:name": "com.google.mlkit.vision.DEPENDENCIES", "tools:node": "remove" },
    });
  });

  it("CI finds ML Kit in a finished app, if it ever comes back", () => {
    expect(codeReaderIn(["classes.dex", "lib/arm64-v8a/libreactnative.so"], "")).toEqual([]);
    expect(codeReaderIn(["lib/arm64-v8a/libbarhopper_v3.so"], "")).toHaveLength(1);
    expect(codeReaderIn(["assets/mlkit_barcode_models/oned.tflite"], "")).toHaveLength(1);
    expect(
      codeReaderIn([], 'name="com.google.mlkit.common.internal.MlKitInitProvider"'),
    ).toHaveLength(1);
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

  it("says why, of each permission that libraries bring and that stays", () => {
    // CI looks at the finished app with it: tools/android-permissions.mjs.
    const brought = Object.keys(BROUGHT);
    expect(brought.filter((one) => android.blockedPermissions.includes(one))).toEqual([]);
    expect(faults([...android.permissions, ...brought])).toEqual([]);
    expect(
      faults([...android.permissions, ...brought, "android.permission.READ_CONTACTS"]),
    ).toEqual(["Nobody has a reason for android.permission.READ_CONTACTS"]);
    expect(faults(brought)).toHaveLength(android.permissions.length);
  });

  it("is not copied into the person's Google backup", () => {
    expect(android.allowBackup).toBe(false);
  });

  it("gives nothing to a new phone, such as the reminders of someone who never signed in there", async () => {
    // Since Android 12, `allowBackup` no longer stops a transfer from one phone to another.
    const { compileModsAsync, withAndroidManifest } = require("expo/config-plugins");
    const { default: secureStore } = require("expo-secure-store/app.plugin.js");
    const [, options] = expo.plugins.find(([name]) => name === "expo-secure-store");
    expect(options).toEqual({ configureAndroidBackup: false });
    expect(expo.plugins).toContain("./plugins/with-no-transfer");
    const withNoTransfer = require("../plugins/with-no-transfer");
    const bare = () => ({ name: "a", slug: "a", android: { package: "a.b" } });
    const config = withNoTransfer(bare());
    const write = config.mods.android.dangerous;
    // As a project that was made before, with the rules of the library.
    const old = withAndroidManifest(secureStore(config, options), (mod) => {
      Object.assign(mod.modResults.manifest.application[0].$, {
        "android:fullBackupContent": "@xml/secure_store_backup_rules",
        "android:dataExtractionRules": "@xml/secure_store_data_extraction_rules",
      });
      return mod;
    });
    const root = fileURLToPath(new URL("..", import.meta.url));
    const { _internal } = await compileModsAsync(old, {
      ...{ projectRoot: root, introspect: true, platforms: ["android"] },
    });
    expect(_internal.modResults.android.manifest.manifest.application[0].$).toMatchObject({
      "android:fullBackupContent": "@xml/no_backup",
      "android:dataExtractionRules": "@xml/no_transfer",
    });

    const made = mkdtempSync(join(tmpdir(), "familia-"));
    await write({ ...bare(), modRequest: { platformProjectRoot: made } });
    const read = (file) => readFileSync(join(made, `app/src/main/res/xml/${file}.xml`), "utf8");
    // All that Android knows, so that nothing of a later library is left out either.
    const here = ["root", "file", "database", "sharedpref"];
    const all = [...here, "external", ...here.map((domain) => `device_${domain}`)];
    const excluded = (xml) =>
      [...xml.matchAll(/<exclude domain="(\w+)" path="\." \/>/g)].map(([, domain]) => domain);
    const [backup, transfer] = [read("no_backup"), read("no_transfer")];
    expect(excluded(backup)).toEqual(all);
    for (const part of ["cloud-backup", "device-transfer"]) {
      const inside = transfer.split(`<${part}>`)[1]?.split(`</${part}>`)[0] ?? "";
      expect(excluded(inside), part).toEqual(all);
    }
    expect(backup + transfer).not.toContain("<include");
    rmSync(made, { recursive: true });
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

describe("the widgets of Android", () => {
  const names = ["NextDose", "CheckIn", "EmergencyCard"];
  const root = fileURLToPath(new URL("..", import.meta.url));
  const read = (file) => readFileSync(join(root, file), "utf8");
  const bare = () => ({ name: "a", slug: "a", android: { package: "com.familia.app" } });
  const withGlance = require("../plugins/with-glance");
  let made;
  beforeEach(() => {
    made = realpathSync(mkdtempSync(join(tmpdir(), "familia-")));
    cpSync(join(root, "src/assets/widgets"), join(made, "src/assets/widgets"), { recursive: true });
  });
  afterEach(() => rmSync(made, { recursive: true }));
  /**
   * Makes the files of the project, as `expo prebuild` does. The library writes them into the folder
   * that the command runs in, so this is a command of its own.
   */
  function files(projectRoot) {
    const run = `
      const config = require(process.argv[1])(${JSON.stringify(bare())});
      const modRequest = { projectRoot: process.argv[2], platformProjectRoot: "" };
      config.mods.android.dangerous({ ...config, modRequest });
    `;
    const args = ["-e", run, join(root, "plugins/with-glance.js"), projectRoot];
    execFileSync(process.execPath, args, { cwd: made, stdio: "pipe" });
  }

  it("are in the plugins of the app", () => {
    expect(expo.plugins).toContain("./plugins/with-glance");
  });

  it("are three receivers that no other app can reach", async () => {
    const { compileModsAsync } = require("expo/config-plugins");
    const options = { projectRoot: root, introspect: true, platforms: ["android"] };
    const { _internal } = await compileModsAsync(withGlance(bare()), options);
    const [{ receiver }] = _internal.modResults.android.manifest.manifest.application;
    const ours = receiver.filter(({ $ }) => $["android:name"].startsWith(".widget."));
    expect(ours.map(({ $ }) => $)).toEqual(
      [
        ["NextDose", "Next dose"],
        ["CheckIn", "Check-in"],
        ["EmergencyCard", "Emergency card"],
      ].map(([name, label]) => ({
        "android:name": `.widget.${name}`,
        "android:exported": "false",
        "android:label": label,
      })),
    );
  });

  it("are never on the lock screen, can be resized, and have a picture", () => {
    files(made);
    const res = join(made, "android/app/src/main/res");
    const about = names.map((name) => {
      const id = name.toLowerCase();
      const xml = readFileSync(join(res, `xml/widgetprovider_${id}.xml`), "utf8");
      const said = (key) => xml.split(`android:${key}="`)[1]?.split('"')[0];
      expect(said("widgetCategory"), name).toBe("home_screen|not_keyguard");
      expect(said("resizeMode"), name).toBe("horizontal|vertical");
      expect(existsSync(join(res, `drawable/${id}_preview.png`)), name).toBe(true);
      const keys = ["minWidth", "minHeight", "targetCellWidth", "targetCellHeight"];
      return [name, ...keys.map(said), said("updatePeriodMillis")];
    });
    expect(about).toEqual([
      ["NextDose", "110dp", "110dp", "2", "2", "1800000"],
      ["CheckIn", "110dp", "40dp", "2", "1", "1800000"],
      // It has no time, so Android need not draw it by itself.
      ["EmergencyCard", "110dp", "40dp", "2", "1", "0"],
    ]);
  });

  it("have pictures that no other app can find", () => {
    // The home screen is another app, so the library lets every app ask for a picture by its name.
    // Only a name that can't be guessed keeps the others out. Look again after an update of it.
    const library = require("react-native-android-widget/package.json");
    expect(library.version).toBe("0.26.1");
    const java = "node_modules/react-native-android-widget/android/src/main/java";
    const provider = read(`${java}/com/reactnativeandroidwidget/RNWidgetImageProvider.java`);
    expect(provider).toContain("new SecureRandom()");
    expect(provider).toContain("byte[] randomBytes = new byte[32]");
  });

  it("open the app at the first press, and nothing but the app", () => {
    // From patches/ in the root of the repository. Look again after an update of the library: without
    // it, a widget that isn't as large as the library thinks takes the first press and does nothing.
    const java = "node_modules/react-native-android-widget/android/src/main/java";
    const provider = read(`${java}/com/reactnativeandroidwidget/RNWidgetProvider.java`);
    const between = (from, to) => provider.split(from)[1]?.split(to)[0] ?? "";
    const pressed = between("public void onReceive(", "public void onDeleted(");
    expect(pressed).toContain('boolean opens = "OPEN_URI".equals(');
    // Each place that lets go of a press asks for it.
    expect(pressed.split("if (!opens) return;")).toHaveLength(2);
    expect(pressed).toContain("} else if (!opens && RNWidgetSizing.hasOutdatedSize(");
    const opening = between("private void openUri(", "private void handleWidgetClick(");
    for (const address of ["familia://doses", "familia://check-in", "familia://card"]) {
      expect(provider).toContain(`"${address}"`);
    }
    expect(opening).toContain("if (!OWN_ADDRESSES.contains(uri)) return;");
    expect(opening).toContain("intent.setPackage(context.getPackageName());");
    expect(opening).not.toContain("resolveActivity");
  });

  it("get their names also in a project that was made before", async () => {
    // The library adds a receiver only if there is none, so an older one would keep its label.
    const old = ["NextDose", "CheckIn", "EmergencyCard"].map((name) => ({
      $: { "android:name": `.widget.${name}`, "android:label": "An older name" },
    }));
    const { withAndroidManifest, compileModsAsync } = require("expo/config-plugins");
    const options = { projectRoot: root, introspect: true, platforms: ["android"] };
    // What is registered last runs first: as if the file had them already.
    const config = withAndroidManifest(withGlance(bare()), (mod) => {
      mod.modResults.manifest.application[0].receiver = old;
      return mod;
    });
    const { _internal } = await compileModsAsync(config, options);
    const [{ receiver }] = _internal.modResults.android.manifest.manifest.application;
    expect(receiver.map(({ $ }) => $["android:label"])).toEqual([
      "Next dose",
      "Check-in",
      "Emergency card",
    ]);
  });

  describe("the window of the app", () => {
    const { withBaseMod, withMainActivity } = require("expo/config-plugins");
    // As the template of Expo has it, cut short: `super` never gets what Android has saved.
    const template = `package com.familia.app

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "main"
}
`;
    /** What the plugin makes of a MainActivity. */
    async function madeFrom(contents, language = "kt") {
      let made;
      // What is registered last runs first: this only looks at what the plugin has made.
      const looks = withMainActivity(bare(), (mod) => {
        made = mod.modResults.contents;
        return mod;
      });
      const config = withBaseMod(withGlance(looks), {
        platform: "android",
        mod: "mainActivity",
        isProvider: true,
        action: ({ modRequest, ...rest }) =>
          modRequest.nextMod({ ...rest, modRequest, modResults: { contents, language } }),
      });
      await config.mods.android.mainActivity({ ...config, modRequest: { projectRoot: root } });
      return made;
    }

    it("lets go of an old address before anything can read it, and keeps a new one", async () => {
      const contents = await madeFrom(template);
      const [, creating] = contents.split("override fun onCreate(");
      const [before] = creating.split("super.onCreate(");
      expect(before).toContain("savedInstanceState != null");
      expect(before).toContain("FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY");
      expect(before).toContain("intent = android.content.Intent(intent).setData(null)");
      const [, hearing] = contents.split("override fun onNewIntent(");
      // First kept, then told to JavaScript, which asks for it.
      expect(hearing.indexOf("setIntent(intent)")).toBeGreaterThan(0);
      expect(hearing.indexOf("super.onNewIntent(intent)")).toBeGreaterThan(
        hearing.indexOf("setIntent(intent)"),
      );
    });

    it("stays the same if the project is made again", async () => {
      const once = await madeFrom(template);
      expect(await madeFrom(once)).toBe(once);
    });

    it("stops if the template has changed", async () => {
      await expect(madeFrom("class MainActivity {}")).rejects.toThrow();
      await expect(madeFrom(template, "java")).rejects.toThrow("Kotlin");
    });

    it("gives its address away once, after it is made", () => {
      const module = "modules/glance/android/src/main/java/com/familia/glance";
      const [, take] = read(`${module}/GlanceModule.kt`).split('("takeAddress")');
      expect(take).toContain("activity.intent = Intent(pressed).setData(null)");
      expect(take).toContain(".runOnQueue(Queues.MAIN)");
    });
  });

  it("are not left out in silence, if someone makes the project from another folder", () => {
    expect(() => files(root)).toThrow("Run this in");
  });

  it("have the same names wherever they are drawn or asked for", () => {
    const draws = read("src/widgets/draw.android.tsx");
    const asks = read("modules/glance/android/src/main/java/com/familia/glance/Drawing.kt");
    for (const name of names) {
      expect(draws).toContain(`"${name}"`);
      expect(asks).toContain(`"${name}"`);
    }
  });

  it("need no exact alarm, and Android starts the module that sets theirs", () => {
    const module = "modules/glance/android/src/main/java/com/familia/glance";
    expect(read(`${module}/Drawing.kt`)).not.toMatch(/setExact|setAlarmClock|setAndAllowWhileIdle/);
    const { android } = JSON.parse(read("modules/glance/expo-module.config.json"));
    expect(android.modules).toEqual(["com.familia.glance.GlanceModule"]);
    expect(read(`${module}/GlanceModule.kt`)).toContain('Name("FamiliaGlance")');
    expect(read("native/ZoneChangedReceiver.kt")).toContain("Drawing.askThoseWithTime(context)");
  });
});
