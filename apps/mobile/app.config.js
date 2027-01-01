// Adds everything that shows the app's name to app.json, from @familia/copy, so
// that the name has one source. Build that package first: `pnpm build`.

const { copyFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");

const { APP_NAME, t } = require("@familia/copy");
const { supportEmail } = require("@familia/domain");
const {
  withAndroidManifest,
  withDangerousMod,
  withEntitlementsPlist,
} = require("expo/config-plugins");

/** The names in eas.json until someone writes the real ones there. Nothing is behind them. */
const PLACEHOLDERS = ["example.com", "example.org", "example.net"];
/** @param {string} host */
const isPlaceholder = (host) =>
  PLACEHOLDERS.some((name) => host === name || host.endsWith(`.${name}`));

/**
 * An address that a build for other people can use, or it stops here: an app that can't reach the
 * API looks fine until someone signs in.
 * @param {"EXPO_PUBLIC_API_BASE_URL" | "EXPO_PUBLIC_WEB_BASE_URL"} name
 */
function realAddress(name) {
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const address = process.env[name] ?? "";
  const url = URL.canParse(address) ? new URL(address) : null;
  if (url?.protocol !== "https:") {
    throw new Error(`Refusing to build: ${name} must be an https address`);
  }
  if (isPlaceholder(url.hostname)) {
    throw new Error(`Refusing to build: ${name} is still the example. Write the real address`);
  }
  return address;
}

function realSupportEmail() {
  const email = supportEmail(process.env.EXPO_PUBLIC_SUPPORT_EMAIL);
  if (isPlaceholder(email.slice(email.lastIndexOf("@") + 1).toLowerCase())) {
    throw new Error("Refusing to build: EXPO_PUBLIC_SUPPORT_EMAIL is still the example");
  }
  return email;
}

/**
 * Where the API and the website are, and where people write for help. Only development has
 * defaults for them, from app.json. `expo start` sets NODE_ENV, and says so in that way.
 * @param {{ apiBaseUrl: string, webBaseUrl: string, supportEmail: string }} defaults
 */
function addresses(defaults) {
  const { env } = process;
  if (!env.EXPO_PUBLIC_ENV && env.NODE_ENV !== "development") {
    throw new Error(
      "Refusing to build: EXPO_PUBLIC_ENV must say what this is for: development, preview or production",
    );
  }
  if (isDevelopment()) {
    return {
      apiBaseUrl: env.EXPO_PUBLIC_API_BASE_URL ?? defaults.apiBaseUrl,
      webBaseUrl: env.EXPO_PUBLIC_WEB_BASE_URL ?? defaults.webBaseUrl,
      supportEmail: supportEmail(env.EXPO_PUBLIC_SUPPORT_EMAIL ?? defaults.supportEmail),
    };
  }
  return {
    apiBaseUrl: realAddress("EXPO_PUBLIC_API_BASE_URL"),
    webBaseUrl: realAddress("EXPO_PUBLIC_WEB_BASE_URL"),
    supportEmail: realSupportEmail(),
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

/** What a phone must have, as Google Play understands it, if an app asks for the camera. */
const CAMERA_FEATURES = ["android.hardware.camera", "android.hardware.camera.autofocus"];

/**
 * Lets tablets and laptops without a camera have the app too: Google Play hides it from them
 * otherwise. The camera is only one of three ways to add a document.
 * @param {import("expo/config").ExpoConfig} config
 */
const withOptionalCamera = (config) =>
  withAndroidManifest(config, (context) => {
    const { manifest } = context.modResults;
    const others = (manifest["uses-feature"] ?? []).filter(
      (feature) => !CAMERA_FEATURES.includes(feature.$["android:name"]),
    );
    const optional = CAMERA_FEATURES.map((name) => ({
      $: { "android:name": name, "android:required": "false" },
    }));
    manifest["uses-feature"] = [...others, ...optional];
    return context;
  });

const nameOf = ({ $ }) => $["android:name"];
/** Adds to a list of the manifest, once: `expo prebuild` can run again on its own result. */
const addTo = (there = [], ...added) => [
  ...there.filter((one) => !added.some((other) => nameOf(other) === nameOf(one))),
  ...added,
];

/**
 * The phone shows reminders itself. expo-notifications could also receive them from the servers
 * of Google and Apple, and brings what that needs. None of it stays: nothing of the app starts
 * Google's Firebase, and Apple doesn't have to allow the app to receive anything.
 * @param {import("expo/config").ExpoConfig} config
 */
const withoutPush = (config) =>
  withEntitlementsPlist(
    withAndroidManifest(config, (context) => {
      const { manifest } = context.modResults;
      manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
      const [application] = manifest.application;
      const gone = { "tools:node": "remove" };
      application.service = addTo(
        application.service,
        {
          $: {
            "android:name": "expo.modules.notifications.service.ExpoFirebaseMessagingService",
            ...gone,
          },
        },
        {
          $: { "android:name": "com.google.firebase.messaging.FirebaseMessagingService", ...gone },
        },
      );
      application.provider = addTo(application.provider, {
        $: {
          "android:name": "com.google.firebase.provider.FirebaseInitProvider",
          "android:authorities": "${applicationId}.firebaseinitprovider",
          ...gone,
        },
      });
      application.receiver = addTo(application.receiver, {
        $: { "android:name": "com.google.firebase.iid.FirebaseInstanceIdReceiver", ...gone },
      });
      return context;
    }),
    (context) => {
      delete context.modResults["aps-environment"];
      return context;
    },
  );

/**
 * expo-camera can read codes with Google's ML Kit, which reports to Google how it is used. The app
 * reads them itself (src/lib/read-code.ts), so none of it stays. The setting
 * `barcodeScannerEnabled` leaves out the library, but only where expo-camera is compiled here: the
 * ready-made one has it in any case. So package.json has it in `buildFromSource`. This line asks
 * Google Play to install more of ML Kit together with the app.
 * @param {import("expo/config").ExpoConfig} config
 */
const withoutMlKit = (config) =>
  withAndroidManifest(config, (context) => {
    const { manifest } = context.modResults;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const [application] = manifest.application;
    application["meta-data"] = addTo(application["meta-data"], {
      $: { "android:name": "com.google.mlkit.vision.DEPENDENCIES", "tools:node": "remove" },
    });
    return context;
  });

const RECEIVER = "ZoneChangedReceiver";

/**
 * Lets the reminders on an Android phone move to another time zone while the app is closed: adds
 * native/ZoneChangedReceiver.kt, which Android tells of it.
 * @param {import("expo/config").ExpoConfig} config
 */
const withZoneChanges = (config) =>
  withDangerousMod(
    withAndroidManifest(config, (context) => {
      const [application] = context.modResults.manifest.application;
      application.receiver = addTo(application.receiver, {
        // Only Android itself can tell it.
        $: { "android:name": `com.familia.reminders.${RECEIVER}`, "android:exported": "false" },
        "intent-filter": [
          { action: [{ $: { "android:name": "android.intent.action.TIMEZONE_CHANGED" } }] },
        ],
      });
      return context;
    }),
    [
      "android",
      (context) => {
        const { platformProjectRoot } = context.modRequest;
        const folder = join(platformProjectRoot, "app/src/main/java/com/familia/reminders");
        mkdirSync(folder, { recursive: true });
        copyFileSync(join(__dirname, `native/${RECEIVER}.kt`), join(folder, `${RECEIVER}.kt`));
        return context;
      },
    ],
  );

const isDevelopment = () =>
  !process.env.EXPO_PUBLIC_ENV || process.env.EXPO_PUBLIC_ENV === "development";

/** @param {{ config: import("expo/config").ExpoConfig }} context app.json */
module.exports = ({ config }) => ({
  ...config,
  name: APP_NAME,
  extra: {
    ...config.extra,
    // Set for each build profile in eas.json.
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
    // Before expo-notifications: what comes first here has the last word.
    withoutPush,
    withZoneChanges,
    ...config.plugins,
    ["expo-local-authentication", { faceIDPermission: t("en", "permission.faceId") }],
    [
      "expo-image-picker",
      {
        cameraPermission: t("en", "permission.camera"),
        photosPermission: t("en", "permission.photos"),
        // It could make videos too, and would ask for this. The app only takes photos.
        microphonePermission: false,
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: t("en", "permission.camera"),
        microphonePermission: false,
        recordAudioAndroid: false,
        barcodeScannerEnabled: false,
      },
    ],
    withoutMlKit,
    [withOptionalCamera, {}],
    ...(isDevelopment() ? [withPlainHttp] : []),
  ],
});
