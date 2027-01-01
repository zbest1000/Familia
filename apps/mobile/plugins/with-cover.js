// Keeps the app out of the list of recent apps on Android. The cover of modules/lock can come too late
// for the picture that Android makes, so this is set once and for all. See section 3.9 of
// docs/superpowers/specs/2027-01-01-app-lock-design.md.

const { CodeGenerator, withMainActivity } = require("expo/config-plugins");

const NO_PICTURE = `    // No picture of the app in the list of recent apps. From Android 13 on, people can still take a
    // screenshot themselves. Before, there is only the flag that stops both.
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
      setRecentsScreenshotEnabled(false)
    } else {
      window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }`;

/** @param {import("expo/config").ExpoConfig} config */
module.exports = (config) =>
  withMainActivity(config, (context) => {
    const { contents, language } = context.modResults;
    if (language !== "kt") throw new Error("MainActivity is not in Kotlin: see with-cover.js");
    // It stops if it doesn't find its line, and changes nothing if its part is there already.
    context.modResults.contents = CodeGenerator.mergeContents({
      src: contents,
      tag: "lock-no-picture",
      newSrc: NO_PICTURE,
      anchor: /super\.onCreate\(/,
      offset: 0,
      comment: "//",
    }).contents;
    return context;
  });
