// Whether two dosages, or the words and the coded amount of one, say the same.
//
// Quiet needs a positive match: every amount in the words must be the coded dose
// or part of a plain frequency. Whatever we cannot read as agreeing, asks.

import { cleanText } from "./elements.js";

import type { Dosage, Quantity } from "fhir/r4";

/** Units we can convert: how much one is of the first unit of its kind. */
const MEASURES: Array<[kind: string, size: number, names: string[]]> = [
  ["mg", 1, ["mg", "milligram"]],
  ["mg", 1e6, ["kg", "kilogram"]],
  ["mg", 1e3, ["g", "gm", "gram"]],
  ["mg", 1e-3, ["mcg", "ug", "microgram"]],
  ["mg", 1e-6, ["ng", "nanogram"]],
  ["ml", 1, ["ml", "cc", "milliliter", "millilitre"]],
  ["ml", 1e3, ["l", "liter", "litre"]],
  ["unit", 1, ["unit", "u"]],
  ["iu", 1, ["iu"]],
  ["meq", 1, ["meq"]],
  ["mmol", 1, ["mmol"]],
];

/** Things that are counted, each with its other names. */
const FORMS = [
  ["tablet", "tab", "tbl"],
  ["capsule", "cap"],
  ["puff"],
  ["drop", "drp", "gtt"],
  ["spray", "spry"],
  ["suppository", "supp"],
  ["teaspoon", "tsp"],
  ["tablespoon", "tbsp"],
  ...["pill", "patch", "sachet", "packet", "lozenge", "vial", "ampoule", "syringe", "pen"].map(
    (name) => [name],
  ),
];

type Unit = { name: string; kind: string; size: number; type: "measure" | "form" | "other" };

function readUnit(unit: string): Unit {
  const word = unit
    .toLowerCase()
    .replace(/[µμ]/g, "u") // The micro sign and the Greek letter.
    .replace(/[^\p{L}]+/gu, "")
    .replace(/(?<=\p{L}{2})s$/u, "");
  const measure = MEASURES.find(([, , names]) => names.includes(word));
  if (measure) {
    const [kind, size, [name = word]] = measure;
    return { name, kind, size, type: "measure" };
  }
  const form = FORMS.find((names) => names.includes(word))?.[0];
  return { name: form ?? word, kind: form ?? word, size: 1, type: form ? "form" : "other" };
}

/** Whether a dose has a unit and a code that we cannot read as the same. */
export function isUnitUnclear({ unit, code }: Quantity): boolean {
  if (unit === undefined || code === undefined || unit === code) return false;
  const [a, b] = [readUnit(unit), readUnit(code)];
  return a.name !== b.name || a.name === "";
}

/** A text counts, because the user sees it. */
export function hasDose({ text, doseAndRate }: Dosage): boolean {
  if (cleanText(text)) return true;
  return (doseAndRate ?? []).some(
    ({ doseQuantity, doseRange, rateQuantity, rateRange, rateRatio }) =>
      doseQuantity?.value !== undefined ||
      [doseRange, rateQuantity, rateRange, rateRatio].some((amount) => amount !== undefined),
  );
}

// Strict on purpose: when in doubt, the doses differ and a person is asked.
// Ranges and rates always need a review, so they are not compared.
export function isSameDose(ours: Dosage[], theirs: Dosage[]): boolean {
  return (
    ours.length === theirs.length &&
    ours.every((dosage, i) => {
      const other = theirs.at(i);
      const amounts = amountsIn(other);
      return (amounts === "" || amounts === amountsIn(dosage)) && isSameText(dosage, other?.text);
    })
  );
}

function amountsIn(dosage: Dosage | undefined): string {
  const amounts = (dosage?.doseAndRate ?? []).flatMap(({ doseQuantity: q }) =>
    q ? [[q.value, q.comparator, q.unit ?? q.code, q.system, q.code]] : [],
  );
  return amounts.length > 0 ? JSON.stringify(amounts) : "";
}

/** Whether a prescription's text says no more than our text, or than our coded dose. */
function isSameText(ours: Dosage, theirs: string | undefined): boolean {
  const [ourText, text] = [toPlainText(ours.text), toPlainText(theirs)];
  if (text === "" || text === ourText) return true;
  const quantity = onlyQuantity(ours);
  if (!quantity) return false;
  // Beside another text, only the bare amount says nothing new.
  const isBareAmount = withoutDose(text, quantity).replace(/^take|[\s,.]/g, "") === "";
  return isBareAmount || (ourText === "" && agreesWithDose(text, quantity));
}

function onlyQuantity({ doseAndRate }: Dosage): Quantity | undefined {
  return doseAndRate?.length === 1 ? doseAndRate[0]?.doseQuantity : undefined;
}

/** Whether the text gives an amount that we cannot read as the coded dose. */
export function contradictsAmount({ text, doseAndRate }: Dosage): boolean {
  const quantity = doseAndRate?.[0]?.doseQuantity;
  return quantity?.value !== undefined && !agreesWithDose(toPlainText(text), quantity);
}

const NUMBER_WORDS = "one two three four five six seven eight nine ten".split(" ");
const COUNT = `(?:\\d+|${NUMBER_WORDS.join("|")})`;
const START = "(?<![\\p{L}\\p{N}.,/–—-])";
const END = "(?![\\p{L}\\p{N}/]|[.,:–—-]\\p{N})";
const PERIOD = "(?:minute|min|hour|hr|h|day|week|month)";

/** A number, "half" or "a", and the word after it. */
const AMOUNT = new RegExp(
  `${START}([\\d.,]*\\d|${NUMBER_WORDS.join("|")}|half(?: an?| of an?)?|an?)[ -]?([\\p{L}]+)(?:\\(s\\))?`,
  "gu",
);

/** "Twice daily", "every 8 hours", "for 7 days" and "at 8 am". */
const FREQUENCY = new RegExp(
  `${START}(?:` +
    [
      `(?:once|twice|${COUNT} times?) (?:daily|(?:an?|per|each|every) ${PERIOD})`,
      `(?:every|per|an?) (?:${COUNT} )?${PERIOD}s?`,
      "q ?\\d+ ?h",
      `for ${COUNT} (?:day|week|month)s?`,
      "at \\d{1,2}(?::\\d\\d)? ?(?:am|pm|a\\.m\\.|p\\.m\\.)",
    ].join("|") +
    `)${END}`,
  "gu",
);

/** Words for an amount that `AMOUNT` does not read. */
const AMOUNT_WORDS = new Set(
  (
    "zero eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty " +
    "thirty forty fifty sixty seventy eighty ninety hundred thousand million half halves third " +
    "thirds quarter quarters second ii iii x once twice thrice times double triple dozen couple " +
    "pair few several multiple some many both another additional extra repeat plus minus up max " +
    "maximum min minimum total least most more less increase decrease reduce taper titrate per"
  ).split(" "),
);

/** Lower case, with one space between words and "half" for a half. */
function toPlainText(text: string | undefined): string {
  return (cleanText(text) ?? "")
    .toLowerCase()
    .replace(/½|(?<![\d.,/])1\/2(?![\d/])/g, " half ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The text without every amount that is the coded dose. */
function withoutDose(text: string, quantity: Quantity): string {
  if (quantity.value === undefined || quantity.comparator || isUnitUnclear(quantity)) return text;
  const { value } = quantity;
  const ours = readUnit(quantity.unit ?? quantity.code ?? "");
  return text.replace(AMOUNT, (found: string, number: string, word: string) => {
    const theirs = readUnit(word);
    const isArticle = ["a", "an"].includes(number);
    // "A day" and "a glass" are not amounts.
    if (isArticle && theirs.type !== "form" && theirs.kind !== ours.kind) return found;
    const [a, b] = [readNumber(number) * theirs.size, value * ours.size];
    const isSame = theirs.kind === ours.kind && Math.abs(a - b) <= Math.abs(b) * 1e-9;
    if (isSame) return " , ";
    return isArticle ? ` 1 ${word}` : found;
  });
}

function agreesWithDose(text: string, quantity: Quantity): boolean {
  const rest = withoutDose(text, quantity).replace(FREQUENCY, " , ");
  // A number or a sign that is left over.
  if (rest.search(/[\p{N}/×*+~<>≤≥=%]|\(s\)/u) >= 0) return false;
  const ours = readUnit(quantity.unit ?? quantity.code ?? "");
  return rest.split(/[^\p{L}]+/u).every((word) => {
    if (AMOUNT_WORDS.has(word) || NUMBER_WORDS.includes(word)) return false;
    const { type, name } = readUnit(word);
    // "10 mg tablet" is one tablet. "10 mg tablets" may be more.
    const isOneOfThem = ours.type === "measure" && word === name;
    return type === "other" || (type === "form" && isOneOfThem);
  });
}

/** "1,000" is a thousand and "2,5" is two and a half. NaN if we cannot read it. */
function readNumber(text: string): number {
  if (text.startsWith("half")) return 0.5;
  if (["a", "an"].includes(text)) return 1;
  if (NUMBER_WORDS.includes(text)) return NUMBER_WORDS.indexOf(text) + 1;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replaceAll(",", ""));
  return /^\d*[.,]?\d+$/.test(text) ? Number(text.replace(",", ".")) : NaN;
}
