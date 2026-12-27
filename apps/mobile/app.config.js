// Adds everything that shows the app's name to app.json, from @familia/copy, so
// that the name has one source. Build that package first: `pnpm build`.

const { APP_NAME, t } = require("@familia/copy");
const { supportEmail } = require("@familia/domain");

/**
 * People whose account can't be used have only this address, so a build for them needs it.
 * @param {string} forDevelopment
 */
function supportAddress(forDevelopment) {
  const { EXPO_PUBLIC_ENV, EXPO_PUBLIC_SUPPORT_EMAIL } = process.env;
  const released = EXPO_PUBLIC_ENV !== undefined && EXPO_PUBLIC_ENV !== "development";
  return supportEmail(EXPO_PUBLIC_SUPPORT_EMAIL ?? (released ? undefined : forDevelopment));
}

/** @param {{ config: import("expo/config").ExpoConfig }} context app.json */
module.exports = ({ config }) => ({
  ...config,
  name: APP_NAME,
  extra: {
    ...config.extra,
    // Set for each build profile in eas.json.
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? config.extra.apiBaseUrl,
    webBaseUrl: process.env.EXPO_PUBLIC_WEB_BASE_URL ?? config.extra.webBaseUrl,
    supportEmail: supportAddress(config.extra.supportEmail),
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
