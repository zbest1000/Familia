// What the resources that hold one answer of the health questions have in common.

import { createHash } from "node:crypto";

import { ImportedHealthAnswers, SENSITIVE_ANSWERS } from "@familia/domain";

import { toAnswerDate } from "./dates.js";
import { DATA_ABSENT_REASON, DATA_ABSENT_REASON_CODES } from "./elements.js";
import { REBUILD_REF, findLosses } from "./losses.js";
import { reviewOthers } from "./strict.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { Harmless } from "./strict.js";
import type { AnswerKey, HealthAnswers, NoValue, SensitivityTier } from "@familia/domain";
import type {
  AllergyIntolerance,
  CodeableConcept,
  Extension,
  Observation,
  QuestionnaireResponse,
  Reference,
} from "fhir/r4";

/** Sex at birth is part of Patient. */
export type ExportedKey = Exclude<AnswerKey, "sexAtBirth">;
export type AnswerTo<K extends ExportedKey> = NonNullable<HealthAnswers[K]>;
export type Answered<K extends ExportedKey> = Extract<AnswerTo<K>, { state: "answered" }>;

/** One answer from a resource, or none. The date is null if the resource has none, and only a day if
 * that is all it has. */
export type AnswerInput = { answers: ImportedHealthAnswers; at: string | null };
export type ImportedAnswer = Imported<AnswerInput>;

type AnswerResource = Observation | QuestionnaireResponse | AllergyIntolerance;

/**
 * An answer has no ID of its own. This one is the same in every export, so that a receiver can
 * tell a newer answer from another one. A UUID made from
 * names. RFC 9562 has a version for that, 5, but it needs SHA-1. So this is version 8, whose
 * content is up to us: the first 128 bits of a SHA-256, but for version and variant.
 */
export const answerId = (patientId: string, key: ExportedKey): string => madeId(patientId, key);

/** The ID of a resource that has no record of its own, from what tells it from the others. */
export function madeId(patientId: string, key: string): string {
  const name = `${patientId.toLowerCase()}/${key}`;
  const hash = createHash("sha256").update(OUR_NAMES).update(name).digest().subarray(0, 16);
  hash.writeUInt8((hash.readUInt8(6) & 0x0f) | 0x80, 6);
  hash.writeUInt8((hash.readUInt8(8) & 0x3f) | 0x80, 8);
  return hash.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
// Any UUID will do. Never change it, or the IDs of earlier exports no longer match.
const OUR_NAMES = Buffer.from("7c1f0b0e4d0a4b6e9d3b5a2f8e6c1d47", "hex");

export function sensitivityOf(key: ExportedKey): SensitivityTier {
  return SENSITIVE_ANSWERS.has(key) ? "sensitive" : "standard";
}

// ─── "I don't know" and "I'd rather not say" ──────────────────────────────

const REASON: Record<NoValue, string> = { unknown: "asked-unknown", declined: "asked-declined" };

/** For an element that has no value. */
export function reasonExtension(reason: NoValue): Extension {
  return { url: DATA_ABSENT_REASON, valueCode: toReasonCode(reason) };
}

export function reasonConcept(reason: NoValue): CodeableConcept {
  return { coding: [{ system: DATA_ABSENT_REASON_CODES, code: toReasonCode(reason) }] };
}

// eslint-disable-next-line security/detect-object-injection -- one of two names
const toReasonCode = (reason: NoValue) => REASON[reason];

/** Undefined for a reason that is neither, such as "not-asked". */
export function fromReasonCode(code: string | undefined): NoValue | undefined {
  if (code === REASON.declined) return "declined";
  // Others may not say that someone was asked.
  return code === REASON.unknown || code === "unknown" ? "unknown" : undefined;
}

export function readReason(extensions: Extension[] | undefined): NoValue | undefined {
  return fromReasonCode(extensions?.find((e) => e.url === DATA_ABSENT_REASON)?.valueCode);
}

// ─── Reading ──────────────────────────────────────────────────────────────

/** Whether the patient said it, who is whom the resource is about. */
export function isPatient(who: Reference | undefined, patient: Reference | undefined): boolean {
  return who?.reference !== undefined && who.reference === patient?.reference;
}

type Reading = {
  /** From `tidy`. */
  resource: AnswerResource;
  wrong: readonly string[];
  /** What it says, not yet checked. Undefined if it is about none of our questions. */
  answers: object | undefined;
  at: string | undefined;
  dateField: string;
  rebuild: (input: AnswerInput, ref: PatientRef) => object;
  /** Besides the dates, and who is involved. */
  harmless: Harmless;
};

/**
 * The answer that was read, or none if we could not have it: too high, or in another form. A
 * person must then look at the original, and also if the resource says more than the answer.
 */
export function importAnswer(reading: Reading): ImportedAnswer {
  const { resource, wrong, dateField, rebuild, harmless } = reading;
  const type = resource.resourceType;
  const { success, data } = ImportedHealthAnswers.safeParse(reading.answers ?? {});
  const input: AnswerInput = { answers: success ? data : {}, at: toAnswerDate(reading.at) };
  const isRead = Object.keys(input.answers).length > 0;
  const losses: MappingLoss[] = findLosses(resource, isRead ? rebuild(input, REBUILD_REF) : {});
  if (isRead) {
    const fields = [...HARMLESS, ...harmless.fields];
    reviewOthers(losses, resource, { ...harmless, fields });
    losses.push(...wrong.map((path) => ({ path, kind: "needs_review" as const })));
  } else {
    losses.push({ path: type, kind: reading.answers ? "needs_review" : "missing" });
  }
  if (!input.at) losses.push({ path: `${type}.${dateField}`, kind: "missing" });
  if ("status" in resource && resource.status === "entered-in-error") {
    losses.push({ path: `${type}.status`, kind: "entered_in_error" });
  }
  const patient = "patient" in resource ? resource.patient : resource.subject;
  return { ...input, subjectReference: patient?.reference ?? null, losses };
}

/** When and where it was written down, by whom, and how private it is there. */
const HARMLESS = [
  ...["effectiveDateTime", "_effectiveDateTime", "effectivePeriod", "effectiveInstant", "issued"],
  ...["authored", "_authored", "recordedDate", "_recordedDate", "meta.security"],
  ...["identifier", "encounter", "basedOn", "partOf"],
  ...["performer", "asserter", "recorder", "author", "source"],
];
