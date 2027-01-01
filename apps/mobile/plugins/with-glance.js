// What the widgets, the watch and Siri need in the projects that prebuild makes. See section 8 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md, and README.md for where a new Swift
// file goes.

const {
  copyFileSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { join } = require("node:path");

const withTargets = require("@bacons/apple-targets/app.plugin.js");

const { t } = require("@familia/copy");
const {
  CodeGenerator,
  IOSConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
  withXcodeProject,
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

/** @param {import("expo/config").ExpoConfig} config */
const withAndroidWidgets = (config) =>
  // What is added first runs last, so the names come after the library.
  onlyFromHere(withLibrary(withNames(withFreshAddress(config)), { widgets: WIDGETS }));

// ---- iPhone and watch ----

const GROUPS = "com.apple.security.application-groups";
/**
 * Where the widgets find what the app keeps for them. This and the bundle IDs of all targets come
 * from `ios.bundleIdentifier` in app.json: nothing else has to change with it.
 * @param {string} bundleIdentifier
 */
const groupOf = (bundleIdentifier) => `group.${bundleIdentifier}`;

/**
 * The watch has to be there before its face is put into it. The library takes the folders in the
 * order of these names, and what is added first runs last.
 */
const TARGETS = ["watchface", "watch", "widgets"];
/** Made at each prebuild, in each target. Never change a file in there. */
const COPIES = "Shared.generated";
const SHARED = "native/ios/shared";
/** It needs iOS 17, and the app itself starts at 16.4. */
const ONLY_FOR_TARGETS = "Look.swift";
const FONTS = ["MonaSans-Regular.ttf", "MonaSans-Medium.ttf", "MonaSans-SemiBold.ttf"];

/** @param {string} projectRoot */
const sharedFiles = (projectRoot) =>
  readdirSync(join(projectRoot, SHARED))
    .filter((name) => name.endsWith(".swift"))
    .sort();

/**
 * Xcode compiles whatever is in the folder of a target. So each gets a copy of what they share.
 * @param {import("expo/config").ExpoConfig} config
 * @param {string} group
 */
const withCopies = (config, group) =>
  withDangerousMod(config, [
    "ios",
    (context) => {
      const { projectRoot } = context.modRequest;
      for (const target of TARGETS) {
        const folder = join(projectRoot, "targets", target, COPIES);
        // One that is gone from the shared folder must go here too.
        rmSync(folder, { recursive: true, force: true });
        mkdirSync(folder, { recursive: true });
        for (const name of sharedFiles(projectRoot)) {
          copyFileSync(join(projectRoot, SHARED, name), join(folder, name));
        }
        for (const name of FONTS) {
          copyFileSync(join(projectRoot, "src/assets/fonts", name), join(folder, name));
        }
        writeFileSync(
          join(folder, "Group.generated.swift"),
          `// Made by plugins/with-glance.js.\n\nenum AppGroup {\n  static let id = ${JSON.stringify(group)}\n}\n`,
        );
      }
      return context;
    },
  ]);

/** Siri's shortcuts, and the card below them. Only the app itself has them. */
const SIRI = "native/ios";
/** @param {string} projectRoot */
const siriFiles = (projectRoot) =>
  readdirSync(join(projectRoot, SIRI))
    .filter((name) => name.endsWith(".swift"))
    .sort();

/**
 * Siri's shortcuts run in the app itself. Its files are not copied: a change in Xcode changes them.
 * @param {import("expo/config").ExpoConfig} config
 */
const withShortcuts = (config) =>
  withXcodeProject(config, (context) => {
    const { projectRoot } = context.modRequest;
    const shared = sharedFiles(projectRoot).filter((name) => name !== ONLY_FOR_TARGETS);
    IOSConfig.XcodeUtils.ensureGroupRecursively(context.modResults, "Siri");
    const [targetUuid] = IOSConfig.Target.findFirstNativeTarget(context.modResults);
    for (const file of [
      ...siriFiles(projectRoot).map((n) => `${SIRI}/${n}`),
      ...shared.map((n) => `${SHARED}/${n}`),
    ]) {
      // Does nothing if the file is there already.
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: `../${file}`,
        groupName: "Siri",
        project: context.modResults,
        targetUuid,
      });
    }
    return context;
  });

/** @param {import("expo/config").ExpoConfig} config */
const withAppleParts = (config) => {
  const { ios } = config;
  const group = groupOf(ios.bundleIdentifier);
  // The targets are read while Expo reads the config, so the group has to be there before them.
  const withGroup = {
    ...config,
    ios: {
      ...ios,
      entitlements: { ...ios.entitlements, [GROUPS]: [group] },
      // For modules/glance, which is a part of its own and can't know it otherwise.
      infoPlist: { ...ios.infoPlist, FamiliaAppGroup: group },
    },
  };
  return withTargets(withShortcuts(withCopies(withGroup, group)), {
    root: "./targets",
    match: `{${TARGETS.join(",")}}`,
  });
};

/** @param {import("expo/config").ExpoConfig} config */
module.exports = (config) =>
  withAndroidWidgets(config.ios?.bundleIdentifier ? withAppleParts(config) : config);
