// Turns what another system sent into something to save, or says why not. No database and no
// network here. The rules are in packages/fhir/README.md, "Before an importer saves a record".

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { t } from "@familia/copy";

import { type KindName, importKind, saysNoAllergies } from "./import-kinds";
import { idInReference } from "./smart-client";

import type { Fhir, MappingLoss } from "@familia/fhir";

/** One record can't fill the database, or the page on which the person checks it. */
const MOST_CHARACTERS = 64 * 1024;

export type ReadItem = {
  /** With its type, because "12" can be a prescription and a medicine. */
  recordId: string;
  columns: Record<string, unknown> & { sensitivity: string };
  /** Exactly as it came. */
  original: object;
  changedThereAt: Date | null;
  /** The system says that this was entered by mistake. */
  isWithdrawn: boolean;
};

export type Reading =
  | { outcome: "read"; item: ReadItem }
  | { outcome: "other_person" | "unreadable" | "no_allergies" };

/**
 * Whose it is comes first: nothing of another patient may be read any further. One that does
 * not say whose it is gets a doubt instead (`doubtsOf`).
 */
export function readResource(
  name: KindName,
  resource: Fhir.FhirResource,
  from: { fhirUrl: string; patientId: string; medication?: Fhir.Medication | undefined },
): Reading {
  try {
    const { medication } = from;
    const text = JSON.stringify(medication ? [resource, medication] : resource);
    if (text.length > MOST_CHARACTERS || !isStorable([resource, medication])) {
      return { outcome: "unreadable" };
    }
    const subject = subjectOf(resource);
    if (subject !== null && idInReference(from, "Patient", subject) !== from.patientId) {
      return { outcome: "other_person" };
    }
    const id: unknown = resource.id;
    if (typeof id !== "string" || !/^[A-Za-z0-9.-]{1,64}$/.test(id)) {
      return { outcome: "unreadable" };
    }
    if (saysNoAllergies(resource)) return { outcome: "no_allergies" };
    const spec = importKind(name);
    const mapped = spec.read(resource, medication);
    const columns = spec.toColumns(mapped);
    if (!spec.nameOf(columns).trim()) return { outcome: "unreadable" };
    const changed = Date.parse(resource.meta?.lastUpdated ?? "");
    return {
      outcome: "read",
      item: {
        recordId: `${resource.resourceType}/${id}`,
        columns,
        original: medication ? together(resource, medication) : resource,
        changedThereAt: Number.isNaN(changed) ? null : new Date(changed),
        isWithdrawn: isWithdrawn(resource, mapped.losses),
      },
    };
  } catch {
    // Not a resource as FHIR describes it. What was wrong could quote it.
    return { outcome: "unreadable" };
  }
}

/**
 * Also if the code is there without saying which list of codes it is from. Better to leave out
 * one that is right than to bring in one that is not.
 */
function isWithdrawn(resource: object, losses: readonly { kind: string }[]): boolean {
  if (losses.some(({ kind }) => kind === "entered_in_error")) return true;
  const { verificationStatus } = resource as { verificationStatus?: Fhir.CodeableConcept };
  const codings: unknown = verificationStatus?.coding;
  return (
    Array.isArray(codings) &&
    codings.some((one: Fhir.Coding | null) => one?.code === "entered-in-error")
  );
}

/** A prescription that only points to its medicine is kept with it, both as they came. */
const together = (resource: Fhir.FhirResource, medication: Fhir.Medication) => ({
  resourceType: "Bundle",
  type: "collection",
  entry: [{ resource }, { resource: medication }],
});

function apart(original: object): [Fhir.FhirResource, Fhir.Medication | undefined] {
  const resource = original as Fhir.FhirResource;
  if (resource.resourceType !== "Bundle") return [resource, undefined];
  const [first, second] = resource.entry ?? [];
  return [first?.resource as Fhir.FhirResource, second?.resource as Fhir.Medication];
}

/** Null if it does not say, or names nobody that can be looked up. */
function subjectOf(resource: Fhir.FhirResource): string | null {
  const { subject, patient } = resource as { subject?: unknown; patient?: unknown };
  const link = (subject ?? patient) as { reference?: unknown } | undefined;
  return typeof link?.reference === "string" ? link.reference : null;
}

/** Postgres can't save a zero character or half a character. */
function isStorable(value: unknown): boolean {
  if (typeof value === "string") return !/[\0\p{Surrogate}]/u.test(value);
  if (typeof value !== "object" || value === null) return true;
  return Object.entries(value).every(([key, item]) => isStorable(key) && isStorable(item));
}

/** Whether it says the same as before. A new version number alone says nothing new. */
export function isSameOriginal(before: unknown, after: object): boolean {
  const plain = (value: unknown) => {
    const copy = structuredClone(value) as Fhir.Bundle & Fhir.FhirResource;
    for (const one of [copy, ...(copy.entry ?? []).map(({ resource }) => resource)]) {
      if (!one?.meta) continue;
      const { versionId: _, lastUpdated: __, ...rest } = one.meta;
      if (Object.keys(rest).length > 0) one.meta = rest;
      else delete one.meta;
    }
    return copy;
  };
  return typeof before === "object" && before !== null
    ? isDeepStrictEqual(plain(before), plain(after))
    : false;
}

/** For `ImportedItem`. Not the ID itself: it stays when the connection has ended. */
export const itemHash = (fhirUrl: string, recordId: string): string =>
  createHash("sha256").update(`${fhirUrl}\n${recordId}`).digest("hex");

export type OriginalLine = {
  /** The name of the field there, in words: "Clinical status". */
  label: string;
  texts: string[];
  /** The person must look at this one: we may have understood it wrongly. */
  isDoubtful: boolean;
};
export type Doubts = {
  isWithdrawn: boolean;
  /** It names no patient. */
  isOwnerMissing: boolean;
  lines: OriginalLine[];
};

const NOT_SHOWN = new Set([
  ...["resourceType", "id", "meta", "text", "language", "implicitRules", "identifier"],
  ...["subject", "patient"],
]);

/** What the page shows beside the record: the original in words, with what is doubtful. */
export function doubtsOf(name: KindName, original: object): Doubts {
  const [resource, medication] = apart(original);
  let losses: MappingLoss[];
  try {
    ({ losses } = importKind(name).read(resource, medication));
  } catch {
    // It was read once, so this is after a change of our code. Then all of it is doubtful.
    losses = Object.keys(resource).map((key) => ({
      path: `${resource.resourceType}.${key}`,
      kind: "needs_review",
    }));
  }
  const doubtful = new Set(
    losses
      .filter(({ kind }) => kind !== "dropped" && kind !== "changed")
      .map(({ path }) => /^\w+\.(\w+)/.exec(path)?.[1]),
  );
  // A field whose name starts with "_" says more about the one without it.
  const fields = Object.entries(resource).filter(([key]) => !NOT_SHOWN.has(key));
  const lines = fields.map(([key, value]) => {
    const field = key.replace(/^_/, "");
    return { label: inWords(field), texts: textsIn(value), isDoubtful: doubtful.has(field) };
  });
  if (medication) {
    lines.push({ label: "Medication", texts: textsIn(medication.code), isDoubtful: false });
  }
  return {
    isWithdrawn: isWithdrawn(resource, losses),
    isOwnerMissing: subjectOf(resource) === null,
    lines: lines.filter(({ texts, isDoubtful }) => texts.length > 0 || isDoubtful),
  };
}

export const hasDoubts = ({ isWithdrawn, isOwnerMissing, lines }: Doubts): boolean =>
  isWithdrawn || isOwnerMissing || lines.some(({ isDoubtful }) => isDoubtful);

/** "clinicalStatus" as "Clinical status", and without the type at the end of the others. */
function inWords(field: string): string {
  if (["code", "vaccineCode"].includes(field)) return t("en", "connect.originalName");
  const words = field
    .replace(/([a-z])(DateTime|Boolean|CodeableConcept|Reference|Period|String|Code)$/, "$1")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** All that a person could read in a value: words, dates, numbers, yes and no. */
function textsIn(value: unknown): string[] {
  const found = new Set<string>();
  const collect = (item: unknown, key: string): void => {
    if (typeof item === "string") {
      // Addresses and IDs tell nobody anything.
      const isAddress = /^(https?:|urn:|#)/.test(item) || ["reference", "id", "div"].includes(key);
      if (item.trim() && !isAddress) found.add(item.trim());
    } else if (typeof item === "number") {
      found.add(String(item));
    } else if (typeof item === "boolean") {
      found.add(`${inWords(key)}: ${item ? "yes" : "no"}`);
    } else if (Array.isArray(item)) {
      item.forEach((one) => collect(one, key));
    } else if (typeof item === "object" && item !== null) {
      const { value: amount, unit, code, display, text } = item as Record<string, unknown>;
      if (typeof amount === "number" && ("unit" in item || "code" in item)) {
        const { comparator } = item as { comparator?: unknown };
        found.add([comparator, amount, unit ?? code].filter(Boolean).join(" "));
        return;
      }
      const hasWords = Boolean(display ?? text);
      for (const [name, inside] of Object.entries(item)) {
        // A code is for computers, unless there is nothing else.
        if (["system", "version", "resourceType"].includes(name)) continue;
        if (name === "code" && typeof inside === "string" && hasWords) continue;
        collect(inside, name);
      }
    }
  };
  collect(value, "value");
  return [...found];
}
