// Whether two dosages, or the words and the coded amount of one, say the same.
//
// Quiet needs a positive match: every word must be part of the coded amount or of
// a phrase on the lists below. Any other word, number or sign asks.

import { cleanText, isTooLong } from "./elements.js";
import { allowsInjection, allowsRoute, readRoute } from "./route.js";

import type { Dosage, Quantity } from "fhir/r4";

/**
 * Units we can convert: how much one is of the first unit of its kind, every
 * spelling that is safe, and the full names, which are read in any letter case.
 * Case matters for the short ones: "mU" is a thousandth of a unit and "MU" a million,
 * and in UCUM "Mg" is a tonne and "G" a gauss. A spelling that is not here is a unit
 * of its own.
 */
const MEASURES: Array<[kind: string, size: number, spellings: string[], names: string[]]> = [
  ["mg", 1, ["mg", "MG"], ["milligram"]],
  ["mg", 1e6, ["kg", "Kg", "KG"], ["kilogram"]],
  ["mg", 1e3, ["g", "gm", "GM"], ["gram"]],
  ["mg", 1e-3, ["mcg", "Mcg", "MCG", "ug", "UG"], ["microgram"]],
  ["mg", 1e-6, ["ng", "NG"], ["nanogram"]],
  ["ml", 1, ["mL", "ml", "ML", "cc", "CC"], ["milliliter", "millilitre"]],
  ["ml", 1e3, ["L", "l"], ["liter", "litre"]],
  ["unit", 1, ["U", "u"], ["unit"]],
  ["iu", 1, ["IU", "iU", "iu"], []],
  ["meq", 1, ["mEq", "meq", "MEQ"], []],
  ["mmol", 1, ["mmol", "MMOL"], []],
];

/** Things that are counted, with their other names, in any letter case. */
const FORMS = [
  ["tablet", "tab", "tbl"],
  ["capsule", "cap"],
  ["drop", "drp", "gtt"],
  ["spray", "spry"],
  ["suppository", "supp"],
  ["teaspoon", "tsp"],
  ["tablespoon", "tbsp"],
  ..."puff pill patch sachet packet lozenge vial ampoule syringe pen".split(" ").map((n) => [n]),
];

type Unit = { name: string; kind: string; size: number; isMeasure: boolean };

function readUnit(unit: string): Unit {
  // One word, also as UCUM writes it: "[iU]" and "{tablet}". With a digit, a power
  // or a second unit it is only the same as itself.
  const letters = /^[[{]?(\p{L}+)[\]}]?\.?$/u.exec(
    unit.replace(/[µμ]/g, "u").replace(/\(s\)/i, ""), // The micro sign and the Greek letter.
  )?.[1];
  if (!letters) return { name: unit, kind: unit, size: 1, isMeasure: false };
  const word = letters.replace(/(?<=\p{L}{2})s$/iu, "");
  const anyCase = word.toLowerCase();
  const measure = MEASURES.find(
    ([, , spellings, names]) => spellings.includes(word) || names.includes(anyCase),
  );
  if (measure) {
    const [kind, size, [name = word]] = measure;
    return { name, kind, size, isMeasure: true };
  }
  const name = FORMS.find((names) => names.includes(anyCase))?.[0] ?? word;
  return { name, kind: name, size: 1, isMeasure: false };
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
  if (isTooLong(ours.text) || isTooLong(theirs)) return false;
  const [ourWords, words] = [toTokens(ours.text), toTokens(theirs)];
  if (words.length === 0) return true;
  const isSame = (word: string, i: number) => isSameToken(word, ourWords.at(i) ?? "");
  if (words.length === ourWords.length && words.every(isSame)) return true;
  const quantity = onlyQuantity(ours);
  const parts = quantity && readDosage(theirs, quantity, ours.route);
  if (!parts) return false;
  // Beside another text, only the bare amount says nothing new.
  return ourWords.length === 0 || parts.every((part) => part === "amount" || part === "verb");
}

function onlyQuantity({ doseAndRate }: Dosage): Quantity | undefined {
  return doseAndRate?.length === 1 ? doseAndRate[0]?.doseQuantity : undefined;
}

/** Whether the text says anything that we cannot read as the coded dose and route. */
export function contradictsDose({ text, doseAndRate, route }: Dosage): boolean {
  const quantity = doseAndRate?.[0]?.doseQuantity;
  return quantity?.value !== undefined && !readDosage(text, quantity, route);
}

const NUMBER_WORDS = "one two three four five six seven eight nine ten".split(" ");
const ARTICLES = ["a", "an"];
const HALVES = ["half", "½", "1/2"];
const DAYPART = "morning|afternoon|evening";
const MEAL = "breakfast|lunch|dinner";

/**
 * Every phrase that may stand beside the amount. A text may hold one of each kind,
 * because two times or two frequencies can mean two doses. Before adding one, ask
 * whether it can change how much is taken: "per hour", "a day" and "as directed" can.
 */
const PHRASES = (
  [
    ["verb", "take|give|use"],
    ["frequency", "daily|weekly|bid|tid|qid"],
    ["frequency", "once|twice daily|weekly"],
    ["frequency", "once|twice a|per|each|every day|week|month"],
    ["frequency", "COUNT time|times daily|weekly"],
    ["frequency", "COUNT time|times a|per|each|every day|week|month"],
    ["frequency", "every|each day|week|month"],
    ["frequency", "every|q COUNT h|hr|hrs|hour|hours|day|days|week|weeks|month|months"],
    ["frequency", "every|q COUNT -|–|to COUNT h|hr|hrs|hour|hours"],
    ["time", `in the ${DAYPART}`],
    ["time", `every|each ${DAYPART}|night`],
    ["time", "nightly"],
    ["time", "at bedtime|night|noon"],
    ["time", "once at bedtime|night|noon"],
    ["time", "at HOUR am|pm"],
    ["time", "at CLOCK"],
    ["time", "at CLOCK am|pm"],
    ["time", `with|before|after ${MEAL}`],
    ["duration", "for COUNT day|days|week|weeks|month|months"],
    ["food", "with|before|after food|meals"],
    ["drink", "with water"],
    ["need", "prn"],
    ["need", "as|if|when needed"],
  ] as const
).map(([kind, phrase]) => ({ kind, words: phrase.split(" ").map((word) => word.split("|")) }));

type Part = (typeof PHRASES)[number]["kind"] | "amount" | "route";
type Found = { part: Part; length: number };

function isWord(token: string, allowed: string[]): boolean {
  const [first] = allowed;
  if (first === "COUNT") return /^[1-9]\d?$/.test(token) || NUMBER_WORDS.includes(token);
  if (first === "HOUR") return /^([1-9]|1[0-2])$/.test(token);
  if (first === "CLOCK") return /^([01]?\d|2[0-3]):[0-5]\d$/.test(token);
  return allowed.includes(token);
}

/**
 * Words, numbers, "8:30" and "1/2", and every other sign on its own. A number that
 * starts with its decimal sign (".5") falls apart into signs that no phrase holds.
 */
function toTokens(text: string | undefined): string[] {
  const tokens = (cleanText(text) ?? "").matchAll(
    /1\/2(?![\d/])|\d+:\d+|\d+(?:[.,]\d+)*|\p{L}+(?:\.\p{L}+)*(?:\([sS]\))?|[.,]\d|\S/gu,
  );
  return [...tokens].map(([token]) =>
    // "P.o." and "tablet(s)".
    /^\p{L}/u.test(token) ? token.replaceAll(".", "").replace(/\(s\)$/i, "s") : token,
  );
}

/** Another letter case is the same only in a unit that we know or a word on our lists. */
function isSameToken(one: string, other: string): boolean {
  const word = one.toLowerCase();
  if (one === other || word !== other.toLowerCase()) return one === other;
  return (
    readUnit(one).name === readUnit(other).name ||
    [...NUMBER_WORDS, ...ARTICLES, ...HALVES].includes(word) ||
    PHRASES.some(({ words }) => words.some((allowed) => allowed.includes(word))) ||
    readRoute([word]) !== undefined
  );
}

/**
 * The parts that the whole text is made of, each at most once. Undefined if
 * anything is left over, or if an amount or a route is not the coded one.
 */
function readDosage(
  text: string | undefined,
  quantity: Quantity,
  route: Dosage["route"],
): Part[] | undefined {
  if (isTooLong(text)) return undefined;
  const tokens = toTokens(text);
  const parts: Part[] = [];
  let at = 0;
  while (at < tokens.length) {
    const rest = tokens.slice(at);
    if ([",", ".", ";"].includes(rest[0] ?? "")) {
      at += 1;
      continue;
    }
    const words = rest.map((token) => token.toLowerCase());
    // Only the unit needs its letter case.
    const found = [...findPhrases(words), ...findDose(rest, quantity), ...findRoute(words, route)];
    const [longest] = found.sort((a, b) => b.length - a.length);
    if (!longest || parts.includes(longest.part)) return undefined;
    parts.push(longest.part);
    at += longest.length;
  }
  return parts;
}

function findPhrases(tokens: string[]): Found[] {
  return PHRASES.filter(({ words }) =>
    words.every((allowed, i) => isWord(tokens.at(i) ?? "", allowed)),
  ).map(({ kind, words }) => ({ part: kind, length: words.length }));
}

function findRoute(tokens: string[], route: Dosage["route"]): Found[] {
  const read = readRoute(tokens);
  if (read) return allowsRoute(route, read.route) ? [{ part: "route", length: read.length }] : [];
  return tokens[0] === "inject" && allowsInjection(route) ? [{ part: "verb", length: 1 }] : [];
}

/** The coded amount, if the tokens start with it: "10 mg", "a tablet", "half of a tablet". */
function findDose(tokens: string[], quantity: Quantity): Found[] {
  if (quantity.value === undefined || quantity.comparator || isUnitUnclear(quantity)) return [];
  const words = tokens.slice(0, 5).map((token) => token.toLowerCase());
  const [first = "", second = "", third = ""] = words;
  let length = 1;
  if (HALVES.includes(first)) {
    if (ARTICLES.includes(second)) length = 2;
    if (second === "of" && ARTICLES.includes(third)) length = 3;
  } else if (second === "-") {
    length = 2; // "10-mg".
  }
  const ours = readUnit(quantity.unit ?? quantity.code ?? "");
  const theirs = readUnit(tokens.at(length) ?? "");
  const [a, b] = [readNumber(first) * theirs.size, quantity.value * ours.size];
  const isSame = theirs.kind === ours.kind && Math.abs(a - b) <= Math.abs(b) * 1e-9;
  if (!isSame) return [];
  // "10 mg tablet" is one tablet. "10 mg tablets" may be more.
  const isOneOfThem = ours.isMeasure && ["tablet", "capsule"].includes(words.at(length + 1) ?? "");
  return [{ part: "amount", length: length + (isOneOfThem ? 2 : 1) }];
}

/**
 * "1,000" is a thousand and "2,5" is two and a half. NaN if we cannot read it, or
 * can read it in two ways: "5.000" is five or five thousand. After a whole number
 * other than zero, three or more digits are a group or a mistake: "10,0000".
 */
function readNumber(text: string): number {
  if (HALVES.includes(text)) return 0.5;
  if (ARTICLES.includes(text)) return 1;
  if (NUMBER_WORDS.includes(text)) return NUMBER_WORDS.indexOf(text) + 1;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replaceAll(",", ""));
  return /^(0([.,]\d+)?|[1-9]\d*([.,]\d{1,2})?)$/.test(text) ? Number(text.replace(",", ".")) : NaN;
}
