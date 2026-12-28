// How much text fits into each field. The API refuses more, and the forms say so
// before they send anything.

/** The most characters in each field that a person fills in, after trimming. */
export const TEXT_LIMITS = {
  /** A first or last name. */
  personName: 100,
  familyName: 40,
  genderIdentity: 100,
  medicationName: 200,
  dose: 200,
  frequency: 120,
  medicationReason: 300,
  medicationRoute: 40,
  /** Who prescribed it, or the pharmacy. */
  medicationSupplier: 120,
  conditionName: 200,
  allergen: 200,
  reaction: 300,
  vaccineName: 200,
  lotNumber: 60,
  visitProvider: 120,
  visitFacility: 200,
  visitLocation: 200,
  visitReason: 300,
  /** The notes of a condition, medicine, allergy, vaccine, visit or result. */
  recordNote: 2000,
  checkInNote: 2000,
  documentTitle: 200,
  packetReason: 200,
  alertTopic: 300,
  /** One kind of cancer that the person had. */
  cancerName: 100,
  /** A gene that raises the risk of cancer. */
  geneName: 200,
  labTestName: 200,
  /** Also in words, such as what grew in a culture. */
  labValue: 500,
  labUnit: 40,
  labRange: 200,
  labFlag: 40,
  labPlace: 200,
  labPanel: 200,
} as const;

/** The most text that is kept of what was read from one document. */
export const DOCUMENT_TEXT_LIMIT = 50_000;

// Scripts whose letters change with a zero-width joiner or non-joiner after them: Arabic and
// Persian, those of India and its neighbours, Khmer, Mongolian and others.
const JOINING =
  "\\u0600-\\u0DFF\\u1000-\\u109F\\u1780-\\u18AF\\u1900-\\u1C7F\\u1CC0-\\u1CFF\\uA800-\\uAAFF" +
  "\\uABC0-\\uABFF\\uFB50-\\uFDFF\\uFE70-\\uFEFE\\u{10A00}-\\u{11FFF}\\u{1E900}-\\u{1E95F}";
const EMOJI = "\\u2190-\\u2BFF\\u{1F000}-\\u{1FAFF}";

const HIDDEN = [
  // Line breaks, control and direction characters, and others that nobody can see.
  "[\\p{Cc}\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180E\\u200B\\u200E\\u200F\\u2028-\\u202E" +
    "\\u2060-\\u206F\\u3164\\uFEFF\\uFFA0\\uFFF0-\\uFFFB\\u{1BCA0}-\\u{1BCA3}\\u{1D173}-\\u{1D17A}" +
    "\\u{E0000}-\\u{E001F}\\u{E0080}-\\u{E00FF}\\u{E01F0}-\\u{E0FFF}]",
  // The non-joiner and the joiner, unless after a letter that needs them, or between two emoji.
  `(?<![${JOINING}])\\u200C`,
  `(?<![${JOINING}${EMOJI}\\uFE0F])\\u200D`,
  `(?<=[${EMOJI}\\uFE0F])\\u200D(?![${EMOJI}])`,
  // Those that choose another look for the character before them, unless it has one: emoji, a
  // Chinese or Japanese character, a Mongolian letter, and the flags of parts of a country.
  `(?<![#*0-9\\u00A9\\u00AE\\u203C\\u2049\\u2122\\u2139\\u3030\\u303D\\u3297\\u3299${EMOJI}])[\\uFE0E\\uFE0F]`,
  "(?<![\\u3400-\\u9FFF\\uF900-\\uFAFF\\u{20000}-\\u{3FFFF}])[\\uFE00-\\uFE0D\\u{E0100}-\\u{E01EF}]",
  "(?<![\\u1820-\\u18AA])[\\u180B-\\u180D\\u180F]",
  "(?<![\\u{1F3F4}\\u{E0020}-\\u{E007E}])[\\u{E0020}-\\u{E007F}]",
].join("|");

// Not made when this file loads: a browser from before 2023 may not know "(?<!", and would
// then not load the page at all.
const hidden = (flags: string): RegExp =>
  // eslint-disable-next-line no-misleading-character-class, security/detect-non-literal-regexp -- they stand alone on purpose, and the text is above
  new RegExp(HIDDEN, flags);

/**
 * Whether a name has something in it that nobody can see, or that turns or breaks the text
 * around it. Two names could then look the same, or a name could change what a sentence says.
 * The API refuses it in a new name of a person or a family. app.family_name() in the database
 * has the same rule. Letters that only look alike are fine, as many names need them.
 */
export const hasHiddenCharacters = (name: string): boolean => hidden("u").test(name);

/** For a name from before that rule, inside a sentence of ours. */
export const withoutHiddenCharacters = (name: string): string =>
  name.replace(hidden("gu"), (found) => (/\s/.test(found) ? " " : ""));

/** False for text that nobody can see, such as only spaces. The API refuses it as a name. */
export const canBeSeen = (text: string): boolean =>
  /[^\p{White_Space}\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(text);
