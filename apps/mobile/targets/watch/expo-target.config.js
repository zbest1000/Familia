// The app on the watch. It needs the one on the iPhone.
// See "Widgets, watch and Siri" in README.md.

const { APP_NAME } = require("@familia/copy");

const GROUPS = "com.apple.security.application-groups";

/** @param {import("expo/config").ExpoConfig} config with the App Group from plugins/with-glance.js */
module.exports = (config) => ({
  type: "watch",
  name: "FamiliaWatch",
  displayName: APP_NAME,
  // Comes after the one of the app.
  bundleIdentifier: ".watchkitapp",
  deploymentTarget: "10.0",
  icon: "../../src/assets/icon.png",
  entitlements: {
    [GROUPS]: config.ios.entitlements[GROUPS],
  },
});
