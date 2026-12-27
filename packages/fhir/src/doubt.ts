// Whether words beside a code or a name deny it, doubt it or name something
// else. English only: a denial in another language is not noticed.
//
// The rule is blunt on purpose. Asking a person too often is acceptable, and
// missing a denial is not, so think twice before adding an exception.

import { inPlainWords, isTooLong, toPlainWords } from "./elements.js";

// Whole words.
const MARKERS =
  "no|not|non|none|nil|never|nor|neither|cannot|without|lack of|absent|absence|free of|" +
  "free from|negative|neg|deny|denies|denied|denying|exclude|excludes|excluded|excluding|rule out|" +
  "rules out|ruled out|ruling out|refuted|disproved|disproven|misdiagnosed|query|queried|?|" +
  "questionable|questioned|doubt|doubted|doubtful|possible|possibly|probable|probably|presumed|" +
  "likely|unlikely|suspect|suspected|suspicion|uncertain|unsure|unclear|unconfirmed|maybe|may be|" +
  "may have|might|could be|provisional|differential|history|hx|fh|fhx|risk of|" +
  "risk for|at risk|entered in error|removed|tolerate|tolerates|tolerated|tolerating|unable to|" +
  "concern for|concerning for|suspicious for|nonreactive|exposure to|exposed to|screening|screen for";
const MARKER_LIST = MARKERS.split("|");

/** Lower-case words between spaces. A question mark is a word, and so is a comma for each break. */
function toWords(text: string): string {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("؟", "?")
    .replace(/\bn\.?k\.?a\b/g, "no known allergy")
    .replace(/\bn\.?k\.?d\.?a\b/g, "no known drug allergy")
    .replace(/\bn\.?k\.?f\.?a\b/g, "no known food allergy")
    .replace(/\bn\.?k\.?m\.?a\b/g, "no known medication allergy")
    .replace(/n['’]t\b/g, " not")
    .replace(/\br\/o\b/g, "rule out")
    .replace(/\bh\/o\b/g, "history of")
    .replace(/\bw\/o\b/g, "without")
    .replace(/\bw\//g, "with ")
    .replace(/[,;:()[\]–—\n]| - /g, " , ")
    .replace(/\?/g, " ? ")
    .replace(/[^\p{L}\p{N},?]+/gu, " ");
  return ` ${words} `.replace(/ +/g, " ");
}

const hasMarker = (words: string) => MARKER_LIST.some((marker) => words.includes(` ${marker} `));

/**
 * Whether the text beside a code contradicts it or casts doubt on it: it names
 * one of the known values other than its own, says no, or asks a question.
 */
export function castsDoubt(
  text: string | undefined,
  own: readonly string[],
  known: readonly string[],
): boolean {
  if (isTooLong(text)) return true;
  const spaced = (value: string) => ` ${inPlainWords(value)} `;
  const rest = own.reduce(
    (words, name) => words.replaceAll(spaced(name), "  "),
    toWords(text ?? ""),
  );
  return (
    hasMarker(rest) || known.some((name) => !own.includes(name) && rest.includes(spaced(name)))
  );
}

/** A name without the parts that say nothing about whether the patient has it. */
function toName(text: string): string {
  const words = toWords(
    text
      .toLowerCase()
      // SNOMED CT ends its names with the kind of thing they are.
      .replace(/ \((disorder|finding|situation|procedure|product|substance|event)\)$/, "")
      // "Non-Hodgkin" is one word, see `namesOpposite`. A "non" on its own is a denial.
      .replace(/\b(non|n|an?|ab|dis|i[lmnr]|un)[-‐‑](?=\p{L})/gu, "$1")
      .replace(/\bno\. ?(?=\d)/g, " "),
  );
  const neutral = "not otherwise specified|not elsewhere classified|nos|nec|unspecified".split("|");
  return neutral.reduce((rest, phrase) => rest.replaceAll(` ${phrase} `, " "), words);
}

/** For comparing: without short words and breaks, and "allergies" as "allergy". */
function contentOf(words: string): string[] {
  const fillers = ["a", "an", "and", "in", "of", "or", "the", "to", "with", ","];
  return words
    .split(" ")
    .filter((word) => word && !fillers.includes(word))
    .map((word) => word.replace(/ies$/, "y").replace(/(?<=[^s]{3})s$/, ""));
}

/**
 * Takes out "without ..." or "with no ..." up to the next break, if it only
 * limits what the other name says too: "Type 2 diabetes mellitus without
 * complications" beside "Type 2 diabetes".
 */
function dropLimit(words: string, other: string): string {
  const [head = "", tail, ...more] = words.replace(" with no ", " without ").split(" without ");
  if (tail === undefined || more.length > 0) return words;
  const [limit = "", ...rest] = ` ${tail}`.split(" , ");
  const [term, limits, others] = [contentOf(head), contentOf(limit), contentOf(other)];
  const isLimit =
    limits.length > 0 &&
    // "With no evidence of disease" and "with no reaction" may deny all of it.
    !limits.some((word) => ["evidence", "reaction"].includes(word)) &&
    others.length > 0 &&
    others.every((word) => term.includes(word) && !limits.includes(word)) &&
    !hasMarker(`${limit} `);
  return isLimit ? `${head} , ${rest.join(" , ")} ` : words;
}

/** Endings of ICD-10 names that are quiet, unless the other name has what they deny. */
const QUIET_ENDINGS: Array<[denied: string, ...endings: string[]]> = [
  ["complicat", " without complication", " without complications", " uncomplicated"],
  ["esophagitis", " without esophagitis"],
  ["exacerbat", " without exacerbation", " without acute exacerbation"],
  ["asthmaticus", " without status asthmaticus"],
  [" site ", " site not specified"],
];

/** The words before one of the endings, or undefined if they have none of them. */
function beforeEnding(words: string, endings: string[]): string | undefined {
  let name = words;
  while (name.endsWith(" ") || name.endsWith(",")) name = name.slice(0, -1);
  const ending = endings.find((text) => name.endsWith(text));
  return ending && `${name.slice(0, -ending.length)} `;
}

/** Whether one name says "uncomplicated" or the like, and the other "with ..." something. */
function limitsOther(words: string, other: string): boolean {
  return (
    other.includes(" with ") &&
    QUIET_ENDINGS.some(([, ...endings]) => beforeEnding(words, endings) !== undefined)
  );
}

function dropQuietEnding(words: string, other: string): string {
  const rest = QUIET_ENDINGS.reduce((name, [denied, ...endings]) => {
    const otherName = beforeEnding(other, endings) ?? other;
    return otherName.includes(denied) ? name : (beforeEnding(name, endings) ?? name);
  }, words);
  return contentOf(rest).length > 0 ? rest : words;
}

/** "Non Hodgkin" as one word, if the other name has it with "non" too. */
function joinNon(words: string, other: string): string {
  return words.replace(/ non (\p{L}+)/gu, (found, word: string) =>
    [` non${word} `, ` non ${word} `].some((same) => other.includes(same)) ? ` non${word}` : found,
  );
}

/**
 * Whether a word is the other name's word with a prefix that turns it around:
 * "nonallergic" beside "allergic" or "allergy", "atypical" beside "typical".
 * "Hypo-" and "hyper-" are opposites too. The same first five letters are enough,
 * which asks too often but misses less.
 */
function namesOpposite(words: string, other: string): boolean {
  const others = contentOf(other);
  const isNamed = (word: string) =>
    others.some((o) => o === word || (word.length >= 5 && o.startsWith(word.slice(0, 5))));
  const isHypo = (word: string) =>
    word.startsWith("hypo") && others.some((o) => o.startsWith(`hyper${word.slice(4, 9)}`));
  return contentOf(words).some(
    (word) =>
      isHypo(word) ||
      ["non", "n", "a", "an", "ab", "dis", "il", "im", "in", "ir", "un"].some((prefix) => {
        const rest = word.slice(prefix.length);
        // Shorter rests are chance: "and" is not the opposite of "D".
        const isLongEnough = rest.length >= (prefix === "non" ? 2 : 4);
        return word.startsWith(prefix) && isLongEnough && isNamed(rest);
      }),
  );
}

/**
 * Whether two names that differ cannot be trusted to agree, because one of them
 * denies or doubts something, or names the opposite. If both hold a denial, they
 * may still mean different things: "Not controlled diabetes" and "Not diabetes".
 */
export function disagree(one: string, other: string): boolean {
  if (isTooLong(one) || isTooLong(other)) return true;
  const names = [toName(one), toName(other)] as const;
  const [x, y] = [dropQuietEnding(...names), dropQuietEnding(names[1], names[0])];
  const [a, b] = [joinNon(x, y), joinNon(y, x)];
  if (contentOf(a).join(" ") === contentOf(b).join(" ")) return false;
  if (limitsOther(names[0], names[1]) || limitsOther(names[1], names[0])) return true;
  if (namesOpposite(a, b) || namesOpposite(b, a)) return true;
  return hasMarker(dropLimit(a, b)) || hasMarker(dropLimit(b, a));
}

/**
 * Whether the words say that there is no allergy, or not one to something: "NKDA", "Allergies:
 * none", "Not allergic to penicillin". Too long to read counts as that too.
 */
export function saysNoAllergy(text: string | undefined): boolean {
  if (isTooLong(text)) return true;
  const words = contentOf(toName(text ?? ""));
  const denies = (word: string) =>
    [
      "no",
      "not",
      "none",
      "nil",
      "never",
      "deny",
      "denie",
      "denied",
      "denying",
      "negative",
    ].includes(word);
  if (!words.some(denies)) return false;
  const others = ["known", "reported", "recorded", "nothing"];
  return (
    words.some((word) => word.startsWith("allerg")) ||
    words.every((word) => denies(word) || others.includes(word))
  );
}

// "Beyond" is worse than any severity we can keep, so it never agrees.
const SEVERITY_WORDS = {
  mild: ["mild", "mildly", "minor"],
  moderate: ["moderate", "moderately"],
  severe: ["severe", "severely", "serious", "seriously"],
  anaphylaxis: ["anaphylaxis", "anaphylactic", "anaphylactoid"],
  beyond: ["critical", "fatal", "life threatening"],
};

/** Whether every word names the severity the record keeps, or is "severity". */
export function namesOnlySeverity(text: string, kept: keyof typeof SEVERITY_WORDS): boolean {
  const others = toPlainWords(text).filter((word) => word !== "severity");
  return others.length > 0 && others.every((word) => SEVERITY_WORDS[kept].includes(word));
}

/** Whether the words name a severity other than the one the record keeps. */
export function namesOtherSeverity(text: string | undefined, kept: string): boolean {
  const words = ` ${inPlainWords(text)} `;
  return Object.entries(SEVERITY_WORDS).some(
    ([severity, names]) => severity !== kept && names.some((name) => words.includes(` ${name} `)),
  );
}
