// What prebuild makes for an iPhone and a watch. It runs in a copy, as `expo prebuild` does, and needs
// no Mac. If Xcode can build it is another question: see BUILD.md.

import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { ink } = await import("@familia/tokens");
const { IOSConfig } = require("expo/config-plugins");
// The one that Expo itself uses for an Info.plist.
const plist = createRequire(require.resolve("expo/config-plugins"))("@expo/plist").default;

const app = fileURLToPath(new URL("..", import.meta.url));
const NOT_COPIED = ["node_modules", "ios", "android", ".expo", ".build"];
/** Only in the app itself. */
const SIRI = ["FamiliaShortcuts.swift", "SiriCard.swift"];
const GROUP = "com.apple.security.application-groups";
/** Each folder in `targets`, and what becomes of it. */
const TARGETS = {
  widgets: {
    name: "FamiliaWidgets",
    id: ".widgets",
    isFor: ["IPHONEOS_DEPLOYMENT_TARGET", "17.0"],
  },
  watch: { name: "FamiliaWatch", id: ".watchkitapp", isFor: ["WATCHOS_DEPLOYMENT_TARGET", "10.0"] },
  watchface: {
    name: "FamiliaFace",
    id: ".watchkitapp.face",
    isFor: ["WATCHOS_DEPLOYMENT_TARGET", "10.0"],
  },
};

let top;
let root;
const copyOf = (bundleId) => {
  const folder = join(top, bundleId, "apps/mobile");
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(app).filter((one) => !NOT_COPIED.includes(one))) {
    cpSync(join(app, name), join(folder, name), { recursive: true });
  }
  symlinkSync(join(app, "node_modules"), join(folder, "node_modules"));
  const settings = JSON.parse(readFileSync(join(folder, "app.json"), "utf8"));
  settings.expo.ios.bundleIdentifier = bundleId;
  writeFileSync(join(folder, "app.json"), JSON.stringify(settings));
  return folder;
};
const prebuild = (folder, ...more) =>
  execFileSync(
    process.execPath,
    [
      join(app, "node_modules/expo/bin/cli"),
      ...["prebuild", "--platform", "ios", "--no-install", ...more],
    ],
    {
      cwd: folder,
      stdio: "pipe",
      env: {
        ...process.env,
        ...{ CI: "1", EXPO_NO_TELEMETRY: "1", EXPO_OFFLINE: "1" },
        ...{ EXPO_PUBLIC_ENV: "development", NODE_ENV: "development" },
      },
    },
  );

/** The project that Xcode would open, with what the tests ask of it. */
const projectOf = (folder) => {
  const project = IOSConfig.XcodeUtils.getPbxproj(folder);
  const targets = Object.fromEntries(
    IOSConfig.Target.getNativeTargets(project).map(([uuid, target]) => {
      const phases = target.buildPhases.map(({ value, comment }) => {
        const kinds = ["Sources", "Resources", "CopyFiles"];
        const phase = kinds
          .map((kind) => project.hash.project.objects[`PBX${kind}BuildPhase`]?.[value])
          .find(Boolean);
        return [comment, (phase?.files ?? []).map((file) => file.comment.split(" in ")[0])];
      });
      const builds = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
        project,
        target.buildConfigurationList,
      );
      return [
        target.name.replaceAll('"', ""),
        {
          uuid,
          phases: Object.fromEntries(phases),
          // Debug before Release: Xcode goes by the name.
          builds: builds
            .sort(([, a], [, b]) => a.name.localeCompare(b.name))
            .map(([, { buildSettings }]) => buildSettings),
        },
      ];
    }),
  );
  return targets;
};
/** How many things of each kind are in the project. */
const howMany = (folder) => {
  const { objects } = IOSConfig.XcodeUtils.getPbxproj(folder).hash.project;
  return Object.fromEntries(
    Object.entries(objects).map(([kind, all]) => [kind, Object.keys(all).length]),
  );
};
const read = (...path) => readFileSync(join(root, ...path), "utf8");
const readPlist = (...path) => plist.parse(read(...path));

beforeAll(() => {
  top = mkdtempSync(join(tmpdir(), "glance-build-"));
  // Another ID than the real one, so that an ID that stands somewhere else is found.
  root = copyOf("com.example.other");
  prebuild(root);
}, 180_000);
afterAll(() => rmSync(top, { recursive: true, force: true }));

describe("the Xcode project", () => {
  it("has the app, the widgets, the watch app and its face, each inside the right one", () => {
    const targets = projectOf(root);
    const names = Object.values(TARGETS).map(({ name }) => name);
    expect(Object.keys(targets).sort()).toEqual(["FAMILIA", ...names].sort());
    expect(targets.FAMILIA.phases).toMatchObject({
      "Embed Foundation Extensions": ["FamiliaWidgets.appex"],
      "Embed Watch Content": ["FamiliaWatch.app"],
    });
    expect(targets.FamiliaWatch.phases).toMatchObject({
      "Embed Foundation Extensions": ["FamiliaFace.appex"],
    });
  });

  it("has every ID from app.json, and one version and build number for all", () => {
    const targets = projectOf(root);
    const { version, ios } = JSON.parse(read("app.json")).expo;
    const all = { "": "FAMILIA" };
    for (const { id, name } of Object.values(TARGETS)) all[id] = name;
    for (const [id, name] of Object.entries(all)) {
      expect(targets[name].builds).toHaveLength(2);
      for (const settings of targets[name].builds) {
        expect(String(settings.PRODUCT_BUNDLE_IDENTIFIER).replaceAll('"', "")).toBe(
          `com.example.other${id}`,
        );
        expect(String(settings.CURRENT_PROJECT_VERSION)).toBe(ios.buildNumber);
        if (id) expect(String(settings.MARKETING_VERSION)).toBe(version);
      }
    }
    const info = readPlist("ios/FAMILIA/Info.plist");
    expect([info.CFBundleShortVersionString, info.CFBundleVersion]).toEqual([
      version,
      ios.buildNumber,
    ]);
    // Nothing that is written by hand knows the real one.
    for (const folder of ["targets", "native", "modules", "plugins"]) {
      for (const name of readdirSync(join(root, folder), { recursive: true })) {
        if (/\.(swift|js|plist)$/.test(name)) {
          expect(read(folder, name), name).not.toMatch(/com\.familia\.app/);
        }
      }
    }
  });

  it("gives each the App Group, and nothing else that has to be allowed", () => {
    const group = { [GROUP]: ["group.com.example.other"] };
    const needsUnlock = {
      "com.apple.developer.default-data-protection":
        "NSFileProtectionCompleteUntilFirstUserAuthentication",
    };
    expect(readPlist("ios/FAMILIA/FAMILIA.entitlements")).toEqual({
      ...group,
      "com.apple.developer.healthkit": true,
    });
    expect(readPlist("ios/FAMILIA/Info.plist").FamiliaAppGroup).toBe("group.com.example.other");
    const targets = projectOf(root);
    for (const [folder, { name }] of Object.entries(TARGETS)) {
      for (const settings of targets[name].builds) {
        const file = settings.CODE_SIGN_ENTITLEMENTS.replaceAll('"', "");
        expect(readPlist("ios", file)).toEqual(
          folder === "watch" ? group : { ...group, ...needsUnlock },
        );
      }
      expect(read("targets", folder, "Shared.generated/Group.generated.swift")).toContain(
        'static let id = "group.com.example.other"',
      );
    }
  });

  it("is for the oldest system of each, and needs no team to be made", () => {
    const targets = projectOf(root);
    for (const { name, isFor } of Object.values(TARGETS)) {
      for (const settings of targets[name].builds) {
        expect(String(settings[isFor[0]])).toBe(isFor[1]);
        expect(settings).not.toHaveProperty("DEVELOPMENT_TEAM");
      }
    }
    const [watch] = targets.FamiliaWatch.builds;
    expect(watch.INFOPLIST_KEY_WKCompanionAppBundleIdentifier).toBe("com.example.other");
  });

  it("compiles what is in the folder of each target, with the shared files and letters", () => {
    const shared = readdirSync(join(app, "native/ios/shared"));
    for (const [folder, { name }] of Object.entries(TARGETS)) {
      const copies = join(root, "targets", folder, "Shared.generated");
      const fonts = ["MonaSans-Medium.ttf", "MonaSans-Regular.ttf", "MonaSans-SemiBold.ttf"];
      expect(readdirSync(copies).sort()).toEqual(
        ["Group.generated.swift", ...fonts, ...shared].sort(),
      );
      for (const one of shared) {
        expect(readFileSync(join(copies, one), "utf8")).toBe(read("native/ios/shared", one));
      }
      for (const font of fonts) {
        const made = readFileSync(join(copies, font));
        expect(made.equals(readFileSync(join(app, "src/assets/fonts", font)))).toBe(true);
      }
      const info = readPlist("targets", folder, "Info.plist");
      expect([...info.UIAppFonts].sort()).toEqual(fonts);
      expect(info.NSExtension?.NSExtensionPointIdentifier).toBe(
        folder === "watch" ? undefined : "com.apple.widgetkit-extension",
      );
      expect(info.WKApplication).toBe(folder === "watch" ? true : undefined);
      // Xcode takes the whole folder, so no file of it is named in the project.
      const text = read("ios/FAMILIA.xcodeproj/project.pbxproj");
      const [, group] = text.split(`/* ${folder} */ = {\n\t\t\tisa = PBXFileSystemSynchronized`);
      expect(group, name).toContain(`path = ${folder};`);
    }
  });

  it("gives the app Siri's shortcuts and the shared files, but not what needs iOS 17", () => {
    const { phases } = projectOf(root).FAMILIA;
    const shared = readdirSync(join(app, "native/ios/shared")).filter((n) => n !== "Look.swift");
    expect(phases.Sources).toEqual(expect.arrayContaining([...SIRI, ...shared]));
    for (const { name } of Object.values(TARGETS)) {
      for (const one of SIRI) expect(projectOf(root)[name].phases.Sources ?? []).not.toContain(one);
    }
    expect(phases.Sources).not.toContain("Look.swift");
    const text = read("ios/FAMILIA.xcodeproj/project.pbxproj");
    for (const file of [...SIRI, "shared/Glance.swift"]) {
      expect(text).toContain(`path = ../native/ios/${file};`);
    }
  });

  it("has one picture, the icon of the watch. All else is drawn", () => {
    // The App Store doesn't take a large picture in a widget: it is drawn as large as it is.
    for (const folder of Object.keys(TARGETS)) {
      const pictures = join(root, "targets", folder, "Assets.xcassets");
      const all = existsSync(pictures) ? readdirSync(pictures, { recursive: true }) : [];
      const ours = all.filter((one) => one.endsWith(".png"));
      if (folder === "watch") expect(ours).not.toEqual([]);
      else expect(ours).toEqual([]);
    }
    // Width and height stand in the file itself. Apple refuses one that can be seen through: 2 is
    // without, 6 is with.
    const icons = join(root, "targets/watch/Assets.xcassets/AppIcon.appiconset");
    const [icon] = readdirSync(icons).filter((one) => one.endsWith(".png"));
    const picture = readFileSync(join(icons, icon));
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20), picture[25]]).toEqual([
      1024, 1024, 2,
    ]);
  });

  it("adds nothing twice when it runs again over the same project", () => {
    const before = [projectOf(root), howMany(root)];
    prebuild(root, "--no-clean");
    expect([projectOf(root), howMany(root)]).toEqual(before);
  }, 120_000);
});

describe("the parts in Swift that can't see each other", () => {
  const swift = (file) => readFileSync(join(app, file), "utf8");

  it("use the same folder", () => {
    expect(swift("modules/glance/ios/GlanceFiles.swift")).toContain('static let folder = "Glance"');
    expect(swift("native/ios/shared/Folder.swift")).toContain('static let name = "Glance"');
  });

  it("open only the addresses that the app knows, each from one widget", () => {
    const known = swift("src/navigation/open-from.ts");
    const addresses = swift("native/ios/shared/Address.swift");
    const all = [...addresses.matchAll(/static let (\w+) = URL\(string: "(familia:[^"]+)"\)/g)];
    expect(all).toHaveLength(3);
    for (const [, name, address] of all) {
      expect(known).toContain(address.slice("familia://".length));
      const using = ["NextDose", "CheckIn", "EmergencyCard"].filter((widget) =>
        swift(`targets/widgets/${widget}Widget.swift`).includes(`address: Address.${name}`),
      );
      expect(using, name).toHaveLength(1);
    }
  });

  it("have the same three widgets as Android, by the same names", () => {
    const bundle = swift("targets/widgets/AllWidgets.swift");
    for (const name of ["NextDose", "CheckIn", "EmergencyCard"]) {
      expect(bundle).toContain(`${name}Widget()`);
      expect(swift(`targets/widgets/${name}Widget.swift`)).toContain(`kind: "${name}"`);
      expect(swift("plugins/with-glance.js")).toContain(`name: "${name}"`);
    }
  });

  /** All but the made-up files of the previews. */
  const drawn = ["widgets", "watch", "watchface"].flatMap((folder) =>
    readdirSync(join(app, "targets", folder))
      .filter((file) => file.endsWith(".swift") && file !== "Previews.swift")
      .map((file) => `targets/${folder}/${file}`),
  );

  it.each(drawn)("have no words or colors of their own in %s", (name) => {
    const code = swift(name)
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    const texts = [...code.matchAll(/"([^"]*)"/g)].map(([, text]) => text);
    const allowed = ["NextDose", "CheckIn", "EmergencyCard", " "];
    // The names of what goes to the phone and comes from it.
    if (name === "targets/watch/PhoneLink.swift") {
      allowed.push("turn", "state", "card", "actions", "says", "kept", "known");
    }
    expect(
      texts.filter((text) => !allowed.includes(text) && !text.startsWith("familia://")),
      name,
    ).toEqual([]);
    expect(code, name).not.toMatch(/0x[0-9A-F]{6}|Color\(|\.system\(/);
  });

  it("have all that JavaScript calls, with the same names", () => {
    const [, native] = swift("modules/glance/index.ts").split("export type Native = {");
    const lines = native.split("\n};")[0].split("\n");
    const names = lines.map((line) => /^ {2}(\w+)\(/.exec(line)?.[1]).filter(Boolean);
    expect(names.length).toBeGreaterThan(10);
    const module = swift("modules/glance/ios/GlanceModule.swift");
    for (const name of names.filter((one) => one !== "addListener")) {
      // `zone` answers at once, and all others with a promise.
      const kind = name === "zone" ? " Function" : "AsyncFunction";
      expect(module, name).toContain(`${kind}("${name}")`);
    }
    const [, union] = swift("modules/glance/index.ts").split("export type GlanceEvent =");
    const events = [...union.split(";")[0].matchAll(/"(\w+)"/g)].map(([, name]) => name);
    expect(events.length).toBeGreaterThan(5);
    for (const event of events) {
      expect(module).toContain(`OnStartObserving("${event}")`);
      expect(module).toContain(`OnStopObserving("${event}")`);
      expect(swift("modules/glance/ios/GlanceEvents.swift")).toMatch(
        new RegExp(`case .*\\b${event}\\b`),
      );
    }
    const { apple } = JSON.parse(swift("modules/glance/expo-module.config.json"));
    expect(apple).toEqual({ modules: ["GlanceModule"], appDelegateSubscribers: ["GlanceLaunch"] });
  });

  it("call what goes between iPhone and watch by the same names", () => {
    const phone = swift("modules/glance/ios/WatchLink.swift");
    const watch = swift("targets/watch/PhoneLink.swift");
    for (const [from, to, names] of [
      [phone, watch, ["state", "kept", "known"]],
      [watch, phone, ["actions", "says"]],
    ]) {
      for (const name of names) {
        expect(from, name).toMatch(new RegExp(`\\["${name}": |, "${name}": `));
        expect(to, name).toContain(`["${name}"]`);
      }
    }
    expect(phone).toContain('metadata: ["card": true]');
    expect(watch).toContain('metadata?["card"]');
  });

  it("use the colors of the app", () => {
    const look = swift("native/ios/shared/Ink.swift");
    const colors = swift("src/ui/looks.ts");
    const all = [...look.matchAll(/static let (\w+) = color\(0x(\w{6})\)/g)];
    expect(all.length).toBeGreaterThan(5);
    for (const [, name, hex] of all) {
      const ofInk = name.startsWith("ink") ? ink[name.slice(3)] : undefined;
      const inLooks = colors.split(`  ${name}: "`)[1]?.slice(0, 7);
      expect((ofInk ?? inLooks)?.toUpperCase(), name).toBe(`#${hex}`);
    }
  });
});

it("nothing that prebuild makes is in the repo", () => {
  const ignored = readFileSync(join(app, "../../.gitignore"), "utf8");
  for (const name of ["Shared.generated", "Assets.xcassets"]) {
    expect(ignored).toContain(`apps/mobile/targets/*/${name}/`);
  }
  expect(existsSync(join(app, "targets/widgets/expo-target.config.js"))).toBe(true);
});
