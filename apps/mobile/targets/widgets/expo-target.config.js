// The widgets of the iPhone, for the home screen and the lock screen.
// See "Widgets, watch and Siri" in README.md.

const { APP_NAME } = require("@familia/copy");

const GROUPS = "com.apple.security.application-groups";

/** @param {import("expo/config").ExpoConfig} config with the App Group from plugins/with-glance.js */
module.exports = (config) => ({
  type: "widget",
  name: "FamiliaWidgets",
  displayName: APP_NAME,
  // Comes after the one of the app.
  bundleIdentifier: ".widgets",
  deploymentTarget: "17.0",
  images: { sign: "../../src/assets/monochrome-icon.png" },
  entitlements: {
    [GROUPS]: config.ios.entitlements[GROUPS],
    "com.apple.developer.default-data-protection":
      "NSFileProtectionCompleteUntilFirstUserAuthentication",
  },
});
