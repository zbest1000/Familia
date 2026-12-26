// Whether two dosages, or the words and the coded amount of one, say the same.

import { cleanText } from "./elements.js";

import type { Dosage } from "fhir/r4";

const UNIT_NAMES = new Map(
  Object.entries({
    mg: ["mg", "milligram"],
    mcg: ["mcg", "µg", "ug", "microgram"],
    ng: ["ng", "nanogram"],
    g: ["g", "gm", "gram"],
    kg: ["kg", "kilogram"],
    ml: ["ml", "cc", "milliliter", "millilitre"],
    l: ["l", "liter", "litre"],
    unit: ["unit", "u"],
    iu: ["iu"],
    meq: ["meq"],
    mmol: ["mmol"],
  }).flatMap(([unit, names]) => names.map((name) => [name, unit] as const)),
);

/** One spelling for each unit. `isMeasure` is false for "tablet" and the like. */
function readUnit(unit: string): { name: string; isMeasure: boolean } {
  const word = unit
    .toLowerCase()
    .replaceAll("μ", "µ") // Greek mu to the micro sign.
    .replace(/[^\p{L}]+/gu, "")
    .replace(/(?<=\p{L}{2})s$/u, "");
  const known = UNIT_NAMES.get(word);
  return { name: known ?? word, isMeasure: known !== undefined };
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
      const text = comparableText(other);
      return (
        (amounts === "" || amounts === amountsIn(dosage)) &&
        (text === "" || text === comparableText(dosage) || restatesAmount(text, dosage))
      );
    })
  );
}

function amountsIn(dosage: Dosage | undefined): string {
  const amounts = (dosage?.doseAndRate ?? []).flatMap(({ doseQuantity: q }) =>
    q ? [[q.value, q.comparator, q.unit ?? q.code, q.system, q.code]] : [],
  );
  return amounts.length > 0 ? JSON.stringify(amounts) : "";
}

// Punctuation stays: "1-2 tablets" is not "1/2 tablets".
function comparableText(dosage: Dosage | undefined): string {
  return (cleanText(dosage?.text) ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whether the text says the coded amount and nothing else: "10 mg" or "Take 10mg." */
function restatesAmount(text: string, dosage: Dosage): boolean {
  const amounts = dosage.doseAndRate ?? [];
  const quantity = amounts[0]?.doseQuantity;
  if (amounts.length !== 1 || quantity?.value === undefined || quantity.comparator) return false;
  const units = [quantity.unit, quantity.code].filter((unit) => unit !== undefined);
  if (new Set(units.map((unit) => readUnit(unit).name)).size !== 1) return false;
  const said = text
    .replace(/^take /, "")
    .replace(/\.$/, "")
    .replaceAll(" ", "");
  return units.some(
    (unit) => said === `${quantity.value}${unit}`.toLowerCase().replaceAll(" ", ""),
  );
}

/**
 * Whether the text gives an amount other than the coded one: "20 mg total"
 * beside 10 mg. A number of tablets beside milligrams cannot be compared.
 */
export function contradictsAmount({ text, doseAndRate }: Dosage): boolean {
  const { value, unit, code } = doseAndRate?.[0]?.doseQuantity ?? {};
  const ourUnit = readUnit(unit ?? code ?? "");
  if (value === undefined || !ourUnit.name) return false;
  // Every other part is a number, and the part after it starts with its unit.
  const parts = (text ?? "").toLowerCase().split(/([\d.,]+)/);
  return parts.some((part, i) => {
    if (i % 2 === 0) return false;
    const [word = ""] = (parts.at(i + 1) ?? "").replace(/^[\s-]+/, "").split(/[^\p{L}]+/u);
    const theirUnit = readUnit(word);
    const isComparable =
      theirUnit.name === ourUnit.name || (theirUnit.isMeasure && ourUnit.isMeasure);
    return isComparable && (theirUnit.name !== ourUnit.name || readNumber(part) !== value);
  });
}

/** "1,000" is a thousand and "2,5" is two and a half. */
function readNumber(text: string): number {
  const digits = text.replace(/[.,]$/, "");
  return Number(digits.replace(/,(?=\d{3}(?!\d))/g, "").replace(",", "."));
}
