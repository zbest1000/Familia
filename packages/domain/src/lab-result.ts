// One result of a laboratory test, as the report says it. Nothing here says whether a value is
// good: the range and the flag are the lab's own words, and are only repeated.

import {
  Iso8601,
  isUncheckedSource,
  PartialDate,
  RecordSource,
  SensitivityTier,
  Uuid,
} from "./common.js";
import { z } from "./zod.js";

export const LabResultStatus = z.enum([
  "registered",
  "preliminary",
  "final",
  "amended",
  "corrected",
  "cancelled",
  "entered_in_error",
  "unknown",
]);
export type LabResultStatus = z.infer<typeof LabResultStatus>;

export const LabResult = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  name: z.string(),
  // LOINC, if the source gave one: "http://loinc.org".
  codeSystem: z.string().nullable(),
  code: z.string().nullable(),
  status: LabResultStatus,
  // As the report has it: "6.70", "<0.5" or "Negative". Never rewritten. See `quantityOf`.
  value: z.string().nullable(),
  unit: z.string().nullable(),
  /** The same unit in UCUM, if we are sure of it. Goes with `unit`. */
  unitCode: z.string().nullable(),
  referenceRange: z.string().nullable(),
  /** The lab's own mark beside the value, such as "H". */
  flag: z.string().nullable(),
  /** When the sample was taken. */
  takenOn: PartialDate,
  performedBy: z.string().nullable(),
  /** What the report calls the tests that belong together, such as "Lipid panel". */
  panel: z.string().nullable(),
  panelCodeSystem: z.string().nullable(),
  panelCode: z.string().nullable(),
  notes: z.string().nullable(),
  source: RecordSource,
  sensitivity: SensitivityTier.default("standard"),
  sourceSystem: z.string().nullable().optional(),
  sourceRecordId: z.string().nullable().optional(),
  sourceUpdatedAt: Iso8601.nullable().optional(),
  // The FHIR resource exactly as received. Never returned by list endpoints.
  fhirOriginal: z.record(z.string(), z.unknown()).nullable().optional(),
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type LabResult = z.infer<typeof LabResult>;

export type Comparator = "<" | "<=" | ">" | ">=";
export type LabQuantity = { number: number; comparator?: Comparator };

const COMPARATORS = new Map<string, Comparator>([
  ["<", "<"],
  ["<=", "<="],
  ["≤", "<="],
  [">", ">"],
  [">=", ">="],
  ["≥", ">="],
]);

/**
 * The number in a value, only if there is nothing else in it. "6.7 to 7", "2+" and "1:80" have
 * none. "1,234" can be more than a thousand or a little more than one, so it has none either.
 *
 * A dot can also stand between thousands: "250.000" platelets are a quarter of a million in many
 * countries. So a dot with three digits after it is unclear with two or three digits before it, or
 * with two zeros at the end, as in "7.200". "1.234" and "1.015" are read as decimals, as US reports
 * mean them. A number that another system sent has always a decimal point.
 */
export function quantityOf(
  value: string | null,
  source: RecordSource = "manual",
): LabQuantity | null {
  const text = (value ?? "").trim();
  const sign = ["<=", ">=", "<", ">", "≤", "≥"].find((mark) => text.startsWith(mark)) ?? "";
  const written = text.slice(sign.length).trim();
  // Fifteen digits are what a number can hold exactly.
  if (written.length > 16 || !/^[-−]?\d+([.,]\d+)?$/.test(written)) return null;
  if (/^[-−]?[1-9]\d{0,2},\d{3}$/.test(written)) return null;
  const isFromSystem = source === "fhir_import" || source === "fhir_import_pending";
  if (!isFromSystem && /^[-−]?[1-9](\d{1,2}\.\d{3}|\.\d00)$/.test(written)) return null;
  const number = Number(written.replace("−", "-").replace(",", "."));
  const comparator = COMPARATORS.get(sign);
  return comparator ? { number, comparator } : { number };
}

/**
 * Units as labs write them, in lower case, and what UCUM calls them. For these, capital letters
 * change nothing: "MG/DL" is never a million grams. Where they can, see `UNCLEAR_UNITS`.
 */
const UNITS = new Map<string, string>([
  ...["mg/dL", "g/dL", "ug/dL", "ng/dL", "g/L", "mg/L", "ug/L", "ng/L", "mg/mL", "ug/mL"].map(
    (unit): [string, string] => [unit.toLowerCase(), unit],
  ),
  ...["ng/mL", "pg/mL", "mmol/L", "umol/L", "nmol/L", "pmol/L", "mmol/mol", "U/L", "%"].map(
    (unit): [string, string] => [unit.toLowerCase(), unit],
  ),
  ...["fL", "pg", "mg/g", "kU/L", "mL/min"].map((unit): [string, string] => [
    unit.toLowerCase(),
    unit,
  ]),
  ["mcg/dl", "ug/dL"],
  ["mcg/l", "ug/L"],
  ["mcg/ml", "ug/mL"],
  ["meq/l", "meq/L"],
  ["iu/l", "[IU]/L"],
  ["miu/l", "m[IU]/L"],
  ["miu/ml", "m[IU]/mL"],
  ["uiu/ml", "u[IU]/mL"],
  ["mm/h", "mm/h"],
  ["mm/hr", "mm/h"],
  ["10^9/l", "10*9/L"],
  ["10^12/l", "10*12/L"],
  ["10^3/ul", "10*3/uL"],
  ["10e3/ul", "10*3/uL"],
  ["10^6/ul", "10*6/uL"],
  ["10e6/ul", "10*6/uL"],
]);

/**
 * "G/L" is giga per liter where many European labs count blood cells, and grams per liter in a
 * report that has all units in capitals. Nothing in the unit says which.
 */
const UNCLEAR_UNITS = new Set(["G/L", "G/l"]);

/** The code of a unit that somebody typed, or null: never a guess. */
export function ucumOf(unit: string | null | undefined): string | null {
  const typed = (unit ?? "").trim();
  if (UNCLEAR_UNITS.has(typed)) return null;
  const plain = typed
    // Micro, only before the unit that it belongs to: "µ/L" is not units per liter.
    .replace(/[µμ](?=\p{L})/gu, "u")
    .replace(/^[x×]\s?(?=10)/i, "")
    .replace(/^10\*(?=\d)/, "10^")
    .toLowerCase();
  return UNITS.get(plain) ?? null;
}

type Compared = Pick<
  LabResult,
  "id" | "name" | "codeSystem" | "code" | "status" | "value" | "unit" | "unitCode" | "source"
> &
  Pick<LabResult, "takenOn" | "createdAt"> & { sensitivity: string };

const nameKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** By the code if both have one: a lab can use one name for two tests. Else by the name. */
export function isSameTest(a: Compared, b: Compared): boolean {
  if (a.code && b.code && a.codeSystem && b.codeSystem) {
    return a.code === b.code && a.codeSystem === b.codeSystem;
  }
  return nameKey(a.name) === nameKey(b.name);
}

const unitKey = ({ unit, unitCode }: Compared) => unitCode ?? (unit ?? "").trim();
const isOver = ({ status }: Compared) => status === "cancelled" || status === "entered_in_error";
const day = ({ takenOn }: Compared) => (takenOn?.precision === "day" ? takenOn.value : null);

const testCode = ({ code, codeSystem }: Compared) =>
  code && codeSystem ? `${codeSystem}|${code}` : null;

/** The plain number of a result that can be a point in a chart. "Less than 5" can't. */
function pointOf(result: Compared): { id: string; day: string; number: number } | null {
  const [taken, quantity] = [day(result), quantityOf(result.value, result.source)];
  if (!taken || !quantity || quantity.comparator) return null;
  return { id: result.id, day: taken, number: quantity.number };
}

export type LabTrend<T> = {
  /** As the lab writes it. Empty: none of them has one. */
  unit: string;
  /** The oldest first. */
  points: { id: string; day: string; number: number }[];
  /** All results of the test, the newest first, also those that are no points. */
  results: T[];
};

/**
 * How one test went over time, or null without two numbers in the same unit. Nothing is
 * converted. The page of a result without a code has none of those with one if they are of
 * different tests under the same name, such as glucose in blood and in urine. A sensitive result is only in it if `of` is one too: otherwise the page of another
 * one would show it.
 */
export function trendOf<T extends Compared>(of: T, all: T[]): LabTrend<T> | null {
  const named = all
    .filter((one) => isSameTest(of, one) && !isOver(one) && !isUncheckedSource(one.source))
    .filter((one) => of.sensitivity !== "standard" || one.sensitivity === "standard")
    .sort((a, b) => {
      const [first, second] = [a.takenOn?.value ?? "", b.takenOn?.value ?? ""];
      if (first !== second) return first < second ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
  const codes = new Set(named.map(testCode).filter(Boolean));
  const isUnclear = testCode(of) === null && codes.size > 1;
  const results = isUnclear ? named.filter((one) => testCode(one) === null) : named;

  const drawn = results.filter((one) => pointOf(one) !== null);
  const inUnitOf = (like: T) => drawn.filter((one) => unitKey(one) === unitKey(like));
  // The unit of this one, or else the newest one, if it has enough numbers.
  const like = [...drawn.filter(({ id }) => id === of.id), ...drawn].find(
    (one) => inUnitOf(one).length > 1,
  );
  if (!like) return null;
  const points = inUnitOf(like)
    .flatMap((one) => pointOf(one) ?? [])
    .reverse();
  return { unit: (like.unit ?? "").trim(), points, results };
}

export type LabScale = {
  /** From the lowest line to the highest, all as far from the next. */
  ticks: number[];
  /** How many digits after the point tell them apart. */
  digits: number;
};

/**
 * The lines of a chart for these numbers. It always has some room above and below, and numbers
 * that hardly differ stay close together: else a small change would look like a big one.
 */
export function labScaleOf(numbers: number[]): LabScale {
  const [least, most] = [Math.min(...numbers), Math.max(...numbers)];
  const span = Math.max(most - least, Math.max(Math.abs(least), Math.abs(most)) / 5) || 1;
  const middle = (least + most) / 2;
  const exponent = Math.floor(Math.log10(span / 3));
  const power = 10 ** exponent;
  const step = [1, 2, 5, 10].find((size) => size * power >= span / 3) ?? 10;
  // What a division leaves over must not add a line that nothing needs.
  const first = Math.floor((middle - span / 2) / power / step + 1e-9);
  const last = Math.ceil((middle + span / 2) / power / step - 1e-9);
  const digits = Math.max(0, -exponent - (step === 10 ? 1 : 0));
  const from = least >= 0 ? Math.max(0, first) : first;
  // By their number and not one after the other, which would add up the errors.
  const ticks = Array.from({ length: Math.max(last, from + 1) - from + 1 }, (_, i) =>
    Number(((from + i) * step * power).toFixed(Math.min(digits, 100))),
  );
  return { ticks, digits };
}
