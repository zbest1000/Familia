// Hermes, which runs the app on a phone, comes without these parts of `Intl`. Node has them, so a
// test would pass where the app closes by itself, as it once did on the sharing pages.

/** What Node knows of a country, for a test that compares the app's own list with it. */
export const NodeLocale = Intl.Locale;

const MISSING = [
  "DisplayNames",
  "DurationFormat",
  "ListFormat",
  "Locale",
  "PluralRules",
  "RelativeTimeFormat",
  "Segmenter",
];

for (const name of MISSING) Reflect.deleteProperty(Intl, name);
