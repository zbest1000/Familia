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
  const letters = unit
    .replace(/[µμ]/g, "u") // The micro sign and the Greek letter.
    .replace(/\(s\)/i, "")
    .replace(/^[[{]/, "")
    .replace(/\.$/, "")
    .replace(/[\]}]$/, "");
  const hasOnlyLetters = letters !== "" && letters.replace(/\p{L}+/gu, "") === "";
  if (!hasOnlyLetters) return { name: unit, kind: unit, size: 1, isMeasure: false };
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

/**
 * Whether the text can only be read as another amount than the coded one: "10 mg" beside
 * 20 mg or 10 g. False if we can't read all of it, or can't compare the two, such as
 * tablets with milligrams. `contradictsDose` asks a person about those, but a person who
 * wrote both must not be refused for them.
 */
export function statesOtherDose(text: string, value: number, unit: string): boolean {
  const coded = { value, unit: readUnit(unit) };
  const tokens = toTokens(text);
  return tokens.some((_, i) => {
    const { value: written, unit: word } = readAmount(tokens.slice(i));
    const amount = { value: written, unit: readUnit(word) };
    // A number alone can only be meant in the coded unit.
    if (word === "") amount.unit = coded.unit;
    const isOther = amount.unit.kind === coded.unit.kind && !isSameAmount(amount, coded);
    return (
      isOther &&
      !Number.isNaN(written) &&
      Boolean(readDosage(text, { value: written, unit: word }, "any")?.includes("amount"))
    );
  });
}

const NUMBER_WORDS = "one two three four five six seven eight nine ten".split(" ");
const ARTICLES = ["a", "an"];
const HALVES = ["half", "½", "1/2"];
const DAYPART = "morning|afternoon|evening";
const MEAL = "breakfast|lunch|dinner";

type Part =
  | "verb"
  | "frequency"
  | "time"
  | "duration"
  | "food"
  | "drink"
  | "need"
  | "amount"
  | "route";

/**
 * Every phrase that may stand beside the amount, with the parts of a dosage it gives.
 * A text may give each part once, because two times or two frequencies can mean two
 * doses. "Nightly" gives both, and so does any frequency other than once a day, so a
 * time beside it asks. Before adding a phrase, ask whether it can change how much is
 * taken: "per hour", "a day" and "as directed" can.
 */
const PHRASES = (
  [
    [["verb"], "take|give|use"],
    [["frequency"], "daily"],
    [["frequency"], "once daily"],
    [["frequency"], "once a|per|each|every day"],
    [["frequency"], "every|each day"],
    [["frequency", "time"], "weekly|bid|tid|qid|nightly"],
    [["frequency", "time"], "once weekly"],
    [["frequency", "time"], "twice daily|weekly"],
    [["frequency", "time"], "once|twice a|per|each|every week|month"],
    [["frequency", "time"], "twice a|per|each|every day"],
    [["frequency", "time"], "COUNT time|times daily|weekly"],
    [["frequency", "time"], "COUNT time|times a|per|each|every day|week|month"],
    [["frequency", "time"], "every|each week|month"],
    [["frequency", "time"], "every|q COUNT h|hr|hrs|hour|hours|day|days|week|weeks|month|months"],
    [["frequency", "time"], "every|q COUNT -|–|to COUNT h|hr|hrs|hour|hours"],
    [["frequency", "time"], `every|each ${DAYPART}|night`],
    [["frequency", "time"], "once at bedtime|night|noon"],
    [["time"], `in the ${DAYPART}`],
    [["time"], "at bedtime|night|noon"],
    [["time"], "at HOUR am|pm"],
    [["time"], "at CLOCK"],
    [["time"], "at CLOCK am|pm"],
    [["time"], `with|before|after ${MEAL}`],
    [["duration"], "for COUNT day|days|week|weeks|month|months"],
    [["food"], "with|before|after food|meals"],
    [["drink"], "with water"],
    [["need"], "prn"],
    [["need"], "as|if|when needed"],
  ] satisfies Array<[Part[], string]>
).map(([parts, phrase]) => ({ parts, words: phrase.split(" ").map((word) => word.split("|")) }));

type Found = { parts: Part[]; length: number };

function isWord(token: string, allowed: string[]): boolean {
  const [first] = allowed;
  if (first === "COUNT") return isWithin(token, 1, 99) || NUMBER_WORDS.includes(token);
  if (first === "HOUR") return isWithin(token, 1, 12);
  if (first === "CLOCK") return isClock(token);
  return allowed.includes(token);
}

/** Whether the text is a whole number in this range, without a zero before it. */
function isWithin(text: string, min: number, max: number): boolean {
  const number = Number(text);
  return Number.isInteger(number) && String(number) === text && number >= min && number <= max;
}

/** "8:30", "08:30" and "23:59". */
function isClock(text: string): boolean {
  const [hour = "", minute = "", ...rest] = text.split(":");
  const withoutZero = (part: string) =>
    part.length === 2 && part.startsWith("0") ? part.slice(1) : part;
  return (
    rest.length === 0 &&
    minute.length === 2 &&
    isWithin(withoutZero(hour), 0, 23) &&
    isWithin(withoutZero(minute), 0, 59)
  );
}

/**
 * Words, numbers, "8:30" and "1/2", and every other sign on its own. A number that
 * starts with its decimal sign (".5") falls apart into signs that no phrase holds.
 */
function toTokens(text: string | undefined): string[] {
  const tokens = (cleanText(text) ?? "").matchAll(
    /1\/2(?![\d/])|\d+:\d+|\d+(?:[.,]\d+)*|\p{L}+(?:\.\p{L}+)*(?:\([sS]\))?|[.,]\d|\S/gu,
  );
  return [...tokens].map(([token]) => {
    const isWord = token.replace(/^\p{L}/u, "") !== token;
    // "P.o." and "tablet(s)".
    return isWord ? token.replaceAll(".", "").replace(/\(s\)$/i, "s") : token;
  });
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
  route: Dosage["route"] | "any",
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
    if (!longest || longest.parts.some((part) => parts.includes(part))) return undefined;
    parts.push(...longest.parts);
    at += longest.length;
  }
  return parts;
}

function findPhrases(tokens: string[]): Found[] {
  return PHRASES.filter(({ words }) =>
    words.every((allowed, i) => isWord(tokens.at(i) ?? "", allowed)),
  ).map(({ parts, words }) => ({ parts, length: words.length }));
}

function findRoute(tokens: string[], route: Dosage["route"] | "any"): Found[] {
  const read = readRoute(tokens);
  if (read)
    return route === "any" || allowsRoute(route, read.route)
      ? [{ parts: ["route"], length: read.length }]
      : [];
  return tokens[0] === "inject" && (route === "any" || allowsInjection(route))
    ? [{ parts: ["verb"], length: 1 }]
    : [];
}

type Amount = { value: number; unit: Unit };

function isSameAmount(one: Amount, other: Amount): boolean {
  const [a, b] = [one.value * one.unit.size, other.value * other.unit.size];
  return one.unit.kind === other.unit.kind && Math.abs(a - b) <= Math.abs(b) * 1e-9;
}

/** The amount that the tokens start with. The value is NaN if they start with none. */
function readAmount(tokens: string[]): { value: number; unit: string; length: number } {
  const [first = "", second = "", third = ""] = tokens
    .slice(0, 3)
    .map((token) => token.toLowerCase());
  let length = 1;
  if (HALVES.includes(first)) {
    if (ARTICLES.includes(second)) length = 2;
    if (second === "of" && ARTICLES.includes(third)) length = 3;
  } else if (second === "-") {
    length = 2; // "10-mg".
  }
  return { value: readNumber(first), unit: tokens.at(length) ?? "", length: length + 1 };
}

/** The coded amount, if the tokens start with it: "10 mg", "a tablet", "half of a tablet". */
function findDose(tokens: string[], quantity: Quantity): Found[] {
  if (quantity.value === undefined || quantity.comparator || isUnitUnclear(quantity)) return [];
  const { value, unit, length } = readAmount(tokens);
  const ours = readUnit(quantity.unit ?? quantity.code ?? "");
  const isSame = isSameAmount(
    { value, unit: readUnit(unit) },
    { value: quantity.value, unit: ours },
  );
  if (!isSame) return [];
  // "10 mg tablet" is one tablet. "10 mg tablets" may be more.
  const isOneOfThem =
    ours.isMeasure && ["tablet", "capsule"].includes(tokens.at(length)?.toLowerCase() ?? "");
  return [{ parts: ["amount"], length: length + (isOneOfThem ? 1 : 0) }];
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
  const [whole = "", decimals = "0", ...rest] = text.split(".");
  const groups = whole.split(",");
  if (hasThousands(groups) && isDigits(decimals) && rest.length === 0) {
    return Number(`${groups.join("")}.${decimals}`);
  }
  return readPlainNumber(text.replace(",", "."));
}

const isDigits = (text: string) => text !== "" && [...text].every((c) => c >= "0" && c <= "9");

/** "1,000" and "1,000,000", but not "10,0000" or "0,500". */
function hasThousands([first = "", ...others]: string[]): boolean {
  return (
    others.length > 0 &&
    isDigits(first) &&
    first.length <= 3 &&
    !first.startsWith("0") &&
    others.every((group) => isDigits(group) && group.length === 3)
  );
}

function readPlainNumber(text: string): number {
  const [whole = "", decimals = "0", ...rest] = text.split(".");
  const isPlain =
    whole === "0" || (isDigits(whole) && !whole.startsWith("0") && decimals.length <= 2);
  return isPlain && isDigits(decimals) && rest.length === 0 ? Number(text) : NaN;
}
