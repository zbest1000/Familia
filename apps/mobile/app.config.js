// Adds everything that shows the app's name to app.json, from @familia/copy, so
// that the name has one source. Build that package first: `pnpm build`.

const { APP_NAME, t } = require("@familia/copy");

/** @param {{ config: import("expo/config").ExpoConfig }} context app.json */
module.exports = ({ config }) => ({
  ...config,
  name: APP_NAME,
  extra: {
    ...config.extra,
    // Set for each build profile in eas.json.
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? config.extra.apiBaseUrl,
  },
  ios: {
    ...config.ios,
    infoPlist: {
      ...config.ios.infoPlist,
      NSCameraUsageDescription: t("en", "permission.camera"),
      NSFaceIDUsageDescription: t("en", "permission.faceId"),
      NSPhotoLibraryUsageDescription: t("en", "permission.photos"),
      NSHealthShareUsageDescription: t("en", "permission.healthRead"),
      NSHealthUpdateUsageDescription: t("en", "permission.healthWrite"),
    },
  },
  plugins: [
    ...config.plugins,
    ["expo-local-authentication", { faceIDPermission: t("en", "permission.faceId") }],
  ],
});
