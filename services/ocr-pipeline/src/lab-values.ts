// Finds lab values in the text of a document.
//
// Only what the document states is taken: a value right after the name of its test, with
// the unit that is written there. "High", "low" and "normal" come only from a range that
// the document prints beside the value, in the same unit. Whatever is not clear is left
// out, because the person can still read it in the text. A wrong value can do harm.

import type { ExtractedAnalyte } from "./answer.js";

type Test = {
  name: string;
  /** How documents write it. The longer spelling comes first. */
  names: string;
  units: string;
  confidence: number;
  /** For names that also mean something else, and vitamin D, which people take too. */
  onlyWithUnit?: boolean;
};

const MG = "mg\\s?/\\s?dL|mmol\\s?/\\s?L";
const CHOL = "chol(?:esterol)?";
const OH = "25[- ]?(?:\\(?OH\\)?|hydroxy)";

const TESTS: Test[] = [
  {
    name: "HbA1c",
    names: "(?:Hb|Hgb|Ha?emoglobin)[ -]?A1c|A1c",
    units: "%|mmol\\s?/\\s?mol",
    confidence: 0.9,
  },
  {
    name: "Glucose (fasting)",
    names:
      "Fasting (?:plasma |blood |serum )?(?:glucose|sugar)|(?:Glucose|Blood sugar)[ ,]*\\(?fasting\\)?",
    units: MG,
    confidence: 0.7,
  },
  {
    name: "Glucose",
    names: "(?:Blood |Plasma |Serum )?Glucose|Blood sugar",
    units: MG,
    confidence: 0.7,
  },
  // "Cholesterol, LDL" is LDL.
  {
    name: "Cholesterol (total)",
    names: `Total ${CHOL}|Cholesterol(?:[ ,.-]*\\(?total\\)?)?(?![ ,.:(-]*[LH]DL)`,
    units: MG,
    confidence: 0.75,
  },
  {
    name: "LDL",
    names: `${CHOL}[ ,.:-]*LDL(?:-C)?|LDL(?:-C)?(?:[ -]${CHOL})?`,
    units: MG,
    confidence: 0.85,
  },
  {
    name: "HDL",
    names: `${CHOL}[ ,.:-]*HDL(?:-C)?|HDL(?:-C)?(?:[ -]${CHOL})?`,
    units: MG,
    confidence: 0.85,
  },
  { name: "Triglycerides", names: "Triglycerides?", units: MG, confidence: 0.8 },
  { name: "Triglycerides", names: "TG", units: MG, confidence: 0.8, onlyWithUnit: true },
  {
    name: "TSH",
    names: "TSH",
    units: "[mµμu]IU\\s?/\\s?m?L|mU\\s?/\\s?L|[µμ]U\\s?/\\s?mL",
    confidence: 0.85,
  },
  { name: "Blood pressure", names: "Blood pressure|BP", units: "mm\\s?Hg", confidence: 0.85 },
  {
    name: "Heart rate",
    names: "(?:Resting )?Heart rate|Pulse(?: rate)?|HR",
    units: "bpm|beats\\s?/\\s?min(?:ute)?|/\\s?min",
    confidence: 0.7,
    onlyWithUnit: true,
  },
  {
    name: "Vitamin D, 25-OH",
    names: `(?:${OH}[- ,]*)?Vit(?:amin|\\.)? ?D[23]?(?:[ ,(-]*${OH}\\)?)?|${OH}[ -]?D`,
    units: "ng\\s?/\\s?mL|nmol\\s?/\\s?L",
    confidence: 0.75,
    onlyWithUnit: true,
  },
];

/** Other tests that have one of the names above inside theirs. */
const OTHER_TESTS = [
  `(?:Non[- ]?|V|I)(?:HDL|LDL)(?:-C)?(?:[ -]${CHOL})?`,
  `(?:LDL|HDL|${CHOL}|TG|Triglycerides?)\\s*(?:/|to)\\s*(?:LDL|HDL|${CHOL})`,
  "1,25.{0,20}?Vitamin D[23]?",
];

/* eslint-disable security/detect-non-literal-regexp -- made of the fixed texts above */
const NAMES = new RegExp(
  `(?<![\\p{L}\\d/-])(?:(?:${OTHER_TESTS.join("|")})|${TESTS.map((t) => `(${t.names})`).join("|")})(?![\\p{L}\\d/])`,
  "giu",
);
const startsWith = (pattern: string, flags = "iu") => new RegExp(`^(?:${pattern})`, flags);
const UNITS = new Map(
  TESTS.map((test) => [test, startsWith(`[\\s|*]*[([]?(${test.units})[)\\]]?(?![\\p{L}\\d/])`)]),
);
/* eslint-enable security/detect-non-literal-regexp */

/** Words that may stand before a name. After any other word, such as "goal", it is unclear. */
const BEFORE = new Set(
  "a and blood current fasting lab latest lipid lipids my panel plasma report result results serum test tests the today your".split(
    " ",
  ),
);

/** What follows on the line is a goal, a rule, or about somebody else. */
const NOT_A_RESULT =
  /\b(?:goals?|targets?|aim|should|if|mother|father|parents?|brother|sister|family)\b/i;

/** What may stand between a name and its value. */
const BETWEEN =
  /^(?:\s|[:=|,]|\.{2,}|[-–—](?=\s)|\((?:calc|calculated|direct|NIH)\)|(?:level|result|value|serum|plasma|blood|total|direct|calculated|calc|of|is)\b)*/i;

/** Not when it goes on, as in 10.2.3, 130-150, 12/05 or "10 .2". */
const NUMBER = /^(\d{1,6}(?:[.,]\d{1,3})?)(?![\d/+^:*]|\s?[.,]\d|\s?[-–—]\s?\d|[-–—]\p{L}|\s?\/)/u;
const PRESSURE = /^(\d{2,3})\s?\/\s?(\d{2,3})(?![\d/+-]|[.,]\d)/;
/** 1,050 is a thousand in one country, and one and a bit in another. */
const THOUSAND_OR_NOT = /^\d{1,3},\d{3}$/;

const MARK = /^[\s|*]*[([]?(HH?|LL?|High|Low)[)\]]?(?![\p{L}\d/])/u;
const RANGE_WORDS =
  /^\s*[|,;]?\s*[([]?\s*(?:ref(?:erence)?\.?(?:\s*(?:range|interval))?|normal range|range)?\s*[:=]?\s*[([]?\s*/i;
const FROM_TO = /^(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)(?![\d/]|[.,]\d|\s?[-–—]\s?\d)/;
const ABOVE_OR_BELOW = /^([<>≤≥])\s*(\d+(?:[.,]\d+)?)(?![\d/]|[.,]\d)/;
const DATE = /^\s*[|,(]?\s*\d{1,4}([/.-])\d{1,2}\1\d{1,4}/;
/** "100 mg/dL or less" is a goal. */
const GOAL = /^\W*(?:or|to|goal|target|less|max|optimal|desirable|daily|per|once|twice)\b/i;

type Range = { low: number; high: number };
type Rest = { text: string };

const toNumber = (text: string): number => Number(text.replace(",", "."));

/** Takes the pattern off the front of what is left, if it is there. */
function take(rest: Rest, pattern: RegExp): RegExpExecArray | null {
  const match = pattern.exec(rest.text);
  if (match) rest.text = rest.text.slice(match[0].length);
  return match;
}

function takeRange(rest: Rest): Range | null {
  const start = rest.text;
  take(rest, RANGE_WORDS);
  const fromTo = take(rest, FROM_TO);
  if (fromTo) {
    const range = { low: toNumber(fromTo[1] ?? ""), high: toNumber(fromTo[2] ?? "") };
    return range.low < range.high ? range : null;
  }
  const limit = take(rest, ABOVE_OR_BELOW);
  if (limit) {
    const value = toNumber(limit[2] ?? "");
    return /[<≤]/.test(limit[1] ?? "")
      ? { low: -Infinity, high: value }
      : { low: value, high: Infinity };
  }
  rest.text = start;
  return null;
}

/**
 * Is the range the normal one, for this unit? Not if another unit, another range or a
 * word such as "borderline" follows.
 */
function belongs(after: string, unitPattern: RegExp, unit: string | undefined): boolean {
  const rest: Rest = { text: after };
  const unitOfRange = take(rest, unitPattern)?.[1];
  if (unit && unitOfRange && !same(unit, unitOfRange)) return false;
  take(rest, MARK);
  return !/^[\s|,;:)\]*]*[\p{L}\d%<>≤≥]/u.test(rest.text);
}

function flagOf(value: number, range: Range, mark: string): ExtractedAnalyte["flag"] {
  const flag = value > range.high ? "high" : value < range.low ? "low" : "normal";
  // The document's own mark must not say something else.
  const marked = mark && (/^h/i.test(mark) ? "high" : "low");
  return marked && marked !== flag ? null : flag;
}

/** `text` is what follows the name, up to the next name or the end of the line. */
function readValue(test: Test, text: string): ExtractedAnalyte | null {
  const rest: Rest = { text };
  const unitPattern = UNITS.get(test);
  if (!unitPattern) return null;

  take(rest, BETWEEN);
  const unitBefore = take(rest, unitPattern)?.[1];
  if (unitBefore) take(rest, BETWEEN);

  const isPressure = test.name === "Blood pressure";
  const match = take(rest, isPressure ? PRESSURE : NUMBER);
  if (!match || THOUSAND_OR_NOT.test(match[1] ?? "")) return null;
  // Otherwise it is a date.
  if (isPressure && !(Number(match[1]) >= 60 && Number(match[1]) > Number(match[2]))) return null;

  // The unit, the mark and the range come in any order: "130 H 0-99 mg/dL".
  let unitAfter: string | undefined;
  let mark = "";
  let range: Range | null = null;
  let isNormalRange = false;
  for (let i = 0; i < 4; i++) {
    unitAfter ??= take(rest, unitPattern)?.[1];
    mark ||= take(rest, MARK)?.[1] ?? "";
    if (!range && !DATE.test(rest.text)) {
      range = takeRange(rest);
      isNormalRange = !!range && belongs(rest.text, unitPattern, unitAfter ?? unitBefore);
    }
  }
  if (unitBefore && unitAfter && !same(unitBefore, unitAfter)) return null;
  const unit = unitAfter ?? unitBefore ?? null;

  if (!unit) {
    if (test.onlyWithUnit) return null;
    // A word here can be a unit that this test does not have, such as "IU".
    if (/^[\s|,;*]*[([]?\s*[\p{L}%µμ/]/u.test(rest.text) && !/^\s*and\s*$/i.test(rest.text)) {
      return null;
    }
  }
  // Another number can be last year's value.
  if (/^\s*[|,;]?\s*\d/.test(rest.text) && !DATE.test(rest.text)) return null;
  if (GOAL.test(rest.text)) return null;
  if (unit && !range && unitPattern.test(rest.text)) return null; // two units
  // A second result in the same unit, with a date or a word before it.
  if (
    unit &&
    [...rest.text.matchAll(/\d(?=(\D.*))/g)].some((digit) => {
      const other = unitPattern.exec(digit[1] ?? "")?.[1];
      return other !== undefined && same(other, unit);
    })
  ) {
    return null;
  }

  const value = isPressure ? `${match[1]}/${match[2]}` : (match[1] ?? "");
  const numericValue = isPressure ? null : toNumber(value);
  return {
    name: test.name,
    value,
    numericValue,
    unit,
    flag:
      unit && range && isNormalRange && numericValue !== null
        ? flagOf(numericValue, range, mark)
        : null,
    confidence: test.confidence,
    matchedPattern: test.names,
  };
}

const same = (a: string, b: string): boolean =>
  a.replace(/\s/g, "").toLowerCase() === b.replace(/\s/g, "").toLowerCase();

/** Is the name at the start of something, and not the end of "goal LDL"? */
function startsHere(before: string): boolean {
  const word = /([\p{L}'%/]+)[\s:(-]*$/u.exec(before);
  if (!word) return true;
  // The unit of the value before it: "sodium 140 mmol/L LDL 130".
  if (/\d\s*[\p{L}%/]+\s*$/u.test(before)) return true;
  return BEFORE.has((word[1] ?? "").toLowerCase());
}

export function extractAnalytes(text: string): ExtractedAnalyte[] {
  const found = new Map<string, ExtractedAnalyte | null>();
  for (const wide of text.split(/[\r\n]+/)) {
    // Long gaps would make the patterns below slow.
    const line = wide.replace(/\s+/g, " ");
    const names = [...line.matchAll(NAMES)];
    names.forEach((match, i) => {
      const test = TESTS.find((_, group) => match[group + 1] !== undefined);
      if (!test) return;
      const end = match.index + match[0].length;
      const previous = names[i - 1];
      const from = previous ? previous.index + previous[0].length : 0;
      if (NOT_A_RESULT.test(line.slice(0, match.index))) return;
      const before = line.slice(from, match.index);
      // In "LDL HDL 130" the value can be that of either.
      if ((previous && !/\d/.test(before)) || !startsHere(before)) return;
      const value = readValue(test, line.slice(end, names[i + 1]?.index));
      if (!value) return;
      const other = found.get(test.name);
      if (other === undefined) found.set(test.name, value);
      // Two results: nobody knows here which one is the latest.
      else if (other?.value !== value.value || other.unit !== value.unit) {
        found.set(test.name, null);
      }
    });
  }
  const order = TESTS.map((test) => test.name);
  return [...found.values()]
    .filter((value) => value !== null)
    .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}
