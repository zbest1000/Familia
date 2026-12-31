// What the widgets of the home screen need in the Android project. The part for an iPhone and the
// watch comes later: see section 8 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.

const { realpathSync } = require("node:fs");

const { t } = require("@familia/copy");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const withLibrary = require("react-native-android-widget/app.plugin.js").default;

/** Half an hour: Android takes nothing less. It wakes the phone for this, unlike for our alarm. */
const HALF_HOUR = 30 * 60 * 1000;

const shared = {
  resizeMode: "horizontal|vertical",
  // Never on the lock screen. The types of the library don't know both together, but it writes what
  // it gets, and Android reads each word on its own.
  widgetCategory: "home_screen|not_keyguard",
};

/** The names are also in src/widgets/draw.android.tsx and in Drawing.kt of modules/glance. */
const WIDGETS = [
  {
    name: "NextDose",
    label: t("en", "widget.dose"),
    description: t("en", "widget.dose.about"),
    ...{ minWidth: "110dp", minHeight: "110dp", targetCellWidth: 2, targetCellHeight: 2 },
    previewImage: "./src/assets/widgets/next-dose.png",
    updatePeriodMillis: HALF_HOUR,
    ...shared,
  },
  {
    name: "CheckIn",
    label: t("en", "widget.checkIn"),
    description: t("en", "widget.checkIn.about"),
    ...{ minWidth: "110dp", minHeight: "40dp", targetCellWidth: 2, targetCellHeight: 1 },
    previewImage: "./src/assets/widgets/check-in.png",
    updatePeriodMillis: HALF_HOUR,
    ...shared,
  },
  {
    // It has no time, so the app and one alarm are enough.
    name: "EmergencyCard",
    label: t("en", "phone.home.emergency"),
    description: t("en", "widget.card.about"),
    ...{ minWidth: "110dp", minHeight: "40dp", targetCellWidth: 2, targetCellHeight: 1 },
    previewImage: "./src/assets/widgets/emergency-card.png",
    ...shared,
  },
];

/**
 * The library writes its files into the folder that the command runs in, wherever the project is.
 * From another folder the app would be made without them, and nobody would notice.
 * @param {import("expo/config").ExpoConfig} config
 */
const onlyFromHere = (config) =>
  withDangerousMod(config, [
    "android",
    (context) => {
      const { projectRoot } = context.modRequest;
      if (realpathSync(projectRoot) !== realpathSync(process.cwd())) {
        throw new Error(`Run this in ${projectRoot}: the widgets of Android need it`);
      }
      return context;
    },
  ]);

/**
 * The library writes the name of a widget only when it adds it. In a project that was made before,
 * without `--clean`, a widget would keep the name that it had.
 * @param {import("expo/config").ExpoConfig} config
 */
const withNames = (config) =>
  withAndroidManifest(config, (context) => {
    const receivers = context.modResults.manifest.application?.[0]?.receiver ?? [];
    for (const { name, label } of WIDGETS) {
      const ours = receivers.find(({ $ }) => $["android:name"] === `.widget.${name}`);
      if (!ours) throw new Error(`The widget ${name} is not in the manifest`);
      ours.$["android:label"] = label;
    }
    return context;
  });

/**
 * What is added first runs last, so the names come after the library.
 * @param {import("expo/config").ExpoConfig} config
 */
module.exports = (config) => onlyFromHere(withLibrary(withNames(config), { widgets: WIDGETS }));
