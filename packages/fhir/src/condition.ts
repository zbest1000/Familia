import { fromPartialDate, fromTimestamp, toPartialDate } from "./dates.js";
import { disagree, namesOtherSeverity, namesSeverity } from "./doubt.js";
import {
  SNOMED,
  UNKNOWN_CODING,
  assertResourceType,
  clean,
  codeIn,
  fromCode,
  fromCodedConcept,
  fromMeta,
  fromNotes,
  patientReference,
  toCode,
  toCodedConcept,
  toMeta,
  toNotes,
} from "./elements.js";
import { REBUILD_REF, findLosses, reportLoss, reviewWords, textsIn } from "./losses.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { Condition, PartialDate } from "@familia/domain";
import type { Annotation, Coding, Condition as FhirCondition } from "fhir/r4";

export type ConditionInput = RecordInput<Condition>;

const CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical";
const VERIFICATION = "http://terminology.hl7.org/CodeSystem/condition-ver-status";
const CATEGORY = "http://terminology.hl7.org/CodeSystem/condition-category";

const STATUS_CODE: Record<Condition["status"], string | undefined> = {
  active: "active",
  inactive: "inactive",
  resolved: "resolved",
  in_remission: "remission",
  unknown: undefined,
};

// FHIR defines recurrence and relapse as kinds of active.
const STATUS_FROM_CODE: Record<string, Condition["status"]> = {
  active: "active",
  recurrence: "active",
  relapse: "active",
  inactive: "inactive",
  remission: "in_remission",
  resolved: "resolved",
};

const VERIFICATION_CODE: Record<Condition["verificationStatus"], string | undefined> = {
  unconfirmed: "unconfirmed",
  provisional: "provisional",
  differential: "differential",
  confirmed: "confirmed",
  refuted: "refuted",
  entered_in_error: "entered-in-error",
  unknown: undefined,
};

const VERIFICATION_FROM_CODE: Record<string, Condition["verificationStatus"]> = {
  unconfirmed: "unconfirmed",
  provisional: "provisional",
  differential: "differential",
  confirmed: "confirmed",
  refuted: "refuted",
  "entered-in-error": "entered_in_error",
};

type Severity = NonNullable<Condition["severity"]>;

const SEVERITY_CODING: Record<Severity, Coding> = {
  mild: { system: SNOMED, code: "255604002", display: "Mild" },
  moderate: { system: SNOMED, code: "6736007", display: "Moderate" },
  severe: { system: SNOMED, code: "24484000", display: "Severe" },
  unknown: UNKNOWN_CODING,
};

const SEVERITY_FROM_CODE: Record<string, Severity> = {
  "255604002": "mild",
  "6736007": "moderate",
  "24484000": "severe",
};

// FHIR allows an end date only on a condition that is no longer active. For any other
// status the date the user entered travels as a note, marked by its id.
const RESOLVED_NOTE_ID = "resolved-date";
const RESOLVED_NOTE_PREFIX = "Resolved date entered: ";

export function toFhirCondition(record: Condition, ref: PatientRef): FhirCondition {
  return clean({
    ...build(record, ref),
    id: record.id,
    recordedDate: fromTimestamp(record.createdAt),
  });
}

function build(input: ConditionInput, ref: PatientRef): FhirCondition {
  const isError = input.verificationStatus === "entered_in_error";
  const status = toCode(STATUS_CODE, input.status, "Condition.status");
  const verification = toCode(
    VERIFICATION_CODE,
    input.verificationStatus,
    "Condition.verificationStatus",
  );
  const resolved = fromPartialDate(input.resolved);
  const hasEnded = !isError && ["inactive", "resolved", "in_remission"].includes(input.status);
  const notes: Annotation[] = toNotes(input.notes);
  if (resolved && !hasEnded) {
    notes.push({ id: RESOLVED_NOTE_ID, text: `${RESOLVED_NOTE_PREFIX}${resolved}` });
  }

  return clean<FhirCondition>({
    resourceType: "Condition",
    meta: toMeta(input.sensitivity, ref.region, "us-core-condition-problems-health-concerns"),
    // FHIR forbids a clinical status on a record entered in error.
    clinicalStatus:
      status && !isError ? { coding: [{ system: CLINICAL, code: status }] } : undefined,
    verificationStatus: verification
      ? { coding: [{ system: VERIFICATION, code: verification }] }
      : undefined,
    category: [{ coding: [{ system: CATEGORY, code: "problem-list-item" }] }],
    severity: input.severity
      ? { coding: [toCode(SEVERITY_CODING, input.severity, "Condition.severity")] }
      : undefined,
    code: toCodedConcept(input),
    subject: patientReference(ref),
    onsetDateTime: fromPartialDate(input.onset),
    abatementDateTime: hasEnded ? resolved : undefined,
    note: notes,
  });
}

export function fromFhirCondition(resource: FhirCondition): Imported<ConditionInput> {
  assertResourceType(resource, "Condition");
  const notes = resource.note ?? [];
  const dateNote = notes.find((n) => readResolvedNote(n) !== null);
  const input: ConditionInput = {
    ...fromCodedConcept(resource.code),
    status: fromCode(STATUS_FROM_CODE, codeIn(resource.clinicalStatus, CLINICAL)) ?? "unknown",
    verificationStatus:
      fromCode(VERIFICATION_FROM_CODE, codeIn(resource.verificationStatus, VERIFICATION)) ??
      "unknown",
    onset: toPartialDate(resource.onsetDateTime),
    resolved:
      toPartialDate(resource.abatementDateTime) ?? (dateNote ? readResolvedNote(dateNote) : null),
    severity: readSeverity(resource),
    sensitivity: fromMeta(resource.meta),
    notes: fromNotes(notes.filter((n) => n !== dateNote)),
  };

  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF), {
    code: [input.name],
    note: notes.map((n) => n.text),
  });
  reviewWords(losses, "Condition.code", resource.code, input.name);
  // The words of the name count too: "Severe asthma" that is coded as mild, or not at all.
  for (const { path, text } of textsIn("Condition.code", resource.code)) {
    if (namesOtherSeverity(text, input.severity ?? "")) reportLoss(losses, path, "needs_review");
  }
  reviewSeverity(losses, resource, input.severity);
  if (!input.name) losses.push({ path: "Condition.code", kind: "missing" });
  if (input.verificationStatus === "entered_in_error") {
    losses.push({ path: "Condition.verificationStatus", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.subject?.reference ?? null, losses };
}

function readResolvedNote(note: Annotation): PartialDate {
  const isMarked = note.id === RESOLVED_NOTE_ID && note.text.startsWith(RESOLVED_NOTE_PREFIX);
  return isMarked ? toPartialDate(note.text.slice(RESOLVED_NOTE_PREFIX.length)) : null;
}

/** Asks unless all words name the severity we read from the code, and no second code differs. */
function reviewSeverity(
  losses: MappingLoss[],
  { severity }: FhirCondition,
  kept: Condition["severity"],
): void {
  if (!severity || !kept) return;
  for (const { path, text } of textsIn("Condition.severity", severity)) {
    const isNamed = kept !== "unknown" && namesSeverity(text, kept);
    if (!isNamed || namesOtherSeverity(text, kept) || disagree(text, kept)) {
      reportLoss(losses, path, "needs_review");
    }
  }
  severity.coding?.forEach((coding, i) => {
    const other = coding.system === SNOMED && fromCode(SEVERITY_FROM_CODE, coding.code);
    if (other && other !== kept) {
      reportLoss(losses, `Condition.severity.coding[${i}]`, "needs_review");
    }
  });
}

function readSeverity({ severity }: FhirCondition): Condition["severity"] {
  if (!severity) return null;
  return fromCode(SEVERITY_FROM_CODE, codeIn(severity, SNOMED)) ?? "unknown";
}
