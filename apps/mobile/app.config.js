// Adds everything that shows the app's name to app.json, from @familia/copy, so
// that the name has one source. Build that package first: `pnpm build`.

const { APP_NAME, t } = require("@familia/copy");
const { supportEmail } = require("@familia/domain");
const { withAndroidManifest } = require("expo/config-plugins");

/**
 * The addresses that people whose account can't be used are sent to. Only development has
 * defaults for them, from app.json. `expo start` sets NODE_ENV, and says so in that way.
 * @param {{ webBaseUrl: string, supportEmail: string }} defaults
 */
function addresses(defaults) {
  const { EXPO_PUBLIC_ENV, EXPO_PUBLIC_WEB_BASE_URL, EXPO_PUBLIC_SUPPORT_EMAIL, NODE_ENV } =
    process.env;
  if (!EXPO_PUBLIC_ENV && NODE_ENV !== "development") {
    throw new Error(
      "Refusing to build: EXPO_PUBLIC_ENV must say what this is for: development, preview or production",
    );
  }
  if (isDevelopment()) {
    return {
      webBaseUrl: EXPO_PUBLIC_WEB_BASE_URL ?? defaults.webBaseUrl,
      supportEmail: supportEmail(EXPO_PUBLIC_SUPPORT_EMAIL ?? defaults.supportEmail),
    };
  }
  if (!/^https:\/\/[^/]+/.test(EXPO_PUBLIC_WEB_BASE_URL ?? "")) {
    throw new Error("Refusing to build: EXPO_PUBLIC_WEB_BASE_URL must be an https address");
  }
  return {
    webBaseUrl: EXPO_PUBLIC_WEB_BASE_URL,
    supportEmail: supportEmail(EXPO_PUBLIC_SUPPORT_EMAIL),
  };
}

/**
 * Lets a development build for Android reach the API and the website on the developer's own
 * computer, which have no https. Android refuses that otherwise, and does so in every other
 * build: there, what people send is always encrypted.
 * @param {import("expo/config").ExpoConfig} config
 */
const withPlainHttp = (config) =>
  withAndroidManifest(config, (context) => {
    const [application] = context.modResults.manifest.application;
    application.$["android:usesCleartextTraffic"] = "true";
    return context;
  });

const isDevelopment = () =>
  !process.env.EXPO_PUBLIC_ENV || process.env.EXPO_PUBLIC_ENV === "development";

/** @param {{ config: import("expo/config").ExpoConfig }} context app.json */
module.exports = ({ config }) => ({
  ...config,
  name: APP_NAME,
  extra: {
    ...config.extra,
    // Set for each build profile in eas.json.
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? config.extra.apiBaseUrl,
    ...addresses(config.extra),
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
    ...(isDevelopment() ? [withPlainHttp] : []),
  ],
});
