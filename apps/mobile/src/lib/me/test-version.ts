/**
 * Whether only testers have this app, as TESTERS_ONLY says for the website and the API. What no
 * doctor has reviewed is shown only then. An app that was built as `production` never shows it.
 * The API decides by itself about what comes from there, such as the checkups.
 */
export function isTestVersion(): boolean {
  const built = process.env.EXPO_PUBLIC_ENV;
  return built === "development" || built === "preview";
}
