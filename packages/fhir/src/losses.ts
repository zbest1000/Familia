// What an import could not keep. Each fromFhir mapper converts its result back
// to FHIR and compares that with what came in, so anything the mapper ignored,
// changed or did not understand is listed without the mapper having to know it.

import { castsDoubt, disagree } from "./doubt.js";
import { cleanText, conceptText, inPlainWords, isUnknownCoding } from "./elements.js";

import type { PatientRef } from "./elements.js";
import type { CodeableConcept } from "fhir/r4";

export type MappingLoss = {
  /** Where in the resource, for example "Condition.code.coding[1]". */
  path: string;
  /**
   * - dropped: present in the resource, absent from our record.
   * - changed: kept, but with less detail or a different value.
   * - missing: our record needs it and the resource does not have it.
   * - entered_in_error: the source has withdrawn this record.
   * - needs_review: something that can change what the record means was not kept,
   *   contradicts another part, or is not there. A person must look at the
   *   original before the record is used.
   */
  kind: "dropped" | "changed" | "missing" | "entered_in_error" | "needs_review";
};

/** An imported record, whose it is, and what did not fit in it. */
export type Imported<T> = T & {
  /**
   * The patient the resource names, for example "Patient/123". The importer
   * must refuse the record unless this is the expected patient. Null when the
   * resource does not say.
   */
  subjectReference: string | null;
  /** Holds no health content. */
  losses: MappingLoss[];
};

/** For converting an imported record back only to compare it. */
export const REBUILD_REF: PatientRef = { patientId: "", region: "us" };

type Resource = {
  resourceType: string;
  meta?: { security?: object[] | undefined } | undefined;
  text?: { status: string } | undefined;
  contained?: object[] | undefined;
  subject?: { reference?: string | undefined } | undefined;
  patient?: { reference?: string | undefined } | undefined;
};

// Identity belongs to the importer; narrative and whose record it is are
// checked on their own below.
const NOT_COMPARED = new Set(["resourceType", "id", "meta", "text", "language"]);
const PATIENT_LINKS = new Set(["subject", "patient"]);

// Free-text values that a mapper merged into another field count as kept.
const TEXT_KEYS = new Set(["text", "display", "given"]);

// Elements that FHIR marks as changing the meaning of what contains them, and
// the parts of a dosage that say when, how much or when not to take a medicine.
// A status counts only where a mapper reads it: on the resource itself, or on a contained
// prescription or dispensing.
const CHANGES_MEANING = [
  /\.(modifierExtension|implicitRules)\b/,
  /^\w+\.(status$|clinicalStatus\b|verificationStatus\b)/,
  /^MedicationStatement\.contained\[\d+\]\.(status|intent|doNotPerform)$/,
  /\.(dosage|dosageInstruction)\[\d+\]\.(timing|asNeededBoolean|asNeededCodeableConcept)\b/,
  /\.(dosage|dosageInstruction)\[\d+\]\.(maxDosePer\w+|additionalInstruction|patientInstruction)\b/,
  /\.doseAndRate\[\d+\]\.(doseRange|rateQuantity|rateRatio|rateRange)\b/,
  /\.comparator$/,
  /^Immunization\.isSubpotent$/,
  /^Patient\.(active|deceasedBoolean|deceasedDateTime|link)\b/,
];

// Leaving out a dose without a word can make the total look too small.
const DOSES = [
  /^MedicationStatement\.dosage$/,
  /^MedicationStatement\.dosage\[\d+\]$/,
  /^MedicationStatement\.dosage\[\d+\]\.doseAndRate\[\d+\]$/,
];

// The statuses FHIR defines. Their published displays are the same words.
const CLINICAL_STATUSES = [
  "active",
  "recurrence",
  "relapse",
  "inactive",
  "remission",
  "resolved",
  "unknown",
];
const VERIFICATION_STATUSES = [
  "unconfirmed",
  "provisional",
  "differential",
  "presumed",
  "confirmed",
  "refuted",
  "entered-in-error",
];
const CODED_STATUSES = new Map([
  ["clinicalStatus", CLINICAL_STATUSES],
  ["verificationStatus", VERIFICATION_STATUSES],
]);

type Texts = ReadonlyArray<string | null | undefined>;
/** Texts the record kept elsewhere, and paths that only repeat a kept status code. */
type Kept = { texts: ReadonlySet<string>; repeats: ReadonlySet<string> };
type Comparison = { losses: MappingLoss[]; values: number };

const NOTHING_KEPT: Kept = { texts: new Set(), repeats: new Set() };

/**
 * Compares a resource with the same record converted back to FHIR. Texts that
 * were merged are listed under the top-level element they came from.
 */
export function findLosses(
  source: Resource,
  rebuilt: { meta?: { security?: object[] | undefined } | undefined },
  keptTexts: Readonly<Record<string, Texts | undefined>> = {},
): MappingLoss[] {
  const type = source.resourceType;
  const texts = new Map(Object.entries(keptTexts));
  const targets = new Map<string, unknown>(Object.entries(rebuilt));
  const losses = Object.entries(source)
    .filter(([key]) => !NOT_COMPARED.has(key) && !PATIENT_LINKS.has(key))
    .flatMap(([key, value]) => {
      const path = `${type}.${key}`;
      const keptHere = new Set(
        texts
          .get(key)
          ?.map(cleanText)
          .filter((t) => t !== undefined),
      );
      const statuses = CODED_STATUSES.get(key);
      const repeats = statuses
        ? findRepeats(value as CodeableConcept, targets.get(key) as CodeableConcept, path, statuses)
        : new Set<string>();
      return compare(value, targets.get(key), path, { texts: keptHere, repeats }).losses;
    });

  const { security } = source.meta ?? {};
  losses.push(
    ...compare(security, rebuilt.meta?.security, `${type}.meta.security`, NOTHING_KEPT).losses,
    ...findOtherSubjects(source),
  );
  // The source says its text holds something that the fields do not.
  if (source.text?.status === "additional") {
    losses.push({ path: `${type}.text`, kind: "needs_review" });
  }
  return losses;
}

/**
 * When a status code was kept, its version adds nothing, and neither does its
 * display or a text with the same words, in any language. Words that contradict
 * or question the code still count.
 */
function findRepeats(
  source: CodeableConcept | undefined,
  rebuilt: CodeableConcept | undefined,
  path: string,
  statuses: readonly string[],
): Set<string> {
  const repeats = new Set<string>();
  const keptCode = rebuilt?.coding?.[0];
  if (!keptCode?.code) return repeats;
  source?.coding?.forEach((coding, i) => {
    if (coding.system !== keptCode.system || coding.code !== keptCode.code) return;
    const contradicts = (words: string | undefined) =>
      castsDoubt(words, [keptCode.code ?? ""], statuses);
    repeats.add(`${path}.coding[${i}].version`);
    repeats.add(`${path}.coding[${i}].userSelected`);
    if (!contradicts(coding.display)) repeats.add(`${path}.coding[${i}].display`);
    const text = inPlainWords(source.text);
    const isSame = [coding.code, coding.display].some((w) => w && text === inPlainWords(w));
    if (isSame && !contradicts(source.text)) repeats.add(`${path}.text`);
  });
  return repeats;
}

/**
 * Adds what the general comparison cannot see. If the element is listed already,
 * a review replaces the milder kinds.
 */
export function reportLoss(
  losses: MappingLoss[],
  path: string,
  kind: "dropped" | "needs_review",
): void {
  const found = losses.filter((l) => l.path === path || /^[.[]/.test(tailOf(l.path, path)));
  if (found.length === 0) losses.push({ path, kind });
  if (kind === "needs_review") for (const loss of found) loss.kind = kind;
}

/** The path and words of every text in a concept, apart from our "unknown". */
export function textsIn(
  path: string,
  concept: CodeableConcept | undefined,
): Array<{ path: string; text: string }> {
  return [
    { path: `${path}.text`, text: cleanText(concept?.text) ?? "" },
    ...(concept?.coding ?? []).map((coding, i) => ({
      path: `${path}.coding[${i}].display`,
      text: isUnknownCoding(coding) ? "" : (cleanText(coding.display) ?? ""),
    })),
  ].filter(({ text }) => text !== "");
}

/**
 * Asks for a review of each text in the concept that disagrees with the name
 * the record keeps. An empty name means that the record keeps none.
 */
export function reviewWords(
  losses: MappingLoss[],
  path: string,
  concept: CodeableConcept | undefined,
  name: string | null = conceptText(concept),
): void {
  for (const { path: textPath, text } of textsIn(path, concept)) {
    if (disagree(text, name ?? "")) reportLoss(losses, textPath, "needs_review");
  }
}

function tailOf(path: string, start: string): string {
  return path.startsWith(start) ? path.slice(start.length) : "";
}

function findOtherSubjects(source: Resource): MappingLoss[] {
  const subject = (source.subject ?? source.patient)?.reference;
  return (source.contained ?? []).flatMap((contained, i) =>
    Object.entries(contained as Record<string, { reference?: string } | undefined>)
      .filter(([key, link]) => PATIENT_LINKS.has(key) && link?.reference !== subject)
      .map(([key]) => ({
        path: `${source.resourceType}.contained[${i}].${key}`,
        kind: "needs_review" as const,
      })),
  );
}

function compare(source: unknown, rebuilt: unknown, path: string, kept: Kept): Comparison {
  if (source === undefined || source === null) return { losses: [], values: 0 };

  let result: Comparison;
  if (Array.isArray(source)) {
    result = merge(compareLists(source, Array.isArray(rebuilt) ? rebuilt : [], path, kept));
  } else if (typeof source === "object") {
    const target = new Map<string, unknown>(
      typeof rebuilt === "object" && rebuilt !== null ? Object.entries(rebuilt) : [],
    );
    result = merge(
      Object.entries(source)
        .filter(([key]) => !PATIENT_LINKS.has(key) && key !== "id")
        .map(([key, item]) => compare(item, target.get(key), `${path}.${key}`, kept)),
    );
  } else {
    return { losses: compareValue(source, rebuilt, path, kept), values: 1 };
  }

  // Name a wholly lost element once instead of listing everything inside it.
  const isWhollyLost = rebuilt === undefined && result.losses.length === result.values;
  if (!isWhollyLost || result.values === 0) return result;
  const needsReview =
    result.losses.some((l) => l.kind === "needs_review") ||
    DOSES.some((pattern) => pattern.test(path));
  return { losses: [{ path, kind: needsReview ? "needs_review" : "dropped" }], values: 1 };
}

const MOST_PAIRS = 2500;

// Order carries no meaning here, so items are paired by likeness. Each rebuilt
// item stands for one source item only, or a repeated item would go unnoticed.
function compareLists(
  source: unknown[],
  rebuilt: unknown[],
  path: string,
  kept: Kept,
): Comparison[] {
  // Comparing each with each would take too long, so then the order counts. An item that is
  // elsewhere is listed as a loss, which asks too often and hides nothing.
  if (source.length * rebuilt.length > MOST_PAIRS) {
    return source.map((item, i) => compare(item, rebuilt.at(i), `${path}[${i}]`, kept));
  }
  const unpaired = source.map((item, i) => compare(item, undefined, `${path}[${i}]`, kept));
  const pairs = unpaired
    .flatMap((alone, i) =>
      rebuilt.map((candidate, j) => {
        const paired = compare(source.at(i), candidate, `${path}[${i}]`, kept);
        return { i, j, paired, gain: keptCount(paired) - keptCount(alone) };
      }),
    )
    .filter(({ gain }) => gain > 0)
    .sort((a, b) => b.gain - a.gain || a.paired.losses.length - b.paired.losses.length);

  const results = new Map(unpaired.entries());
  const usedSource = new Set<number>();
  const usedRebuilt = new Set<number>();
  for (const { i, j, paired } of pairs) {
    if (usedSource.has(i) || usedRebuilt.has(j)) continue;
    usedSource.add(i);
    usedRebuilt.add(j);
    results.set(i, paired);
  }
  return [...results.values()];
}

function keptCount(comparison: Comparison): number {
  return comparison.values - comparison.losses.length;
}

function compareValue(source: unknown, rebuilt: unknown, path: string, kept: Kept): MappingLoss[] {
  if (source === rebuilt) return [];
  const key = path.slice(path.lastIndexOf(".") + 1).replace(/\[\d+\]$/, "");
  if (typeof source === "string") {
    const text = cleanText(source);
    if (text === rebuilt) return [];
    if (text !== undefined && TEXT_KEYS.has(key) && kept.texts.has(text)) return [];
    // Contained resources are renamed on export; what they hold is compared separately.
    if (key === "reference" && source.startsWith("#") && String(rebuilt).startsWith("#")) return [];
  }
  if (
    CHANGES_MEANING.some((pattern) => pattern.test(path)) &&
    !kept.repeats.has(path) &&
    !isUsual(source, path)
  ) {
    return [{ path, kind: "needs_review" }];
  }
  return [{ path, kind: rebuilt === undefined ? "dropped" : "changed" }];
}

/** A value that says the same as leaving the element out. */
function isUsual(value: unknown, path: string): boolean {
  if (typeof value === "boolean") return value === path.endsWith(".active");
  if (/\.contained\[\d+\]\.status$/.test(path)) return value === "active" || value === "completed";
  // The kinds of order differ only in who placed it. A plan is not an order.
  return path.endsWith(".intent") && String(value).endsWith("order");
}

function merge(parts: Comparison[]): Comparison {
  return {
    losses: parts.flatMap((p) => p.losses),
    values: parts.reduce((sum, p) => sum + p.values, 0),
  };
}
