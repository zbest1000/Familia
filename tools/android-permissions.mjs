// Looks at what a finished Android app may do on a phone:
//
//   node tools/android-permissions.mjs apps/mobile/android/app/build/outputs/apk/release/app-release.apk
//
// Libraries add permissions of their own, and only the finished app has all of them. This fails if
// one is there that nobody has given a reason for, or if one that the app needs is gone. It also
// fails if Google's ML Kit is in the app, which expo-camera brings unless it is told not to: ML Kit
// reports to Google how it is used.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = JSON.parse(readFileSync(new URL("../apps/mobile/app.json", import.meta.url), "utf8"));
const { permissions, package: name } = APP.expo.android;

/** What isn't in app.json, and why it stays. */
export const BROUGHT = {
  "android.permission.INTERNET": "The app talks to our API",
  "android.permission.VIBRATE": "A reminder can shake the phone (expo-notifications)",
  "android.permission.USE_BIOMETRIC":
    "To open the app. The finger or the face stays with the phone, and the app never gets it",
  "android.permission.USE_FINGERPRINT": "The same on older phones",
  "android.permission.ACCESS_NETWORK_STATE":
    "Whether there is a connection (React Native, and androidx.work)",
  "android.permission.WAKE_LOCK": "The phone stays awake while a widget is drawn (androidx.work)",
  [`${name}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`]: "Keeps other apps out (androidx.core)",
};

/** @param {string[]} found */
export function faults(found) {
  const wanted = [...permissions, ...Object.keys(BROUGHT)];
  return [
    ...found.filter((one) => !wanted.includes(one)).map((one) => `Nobody has a reason for ${one}`),
    ...wanted.filter((one) => !found.includes(one)).map((one) => `${one} is not there any more`),
  ];
}

/**
 * What there is of ML Kit. Not its names in the code: expo-camera mentions them in any case.
 * @param {string[]} files in the app
 * @param {string} manifest
 */
export function codeReaderIn(files, manifest) {
  return [
    ...files.filter((file) => /barhopper|mlkit/i.test(file)),
    ...(manifest.match(/com\.google\.mlkit[\w.]*/g) ?? []),
  ].map((one) => `Google's ML Kit is in the app: ${one}`);
}

/** @param {string} apk */
function lookInto(apk) {
  const tools = join(process.env.ANDROID_HOME ?? "", "build-tools");
  const newest = readdirSync(tools)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);
  /** @param {string} tool @param {string[]} what */
  const ask = (tool, ...what) =>
    execFileSync(join(tools, newest ?? "", tool), what, { encoding: "utf8", maxBuffer: 2 ** 26 });
  const said = ask("aapt2", "dump", "permissions", apk);
  return {
    permissions: [...said.matchAll(/^uses-permission(?:-sdk-23)?: name='([^']+)'/gm)].map(
      ([, one]) => one,
    ),
    files: ask("aapt", "list", apk).split("\n"),
    manifest: ask("aapt2", "dump", "xmltree", "--file", "AndroidManifest.xml", apk),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const apk = process.argv[2];
  if (!apk) throw new Error("Which app? Give the path of the .apk file");
  const { permissions: found, files, manifest } = lookInto(apk);
  const wrong = [...faults([...new Set(found)]), ...codeReaderIn(files, manifest)];
  if (wrong.length > 0) {
    console.error(wrong.join("\n"));
    process.exitCode = 1;
  } else console.log("Every permission of the app has a reason, and ML Kit is not in it.");
}
