// Writes the words that the widgets of the iPhone, the watch and Siri say, from packages/copy to Swift.
// So every word has one source. After a change of one: pnpm --filter "@familia/mobile^..." build, then
//
//   node tools/glance-words.mjs
//
// apps/mobile/tests/glance-words.test.mjs fails if that was forgotten.

import { realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../apps/mobile/package.json", import.meta.url));

export const FILE = new URL(
  "../apps/mobile/native/ios/shared/Words.generated.swift",
  import.meta.url,
);

/** All that begin with one of these. */
const GROUPS = ["widget.", "watch.", "siri."];
/** Only Android needs these: its pictures can stay for hours, so they name the day. */
const NOT = ["widget.day", "widget.said.on."];
/** And these of the app itself, which say the same there. */
const ALSO = [
  ...["phone.ui.now", "phone.ui.today", "phone.ui.tomorrow", "phone.ui.yesterday"],
  ...["phone.ui.ofTen", "phone.ui.end"],
  ...["phone.home.emergency", "phone.home.today", "phone.home.marked", "phone.home.earlier"],
  ...["phone.home.time.marked", "phone.home.time.toMark", "phone.home.time.later"],
  ...["phone.home.noTimes", "phone.day.took", "phone.day.skip", "phone.day.done"],
  ...["doses.taken", "doses.skipped", "doses.failed", "doses.noTimes"],
  ...["doses.home.left", "doses.home.none", "doses.home.open"],
  ...["action.undo", "action.notNow", "form.saving", "checkin.saved", "checkin.failed"],
  ...["journal.pain", "journal.pain.low", "journal.pain.high", "journal.save"],
  ...["journal.mental", "journal.mental.low", "journal.mental.high"],
  ...["journal.energy", "journal.energy.low", "journal.energy.high"],
  ...["emergency.none", "emergency.make", "emergency.loadFailed"],
  ...["emergency.card.title", "emergency.card.noName", "emergency.card.born"],
  ...["emergency.card.bloodType", "emergency.card.allergies", "emergency.card.noAllergies"],
  ...["emergency.card.medications", "emergency.card.noMedications", "emergency.card.conditions"],
  ...["emergency.card.contacts", "emergency.card.call", "emergency.card.notVerified"],
  ...["emergency.card.incomplete", "emergency.card.updated"],
  ...["emergency.call", "emergency.call.title", "emergency.call.in", "emergency.call.notReviewed"],
  ...["emergency.call.limits", "emergency.call.unknown", "phone.help.call"],
];
/** What stands in these is a whole number. Everything else is words, such as a time. */
const NUMBERS = new Set(["count", "all", "score", "at"]);

/** "widget.dose.about" becomes "widgetDoseAbout". */
const nameOf = (key) =>
  key
    .split(".")
    .map((part, index) => (index === 0 ? part : part[0].toUpperCase() + part.slice(1)))
    .join("");

/** As it has to stand between two quotation marks in Swift. */
const inSwift = (words) =>
  Array.from(words, (sign) => {
    if (sign === "\\" || sign === '"') return `\\${sign}`;
    // One that can't be seen is written out, so that whoever reads the file knows that it is there.
    if (sign === "\u00a0" || sign < " ") return `\\u{${sign.codePointAt(0).toString(16)}}`;
    return sign;
  }).join("");

/** "Next dose {time}" becomes its words and the names of what stands in between, in order. */
function partsOf(key, words) {
  const parts = [];
  let rest = words;
  for (;;) {
    const start = rest.indexOf("{");
    if (start < 0) return [...parts, { words: rest }];
    const end = rest.indexOf("}", start);
    if (end < 0) throw new Error(`${key} has a { without a }`);
    parts.push({ words: rest.slice(0, start) }, { value: rest.slice(start + 1, end) });
    rest = rest.slice(end + 1);
  }
}

function lineOf(key, words) {
  const parts = partsOf(key, words);
  const values = [...new Set(parts.flatMap(({ value }) => value ?? []))];
  const text = parts
    .map((part) => (part.value ? `\\(${part.value})` : inSwift(part.words)))
    .join("");
  const name = nameOf(key);
  if (values.length === 0) return `  static let ${name} = "${text}"`;
  const takes = values.map((value) => `${value}: ${typeOf(key, value)}`).join(", ");
  return `  static func ${name}(${takes}) -> String {\n    "${text}"\n  }`;
}

/** `at` is the place of a question on the watch, and words are never a number by mistake. */
const typeOf = (key, value) =>
  value === "app" ? missing(key) : NUMBERS.has(value) ? "Int" : "String";
const missing = (key) => {
  throw new Error(`${key} has {app}, which has to be filled in before`);
};

/** @param {Record<string, string>} en @param {string} appName */
export function swiftFor(en, appName) {
  const all = Object.keys(en);
  const has = (groups, key) => groups.some((group) => key.startsWith(group));
  const gone = ALSO.filter((key) => !(key in en));
  if (gone.length > 0) throw new Error(`Not in packages/copy any more: ${gone.join(", ")}`);
  const keys = [...all.filter((key) => has(GROUPS, key) && !has(NOT, key)), ...ALSO];
  const names = keys.map(nameOf);
  const twice = keys.filter((_, index) => names.indexOf(names[index]) !== index);
  if (twice.length > 0) throw new Error(`The same name twice in Swift: ${twice.join(", ")}`);
  return `${[
    "// Made by tools/glance-words.mjs from packages/copy. Don't change it here.",
    "",
    "enum Words {",
    `  static let appName = "${inSwift(appName)}"`,
    ...keys.map((key) => lineOf(key, en[key])),
    "}",
  ].join("\n")}\n`;
}

export function current() {
  const { APP_NAME, en } = require("@familia/copy");
  return swiftFor(en, APP_NAME);
}

const isCalled =
  process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCalled) writeFileSync(FILE, current());
