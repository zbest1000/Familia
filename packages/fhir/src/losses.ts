// What an import could not keep. Each fromFhir mapper converts its result back
// to FHIR and compares that with what came in, so anything the mapper ignored,
// changed or did not understand is listed without the mapper having to know it.

import { cleanText } from "./elements.js";

import type { PatientRef } from "./elements.js";

export type MappingLoss = {
  /** Where in the resource, for example "Condition.code.coding[1]". */
  path: string;
  /**
   * - dropped: present in the resource, absent from our record.
   * - changed: kept, but with less detail or a different value.
   * - missing: our record needs it and the resource does not have it.
   * - entered_in_error: the source has withdrawn this record.
   * - needs_review: not kept, and able to change what the record means. A
   *   person must look at the original before the record is used.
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
// the parts of a dosage that say when not to take a medicine.
const CHANGES_MEANING = new Set([
  "modifierExtension",
  "implicitRules",
  "status",
  "clinicalStatus",
  "verificationStatus",
  "doNotPerform",
  "comparator",
  "asNeededBoolean",
  "asNeededCodeableConcept",
  "isSubpotent",
  "active",
  "deceasedBoolean",
  "deceasedDateTime",
  "link",
]);
const DOSAGE_TIMING = /\.(dosage|dosageInstruction)\[\d+\]\.timing\b/;

type Texts = ReadonlyArray<string | null | undefined>;
type Kept = ReadonlySet<string>;
type Comparison = { losses: MappingLoss[]; values: number };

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
      const kept = new Set(
        texts
          .get(key)
          ?.map(cleanText)
          .filter((t) => t !== undefined),
      );
      return compare(value, targets.get(key), `${type}.${key}`, kept as Kept).losses;
    });

  const { security } = source.meta ?? {};
  losses.push(
    ...compare(security, rebuilt.meta?.security, `${type}.meta.security`, new Set()).losses,
    ...findOtherSubjects(source),
  );
  // The source says its text holds something that the fields do not.
  if (source.text?.status === "additional") {
    losses.push({ path: `${type}.text`, kind: "needs_review" });
  }
  return losses;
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
  const needsReview = result.losses.some((l) => l.kind === "needs_review");
  return { losses: [{ path, kind: needsReview ? "needs_review" : "dropped" }], values: 1 };
}

// Order carries no meaning here, so items are paired by likeness. Each rebuilt
// item stands for one source item only, or a repeated item would go unnoticed.
function compareLists(
  source: unknown[],
  rebuilt: unknown[],
  path: string,
  kept: Kept,
): Comparison[] {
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
  const elements = path.split(".").map((element) => element.replace(/\[\d+\]$/, ""));
  const key = elements.at(-1) ?? "";
  if (typeof source === "string") {
    const text = cleanText(source);
    if (text === rebuilt) return [];
    if (text !== undefined && TEXT_KEYS.has(key) && kept.has(text)) return [];
    // Contained resources are renamed on export; what they hold is compared separately.
    if (key === "reference" && source.startsWith("#") && String(rebuilt).startsWith("#")) return [];
  }
  // A flag with its usual value says the same as no flag, and a prescription
  // that is or was in use adds nothing to the medicine's own status.
  const isUsual =
    source === (key === "active") ||
    (/\.contained\[\d+\]\.status$/.test(path) && (source === "active" || source === "completed"));
  if (
    !isUsual &&
    (elements.some((element) => CHANGES_MEANING.has(element)) || DOSAGE_TIMING.test(path))
  ) {
    return [{ path, kind: "needs_review" }];
  }
  return [{ path, kind: rebuilt === undefined ? "dropped" : "changed" }];
}

function merge(parts: Comparison[]): Comparison {
  return {
    losses: parts.flatMap((p) => p.losses),
    values: parts.reduce((sum, p) => sum + p.values, 0),
  };
}
