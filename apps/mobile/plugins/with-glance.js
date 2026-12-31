// What the widgets of the home screen need in the Android project. The part for an iPhone and the
// watch comes later: see section 8 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.

const { realpathSync } = require("node:fs");

const { t } = require("@familia/copy");
const {
  CodeGenerator,
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
} = require("expo/config-plugins");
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

// `savedInstanceState` is only there if Android makes a window again that it had before, for example
// after it has ended the app. The template of Expo doesn't pass it on, so this has to be here.
const LET_GO = `    // The address that this window was first opened with has had its turn. A new press comes after
    // this, to onNewIntent.
    val isAgain = (intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    if (savedInstanceState != null || isAgain) {
      intent = android.content.Intent(intent).setData(null)
    }`;

const KEEP = `  // JavaScript may not run yet, and would never hear of this one. So it is kept until
  // GlanceModule.takeAddress takes it.
  override fun onNewIntent(intent: android.content.Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }
`;

/**
 * Android ends an app in the background and keeps its window in the list of recent apps. It then
 * gives the window its first address again, and a press on a widget only to `onNewIntent`, before
 * JavaScript runs. React Native would open the old address, and lose the new one.
 * @param {import("expo/config").ExpoConfig} config
 */
const withFreshAddress = (config) =>
  withMainActivity(config, (context) => {
    const { contents, language } = context.modResults;
    if (language !== "kt") throw new Error("MainActivity is not in Kotlin: see with-glance.js");
    // Each stops if it doesn't find its line, and changes nothing if its part is there already.
    const add = (src, tag, newSrc, anchor) =>
      CodeGenerator.mergeContents({ src, tag, newSrc, anchor, offset: 0, comment: "//" }).contents;
    context.modResults.contents = add(
      add(contents, "glance-let-go", LET_GO, /super\.onCreate\(/),
      "glance-keep",
      KEEP,
      /override fun onCreate\(/,
    );
    return context;
  });

/**
 * What is added first runs last, so the names come after the library.
 * @param {import("expo/config").ExpoConfig} config
 */
module.exports = (config) =>
  onlyFromHere(withLibrary(withNames(withFreshAddress(config)), { widgets: WIDGETS }));
