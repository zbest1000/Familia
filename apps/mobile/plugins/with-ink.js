// Ink as the accent color of Android, for what the phone draws itself: the handles at a selected
// text, and the line of a question of the phone. Otherwise they have the teal of the template.

const { AndroidConfig, withAndroidColors, withAndroidStyles } = require("expo/config-plugins");

// ink[900] of @familia/tokens, which is an ES module and can't be read here.
const INK = "#0F2A33";

/** @param {import("expo/config").ExpoConfig} config */
module.exports = (config) =>
  withAndroidStyles(
    withAndroidColors(config, (context) => {
      context.modResults = AndroidConfig.Colors.assignColorValue(context.modResults, {
        name: "colorAccent",
        value: INK,
      });
      return context;
    }),
    (context) => {
      context.modResults = AndroidConfig.Styles.assignStylesValue(context.modResults, {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        name: "colorAccent",
        value: "@color/colorAccent",
      });
      return context;
    },
  );
