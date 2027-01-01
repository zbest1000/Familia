// ./rig app-build [--commit <commit>] [--patch <file>] [--address https://…] [--web https://…]
// Two steps. The Android build runs once for each commit. Then the address of the server goes into a
// copy of that APK, in seconds: the app reads it from one file there, assets/app.config, which
// app.config.js filled at build time. So the app has no setting for it that could reach a real build.
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

import { BUILD, SRC, checkout, option, readState, run, say, withPatch } from "./lib.mjs";
import { ADDRESS_ON_PHONE } from "./on-phone.mjs";

const SDK = process.env.ANDROID_HOME ?? "/opt/android-sdk";
const TOOLS = join(SDK, "build-tools", readdirSync(join(SDK, "build-tools")).sort().at(-1));
const MOBILE = join(SRC, "apps/mobile");
const ANDROID = join(MOBILE, "android");
/** What the Android project is generated from. If none of it changed, it can stay. */
const NATIVE = [
  "apps/mobile/app.json",
  "apps/mobile/app.config.js",
  "apps/mobile/package.json",
  "apps/mobile/native",
  "apps/mobile/plugins",
  "apps/mobile/src/assets",
  "packages/copy/src/app-name.ts",
  "pnpm-lock.yaml",
];

/**
 * The APK of a commit, built if it is not there yet, with addresses that lead nowhere useful. With
 * --patch, that of the commit with a change to the app that is not committed.
 */
export function baseApk(commit, patch = option("patch")) {
  const sha = checkout(commit);
  if (!patch) return { sha, apk: build(sha, join(BUILD, `base-${sha.slice(0, 12)}.apk`)) };
  const file = resolve(patch);
  const git = (...args) =>
    run("git", ["-C", SRC, ...args], { stdio: ["ignore", "pipe", "inherit"] });
  const changed = git("apply", "--numstat", file)
    .trim()
    .split("\n")
    .map((line) => line.split("\t")[2]);
  // The website is not in the app, so a patch may change it too.
  const other = changed.find(
    (name) => !/^apps\/web\/|^apps\/mobile\/(src|tests)\/|^apps\/mobile\/App\.tsx$/.test(name),
  );
  if (other)
    throw new Error(`A patch can only change the app's own code, not ${other}. Commit the rest`);
  const id = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
  return withPatch(file, () => ({
    sha,
    apk: build(sha, join(BUILD, `base-${sha.slice(0, 12)}-${id}.apk`)),
  }));
}

function build(sha, apk) {
  if (existsSync(apk)) return apk;
  const env = {
    ...process.env,
    ANDROID_HOME: SDK,
    ANDROID_SDK_ROOT: SDK,
    CI: "1",
    EXPO_NO_TELEMETRY: "1",
    EXPO_PUBLIC_ENV: "development",
    NODE_ENV: "production",
  };
  for (const name of [
    "EXPO_PUBLIC_API_BASE_URL",
    "EXPO_PUBLIC_WEB_BASE_URL",
    "EXPO_PUBLIC_SUPPORT_EMAIL",
  ])
    delete env[name];
  const native = run("git", ["-C", SRC, "ls-tree", "-r", sha, "--", ...NATIVE], {
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
  const marker = join(BUILD, "android-project-from");
  if (
    !existsSync(join(ANDROID, "gradlew")) ||
    !existsSync(marker) ||
    readFileSync(marker, "utf8") !== native
  ) {
    run("npx", ["expo", "prebuild", "--platform", "android", "--no-install", "--clean"], {
      cwd: MOBILE,
      env,
    });
    writeFileSync(marker, native);
  }
  // Gradle does not notice a change in our packages, so the app's own code is always bundled again.
  for (const old of ["assets", "sourcemaps", "res/react"])
    rmSync(join(ANDROID, "app/build/generated", old), { recursive: true, force: true });
  say(
    "building the Android app: about 7 minutes the first time, longer with empty caches, and a few after that",
  );
  run(
    "./gradlew",
    [
      "assembleRelease",
      "-PreactNativeArchitectures=arm64-v8a",
      "--no-daemon",
      "--max-workers=2",
      "--quiet",
    ],
    { cwd: ANDROID, env },
  );
  cpSync(join(ANDROID, "app/build/outputs/apk/release/app-release.apk"), `${apk}.new`);
  // Whole or not at all, also after Ctrl+C.
  renameSync(`${apk}.new`, apk);
  return apk;
}

/** A copy of the APK that talks to this server, signed again with Android's public test key. */
export function addressed(base, out, api, web) {
  for (const address of [api, web]) {
    if (!/^https:\/\/[a-z0-9.-]+$/.test(address) && address !== ADDRESS_ON_PHONE)
      throw new Error(`Not an https address without a path: ${address}`);
  }
  const folder = mkdtempSync(join(BUILD, "address-"));
  try {
    const quiet = { cwd: folder, stdio: ["ignore", "pipe", "inherit"] };
    const config = JSON.parse(run("unzip", ["-p", base, "assets/app.config"], quiet));
    if (!config.extra?.apiBaseUrl)
      throw new Error("assets/app.config has no address: the app now keeps it elsewhere");
    config.extra = { ...config.extra, apiBaseUrl: api, webBaseUrl: web };
    mkdirSync(join(folder, "assets"));
    writeFileSync(join(folder, "assets/app.config"), JSON.stringify(config));
    const copy = join(folder, "app.apk");
    const signed = join(folder, "signed.apk");
    cpSync(base, copy);
    run("zip", ["-q", copy, "assets/app.config"], quiet);
    run(join(TOOLS, "zipalign"), ["-P", "16", "-f", "4", copy, signed], quiet);
    run(
      join(TOOLS, "apksigner"),
      [
        "sign",
        "--ks",
        join(ANDROID, "app/debug.keystore"),
        "--ks-pass",
        "pass:android",
        "--key-pass",
        "pass:android",
        "--v4-signing-enabled",
        "false",
        signed,
      ],
      quiet,
    );
    run(join(TOOLS, "apksigner"), ["verify", signed], quiet);
    renameSync(signed, out);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const state = readState();
  const { sha, apk } = baseApk(option("commit", state?.commit ?? "HEAD"));
  // Without a server of its own, the one that phone-run starts on the phone.
  const api = option("address", state?.address ?? ADDRESS_ON_PHONE);
  // The website does not run on the rig, so links to it lead to the API's address, which has no pages.
  say(
    "app of",
    sha.slice(0, 12),
    "for",
    api,
    "is",
    addressed(apk, join(BUILD, "familia.apk"), api, option("web", api)),
  );
}
