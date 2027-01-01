// What the app shows on a watch face.
// See "Widgets, watch and Siri" in README.md.

const { APP_NAME } = require("@familia/copy");

const GROUPS = "com.apple.security.application-groups";

/** @param {import("expo/config").ExpoConfig} config with the App Group from plugins/with-glance.js */
module.exports = (config) => ({
  type: "watch-widget",
  name: "FamiliaFace",
  displayName: APP_NAME,
  // Comes after the one of the app.
  bundleIdentifier: ".watchkitapp.face",
  deploymentTarget: "10.0",
  images: { sign: "../../src/assets/monochrome-icon.png" },
  entitlements: {
    [GROUPS]: config.ios.entitlements[GROUPS],
    "com.apple.developer.default-data-protection":
      "NSFileProtectionCompleteUntilFirstUserAuthentication",
  },
});
