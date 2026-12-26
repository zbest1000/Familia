// What an import could not keep. Each fromFhir mapper converts its result back
// to FHIR and compares that with what came in, so anything the mapper ignored,
// changed or did not understand is listed without the mapper having to know it.

import { cleanText } from "./elements.js";

export type MappingLoss = {
  /** Where in the resource, for example "Condition.code.coding[1]". */
  path: string;
  /**
   * - dropped: present in the resource, absent from our record.
   * - changed: kept, but with less detail or a different value.
   * - missing: our record needs it and the resource does not have it.
   * - entered_in_error: the source has withdrawn this record.
   */
  kind: "dropped" | "changed" | "missing" | "entered_in_error";
};

/** An imported record and what did not fit in it. Losses hold no health content. */
export type Imported<T> = T & { losses: MappingLoss[] };

// The importer handles identity and the patient link; narrative repeats the data.
const NOT_COMPARED = new Set(["resourceType", "id", "meta", "text", "language"]);
const PATIENT_LINKS = new Set(["subject", "patient"]);

// Free-text values that a mapper merged into another field count as kept.
const TEXT_KEYS = new Set(["text", "display", "given"]);

type Kept = ReadonlySet<string>;
type Comparison = { losses: MappingLoss[]; values: number };

export function findLosses(
  source: { resourceType: string; meta?: { security?: object[] | undefined } | undefined },
  rebuilt: { meta?: { security?: object[] | undefined } | undefined },
  keptTexts: ReadonlyArray<string | undefined> = [],
): MappingLoss[] {
  const kept = new Set(keptTexts.map(cleanText).filter((t): t is string => t !== undefined));
  const type = source.resourceType;
  const top = Object.entries(source).filter(
    ([key]) => !NOT_COMPARED.has(key) && !PATIENT_LINKS.has(key),
  );
  return [
    ...compare(Object.fromEntries(top), rebuilt, type, kept).losses,
    ...compare(source.meta?.security, rebuilt.meta?.security, `${type}.meta.security`, kept).losses,
  ];
}

function compare(source: unknown, rebuilt: unknown, path: string, kept: Kept): Comparison {
  if (source === undefined || source === null) return { losses: [], values: 0 };

  let result: Comparison;
  if (Array.isArray(source)) {
    const candidates: unknown[] = Array.isArray(rebuilt) ? rebuilt : [];
    result = merge(
      source.map((item, i) => compareWithBest(item, candidates, `${path}[${i}]`, kept)),
    );
  } else if (typeof source === "object") {
    const target = (typeof rebuilt === "object" && rebuilt !== null ? rebuilt : {}) as Record<
      string,
      unknown
    >;
    result = merge(
      Object.entries(source)
        .filter(([key]) => !PATIENT_LINKS.has(key) && key !== "id")
        .map(([key, item]) => compare(item, target[key], `${path}.${key}`, kept)),
    );
  } else {
    return { losses: compareValue(source, rebuilt, path, kept), values: 1 };
  }

  // Name a wholly lost element once instead of listing everything inside it.
  const isWhollyLost = rebuilt === undefined && result.losses.length === result.values;
  return isWhollyLost && result.values > 0
    ? { losses: [{ path, kind: "dropped" }], values: 1 }
    : result;
}

// List order carries no meaning here, so an item is compared with its closest match.
function compareWithBest(
  item: unknown,
  candidates: unknown[],
  path: string,
  kept: Kept,
): Comparison {
  return candidates
    .map((candidate) => compare(item, candidate, path, kept))
    .reduce(
      (best, next) => (isCloser(next, best) ? next : best),
      compare(item, undefined, path, kept),
    );
}

function isCloser(a: Comparison, b: Comparison): boolean {
  return a.values - a.losses.length > b.values - b.losses.length;
}

function compareValue(source: unknown, rebuilt: unknown, path: string, kept: Kept): MappingLoss[] {
  if (source === rebuilt) return [];
  if (typeof source === "string") {
    const key = path.slice(path.lastIndexOf(".") + 1).replace(/\[\d+\]$/, "");
    const text = cleanText(source);
    if (text === rebuilt) return [];
    if (text !== undefined && TEXT_KEYS.has(key) && kept.has(text)) return [];
    // Contained resources are renamed on export; what they hold is compared separately.
    if (key === "reference" && source.startsWith("#") && String(rebuilt).startsWith("#")) return [];
  }
  return [{ path, kind: rebuilt === undefined ? "dropped" : "changed" }];
}

function merge(parts: Comparison[]): Comparison {
  return {
    losses: parts.flatMap((p) => p.losses),
    values: parts.reduce((sum, p) => sum + p.values, 0),
  };
}
