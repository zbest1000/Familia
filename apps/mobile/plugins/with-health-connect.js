// What Health Connect needs in the Android project, besides the permissions in app.json: the
// plugin of react-native-health-connect, a phone with Android 8 or newer, and a screen that says
// how the app uses health data. Health Connect links to that from its own question.

const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withGradleProperties,
} = require("expo/config-plugins");
const withLibrary = require("react-native-health-connect/app.plugin.js");

/** @typedef {import("expo/config").ExpoConfig} ExpoConfig */

/** What Health Connect opens before Android 14. From Android 14 on, it opens the alias. */
const WHY = "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE";
const ALIAS = "ViewPermissionUsageActivity";
const PRIVACY = "HealthPrivacyActivity";

/** Health Connect works from Android 8 on, which is 26. Expo's own oldest one is 24. */
const OLDEST = { type: "property", key: "android.minSdkVersion", value: "26" };

/** @param {ExpoConfig} config */
const withOldestAndroid = (config) =>
  withGradleProperties(config, (context) => {
    context.modResults = context.modResults.filter((one) => one.key !== OLDEST.key);
    context.modResults.push(OLDEST);
    return context;
  });

/** The page of our website. No phone screen can do it: the person may not be signed in. */
const activity = (packageName, page) => `package ${packageName}

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle

// Made by plugins/with-health-connect.js. It shows nothing itself.
class ${PRIVACY} : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(${page})))
    } catch (_: ActivityNotFoundException) {
      // A phone without a browser.
    }
    finish()
  }
}
`;

/** @param {ExpoConfig} config */
const withPrivacyActivity = (config) =>
  withDangerousMod(config, [
    "android",
    (context) => {
      const packageName = context.android.package;
      const { href } = new URL("/legal/health_data", context.extra.webBaseUrl);
      const page = JSON.stringify(href).replaceAll("$", "\\$");
      const folder = join(
        context.modRequest.platformProjectRoot,
        "app/src/main/java",
        ...packageName.split("."),
      );
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${PRIVACY}.kt`), activity(packageName, page));
      return context;
    },
  ]);

/** @param {ExpoConfig} config */
const withPrivacyLinks = (config) =>
  withAndroidManifest(config, (context) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(context.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(context.modResults);
    const isWhy = (filter) => filter.action?.some((one) => one.$["android:name"] === WHY);
    // The library lets both open the app itself, which says nothing about privacy.
    main["intent-filter"] = main["intent-filter"].filter((one) => !isWhy(one));
    app.activity = app.activity.filter((one) => one.$["android:name"] !== `.${PRIVACY}`);
    app.activity.push({
      $: {
        "android:name": `.${PRIVACY}`,
        "android:exported": "true",
        "android:excludeFromRecents": "true",
        "android:theme": "@android:style/Theme.NoDisplay",
      },
      "intent-filter": [{ action: [{ $: { "android:name": WHY } }] }],
    });
    const alias = app["activity-alias"].find((one) => one.$["android:name"] === ALIAS);
    if (!alias) throw new Error(`react-native-health-connect no longer adds ${ALIAS}`);
    alias.$["android:targetActivity"] = `.${PRIVACY}`;
    return context;
  });

/** What is added first runs last, so `withPrivacyLinks` finds what the library has added. */
module.exports = (config) =>
  withLibrary(withPrivacyLinks(withPrivacyActivity(withOldestAndroid(config))));
