// Nothing of the app goes from an Android phone into a backup, nor to another phone. `allowBackup` is
// off, but since Android 12 that no longer stops a transfer from phone to phone, and then the new one
// would show the reminders of someone who never signed in there. See A2 of
// docs/superpowers/specs/2027-01-01-phone-everything-left-design.md.

const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const HERE = ["root", "file", "database", "sharedpref"];
/** All that Android knows: https://developer.android.com/identity/data/autobackup. */
const DOMAINS = [...HERE, "external", ...HERE.map((domain) => `device_${domain}`)];

const NOTHING = DOMAINS.map((domain) => `<exclude domain="${domain}" path="." />`).join("\n");
const xml = (body) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by plugins/with-no-transfer.js -->
${body}
`;
const FILES = {
  // Until Android 11.
  no_backup: xml(`<full-backup-content>\n${NOTHING}\n</full-backup-content>`),
  // From Android 12 on.
  no_transfer: xml(`<data-extraction-rules>
<cloud-backup>
${NOTHING}
</cloud-backup>
<device-transfer>
${NOTHING}
</device-transfer>
</data-extraction-rules>`),
};

/** @param {import("expo/config").ExpoConfig} config */
module.exports = (config) =>
  withDangerousMod(
    withAndroidManifest(config, (context) => {
      const application = AndroidConfig.Manifest.getMainApplicationOrThrow(context.modResults);
      application.$["android:fullBackupContent"] = "@xml/no_backup";
      application.$["android:dataExtractionRules"] = "@xml/no_transfer";
      return context;
    }),
    [
      "android",
      (context) => {
        const folder = join(context.modRequest.platformProjectRoot, "app/src/main/res/xml");
        mkdirSync(folder, { recursive: true });
        for (const [name, text] of Object.entries(FILES)) {
          writeFileSync(join(folder, `${name}.xml`), text);
        }
        return context;
      },
    ],
  );
