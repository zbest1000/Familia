// Small FHIR building blocks shared by the resource mappers.

import type { SensitivityTier } from "@familia/domain";
import type { Annotation, CodeableConcept, Coding, Element, Extension, Meta } from "fhir/r4";

/**
 * Whom the exported records are about, and where they are going. "us" follows
 * US Core; "international" is plain FHIR R4 with nothing specific to the US.
 */
export type PatientRef = { patientId: string; region: Region };
export type Region = "us" | "international";

const ORIGINAL_TEXT = "http://hl7.org/fhir/StructureDefinition/originalText";
export const SNOMED = "http://snomed.info/sct";
export const DATA_ABSENT_REASON = "http://hl7.org/fhir/StructureDefinition/data-absent-reason";
export const DATA_ABSENT_REASON_CODES = "http://terminology.hl7.org/CodeSystem/data-absent-reason";
const CONFIDENTIALITY = "http://terminology.hl7.org/CodeSystem/v3-Confidentiality";
const US_CORE = "http://hl7.org/fhir/us/core/StructureDefinition/";

export function patientReference(ref: PatientRef): { reference: string } {
  return { reference: `Patient/${ref.patientId}` };
}

export function assertResourceType(resource: { resourceType: string }, expected: string): void {
  if (resource.resourceType !== expected) {
    throw new TypeError(`expected a FHIR ${expected} resource`);
  }
}

/** What the user entered, attached to a value that FHIR cannot hold as such. */
export function originalText(value: string): Extension {
  return { url: ORIGINAL_TEXT, valueString: value };
}

export function readOriginalText(element: Element | undefined): string | undefined {
  return element?.extension?.find((e) => e.url === ORIGINAL_TEXT)?.valueString;
}

// ─── Unknown values ───────────────────────────────────────────────────────

export function unknownValue(): Element {
  return { extension: [{ url: DATA_ABSENT_REASON, valueCode: "unknown" }] };
}

export function isUnknownCoding(coding: Coding): boolean {
  return coding.system === DATA_ABSENT_REASON_CODES;
}

export const UNKNOWN_CODING: Coding = {
  system: DATA_ABSENT_REASON_CODES,
  code: "unknown",
  display: "Unknown",
};

// ─── Fixed lists of allowed values ────────────────────────────────────────

/** Our value to FHIR's. Throws for a value the mapping does not define. */
export function toCode<K extends string, V>(
  map: Readonly<Record<K, V>>,
  value: K,
  field: string,
): V {
  if (!Object.hasOwn(map, value)) throw new RangeError(`${field} has no FHIR mapping`);
  // eslint-disable-next-line security/detect-object-injection -- own key, checked above
  return map[value];
}

/** FHIR's value to ours, or undefined when we have no equivalent. */
export function fromCode<V>(
  map: Readonly<Record<string, V>>,
  code: string | undefined,
): V | undefined {
  // eslint-disable-next-line security/detect-object-injection -- own key, checked first
  return code !== undefined && Object.hasOwn(map, code) ? map[code] : undefined;
}

export function codeIn(concept: CodeableConcept | undefined, system: string): string | undefined {
  return concept?.coding?.find((c) => c.system === system)?.code;
}

// ─── Text ─────────────────────────────────────────────────────────────────

/**
 * FHIR strings may not be blank, and allow no control characters and no
 * whitespace beyond space, tab and line breaks. Others become a plain space.
 */
export function cleanText(value: string | null | undefined): string | undefined {
  const cleaned = value?.replace(/[^\S \t\r\n]|(?![\t\r\n])\p{Cc}/gu, " ");
  return cleaned?.trim() ? cleaned : undefined;
}

/** For comparing words without regard to case, punctuation or spacing. */
export function inPlainWords(value: string | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Longer texts are not analysed, so that hostile ones cost no time. They ask. */
export function isTooLong(text: string | null | undefined): boolean {
  return (text ?? "").length > 1000;
}

/**
 * The words of a short text that must be read whole. Signs that can change the
 * meaning ("?", "+") stay on their word, so that it matches nothing.
 */
export function toPlainWords(text: string | null | undefined): string[] {
  if (isTooLong(text)) return ["(too long)"];
  return (text ?? "")
    .toLowerCase()
    .replace(/ \((qualifier value|severity modifier)\)$/, "") // SNOMED CT.
    .replaceAll(".", "")
    .split(/[\s,;:/()–—-]+/)
    .filter(Boolean);
}

/**
 * Whether the whole text is one of the names, apart from case and punctuation. "Never asked"
 * and "Never?" are not "Never". To trust words beside a code, list what they may be, and never
 * what they may not: nobody can think of all of that.
 */
export function isOneOf(text: string, names: readonly string[]): boolean {
  const plain = (words: string) =>
    toPlainWords(words.replace(/ \((disorder|finding|situation|person)\)$/i, "")).join(" ");
  return names.some((name) => plain(name) === plain(text));
}

/** For words beside a code: there may be none. */
export const saysOnly = (text: string | undefined, names: readonly string[]): boolean =>
  cleanText(text) === undefined || isOneOf(text ?? "", names);

export function textConcept(value: string | null | undefined): CodeableConcept | undefined {
  const text = cleanText(value);
  return text ? { text } : undefined;
}

export function conceptText(concept: CodeableConcept | undefined): string | null {
  const display = concept?.coding?.find(
    (c) => !isUnknownCoding(c) && cleanText(c.display),
  )?.display;
  return cleanText(concept?.text) ?? cleanText(display) ?? null;
}

export function joinTexts(
  values: ReadonlyArray<string | null | undefined>,
  separator: string,
): string | null {
  return values.map(cleanText).filter(Boolean).join(separator) || null;
}

export function toNotes(value: string | null): Annotation[] {
  const text = cleanText(value);
  return text ? [{ text }] : [];
}

export function fromNotes(notes: Annotation[] | undefined): string | null {
  return joinTexts(notes?.map((n) => n.text) ?? [], "\n\n");
}

// ─── Names with an optional standard code ─────────────────────────────────

type CodedName = {
  name: string;
  codeSystem?: string | null | undefined;
  code?: string | null | undefined;
};

/** Codes are written as given. A code system that is not a URI is kept as text, not guessed. */
export function toCodedConcept({ name, codeSystem, code }: CodedName): CodeableConcept {
  const system = cleanText(codeSystem)?.trim();
  const isUri = system !== undefined && /^(https?:\/\/|urn:)\S+$/.test(system);
  const coding: Coding = {
    system: isUri ? system : undefined,
    _system: system && !isUri ? { extension: [originalText(system)] } : undefined,
    code: cleanText(code)?.trim().replace(/\s+/g, " "),
  };
  const text = cleanText(name);
  return {
    coding: system || coding.code ? [coding] : text ? undefined : [UNKNOWN_CODING],
    text,
  };
}

/** The name is empty when the resource has none; the caller reports that. */
export function fromCodedConcept(concept: CodeableConcept | undefined): {
  name: string;
  codeSystem: string | null;
  code: string | null;
} {
  const codings = concept?.coding?.filter((c) => !isUnknownCoding(c)) ?? [];
  const coding =
    codings.find((c) => c.userSelected && c.code) ??
    codings.find((c) => c.system && c.code) ??
    codings.find((c) => c.code ?? c.system ?? c._system);
  const systemText = readOriginalText(coding?._system);
  return {
    name: cleanText(concept?.text) ?? cleanText(coding?.display) ?? conceptText(concept) ?? "",
    codeSystem: coding?.system ?? systemText ?? null,
    code: coding?.code ?? null,
  };
}

// ─── Privacy label and profile ────────────────────────────────────────────

const CONFIDENTIALITY_CODE: Record<SensitivityTier, string | undefined> = {
  standard: undefined,
  sensitive: "R",
  highly_sensitive: "V",
};

export function toMeta(
  sensitivity: SensitivityTier | undefined,
  region: Region,
  usCoreProfile?: string,
): Meta | undefined {
  const code = toCode(CONFIDENTIALITY_CODE, sensitivity ?? "standard", "sensitivity");
  // Checked for every record, so a missing region never passes as international.
  const isUs = toCode(IS_US, region, "region");
  return {
    profile: isUs && usCoreProfile ? [usCoreUrl(usCoreProfile)] : undefined,
    security: code ? [{ system: CONFIDENTIALITY, code }] : undefined,
  };
}

export const IS_US: Record<Region, boolean> = { us: true, international: false };

/** A privacy label we cannot read is treated as sensitive, never as standard. */
export function fromMeta(meta: Meta | undefined): SensitivityTier {
  const isBelowSensitive = (c: Coding) =>
    c.system === CONFIDENTIALITY && ["U", "L", "M", "N"].includes(c.code ?? "");
  const labels = (meta?.security ?? []).filter((c) => !isBelowSensitive(c));
  if (labels.some((c) => c.system === CONFIDENTIALITY && c.code === "V")) return "highly_sensitive";
  return labels.length > 0 ? "sensitive" : "standard";
}

export function usCoreUrl(name: string): string {
  return `${US_CORE}${name}`;
}

// ─── Assembly ─────────────────────────────────────────────────────────────

/** Removes undefined values, then empty objects and lists, which FHIR does not allow. */
export function clean<T extends object>(value: T): T {
  return (cleanNode(value) ?? {}) as T;
}

function cleanNode(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items: unknown[] = value.map(cleanNode).filter((item) => item !== undefined);
    return items.length > 0 ? items : undefined;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .map(([key, item]) => [key, cleanNode(item)] as const)
      .filter(([, item]) => item !== undefined);
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  return value ?? undefined;
}
