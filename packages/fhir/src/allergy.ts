import { fromPartialDate, fromTimestamp, toPartialDate } from "./dates.js";
import { disagree, doubtsAllergy, namesOtherSeverity } from "./doubt.js";
import {
  SNOMED,
  UNKNOWN_CODING,
  assertResourceType,
  clean,
  codeIn,
  conceptText,
  fromCode,
  fromCodedConcept,
  fromMeta,
  fromNotes,
  joinTexts,
  patientReference,
  textConcept,
  toCode,
  toCodedConcept,
  toMeta,
  toNotes,
  unknownValue,
} from "./elements.js";
import { REBUILD_REF, findLosses, reportLoss, reviewWords, textsIn } from "./losses.js";
import { withoutDenial } from "./no-known.js";
import { tidy } from "./tidy.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { Allergy } from "@familia/domain";
import type {
  AllergyIntolerance,
  AllergyIntoleranceReaction,
  Annotation,
  CodeableConcept,
} from "fhir/r4";

export type AllergyInput = RecordInput<Allergy>;

const CLINICAL = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical";
const VERIFICATION = "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification";

const STATUS_CODE: Record<Allergy["status"], string | undefined> = {
  active: "active",
  inactive: "inactive",
  resolved: "resolved",
  unknown: undefined,
};

const STATUS_FROM_CODE: Record<string, Allergy["status"]> = {
  active: "active",
  inactive: "inactive",
  resolved: "resolved",
};

const VERIFICATION_CODE: Record<Allergy["verificationStatus"], string | undefined> = {
  unconfirmed: "unconfirmed",
  confirmed: "confirmed",
  refuted: "refuted",
  entered_in_error: "entered-in-error",
  unknown: undefined,
};

const VERIFICATION_FROM_CODE: Record<string, Allergy["verificationStatus"]> = {
  unconfirmed: "unconfirmed",
  confirmed: "confirmed",
  refuted: "refuted",
  "entered-in-error": "entered_in_error",
};

type Category = NonNullable<AllergyIntolerance["category"]>[number];

const CATEGORY_CODE: Record<Allergy["allergyType"], Category | undefined> = {
  drug: "medication",
  food: "food",
  environment: "environment",
  other: undefined,
};

const CATEGORY_FROM_CODE: Record<string, Allergy["allergyType"]> = {
  medication: "drug",
  food: "food",
  environment: "environment",
};

// "unknown" ("not sure") is an answer too, and FHIR has no code for it. A severity with only
// a data-absent-reason is not valid, so it travels as a note, marked by its id. Without a
// severity there is neither: nobody said how severe it is.
const UNSURE_NOTE: Annotation = { id: "severity-unknown", text: "Severity: not known" };
const isUnsureNote = (n: Annotation) => n.id === UNSURE_NOTE.id && n.text === UNSURE_NOTE.text;

// FHIR's severity stops at severe. Anaphylaxis is a coded kind of reaction.
const SEVERITY_CODE: Record<
  NonNullable<Allergy["severity"]>,
  AllergyIntoleranceReaction["severity"]
> = {
  mild: "mild",
  moderate: "moderate",
  severe: "severe",
  anaphylaxis: "severe",
  unknown: undefined,
};

const SEVERITIES_WORST_FIRST = ["severe", "moderate", "mild"] as const;

const ANAPHYLAXIS_CODE = "39579001";
const ANAPHYLAXIS: CodeableConcept = {
  coding: [{ system: SNOMED, code: ANAPHYLAXIS_CODE }],
  text: "Anaphylaxis",
};

export function toFhirAllergy(record: Allergy, ref: PatientRef): AllergyIntolerance {
  return clean({
    ...build(record, ref),
    id: record.id,
    recordedDate: fromTimestamp(record.createdAt),
  });
}

function build(input: AllergyInput, ref: PatientRef): AllergyIntolerance {
  const category = toCode(CATEGORY_CODE, input.allergyType, "Allergy.allergyType");
  const verification = toCode(
    VERIFICATION_CODE,
    input.verificationStatus,
    "Allergy.verificationStatus",
  );
  const status = toCode(STATUS_CODE, input.status, "Allergy.status");
  const isError = input.verificationStatus === "entered_in_error";
  const isUsCore = isError || status !== undefined;

  return clean<AllergyIntolerance>({
    resourceType: "AllergyIntolerance",
    meta: toMeta(
      input.sensitivity,
      ref.region,
      isUsCore ? "us-core-allergyintolerance" : undefined,
    ),
    // Required unless entered in error, when it is forbidden. FHIR has no code
    // for "unknown" here, so the reason for the gap stands in for one.
    clinicalStatus: isError
      ? undefined
      : status
        ? { coding: [{ system: CLINICAL, code: status }] }
        : unknownValue(),
    verificationStatus: verification
      ? { coding: [{ system: VERIFICATION, code: verification }] }
      : undefined,
    category: category ? [category] : undefined,
    code: toCodedConcept({ ...input, name: input.allergen }),
    patient: patientReference(ref),
    onsetDateTime: fromPartialDate(input.firstObserved),
    note: [...toNotes(input.notes), ...(input.severity === "unknown" ? [UNSURE_NOTE] : [])],
    reaction: toReactions(input),
  });
}

function toReactions(input: AllergyInput): AllergyIntoleranceReaction[] {
  const severity = input.severity
    ? toCode(SEVERITY_CODE, input.severity, "Allergy.severity")
    : undefined;
  const described = textConcept(input.reaction);
  const manifestation = [
    ...(input.severity === "anaphylaxis" ? [ANAPHYLAXIS] : []),
    ...(described ? [described] : []),
  ];
  if (manifestation.length === 0 && !severity) return [];
  // A reaction must say what happened, even when only its severity is known.
  if (manifestation.length === 0) manifestation.push({ coding: [UNKNOWN_CODING] });
  return [{ manifestation, severity }];
}

export function fromFhirAllergy(source: AllergyIntolerance): Imported<AllergyInput> {
  assertResourceType(source, "AllergyIntolerance");
  const { resource, wrong } = tidy(source);
  // "No known allergy" is not an allergy, so it gives no name: see isNoKnownAllergy.
  const { concept, isDenied } = withoutDenial(resource.code);
  const { name: allergen, ...standardCode } = fromCodedConcept(concept);
  const reactions = resource.reaction ?? [];
  const manifestations = reactions.flatMap((r) => r.manifestation ?? []);
  const isAnaphylaxis = (c: CodeableConcept) => codeIn(c, SNOMED) === ANAPHYLAXIS_CODE;
  const described = manifestations
    .filter((c) => !isAnaphylaxis(c) || (c.text !== undefined && c.text !== ANAPHYLAXIS.text))
    .map(conceptText);

  const notes = resource.note ?? [];
  const isUnsure = notes.some(isUnsureNote) || reactions.some((r) => r.severity ?? r._severity);

  // One severity for the whole allergy: the worst that was recorded.
  const severity = manifestations.some(isAnaphylaxis)
    ? "anaphylaxis"
    : (SEVERITIES_WORST_FIRST.find((s) => reactions.some((r) => r.severity === s)) ??
      // One that we don't know, or a reason for having none. Otherwise nobody said it.
      (isUnsure ? "unknown" : null));

  const input: AllergyInput = {
    allergen,
    ...standardCode,
    status: fromCode(STATUS_FROM_CODE, codeIn(resource.clinicalStatus, CLINICAL)) ?? "unknown",
    verificationStatus:
      fromCode(VERIFICATION_FROM_CODE, codeIn(resource.verificationStatus, VERIFICATION)) ??
      "unknown",
    allergyType: fromCode(CATEGORY_FROM_CODE, resource.category?.[0]) ?? "other",
    reaction: joinTexts(described, "; "),
    severity,
    firstObserved: toPartialDate(resource.onsetDateTime),
    sensitivity: fromMeta(resource.meta),
    notes: fromNotes(severity === "unknown" ? notes.filter((n) => !isUnsureNote(n)) : notes),
  };

  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF), {
    code: [allergen],
    reaction: described,
    note: notes.map((n) => n.text),
  });
  reviewWords(losses, "AllergyIntolerance.code", resource.code, allergen);
  const reviewSeverity = (path: string, concept: CodeableConcept | undefined) => {
    for (const { path: textPath, text } of textsIn(path, concept)) {
      if (namesOtherSeverity(text, input.severity ?? ""))
        reportLoss(losses, textPath, "needs_review");
    }
  };
  reviewSeverity("AllergyIntolerance.code", resource.code);
  reactions.forEach((reaction, i) => {
    const path = `AllergyIntolerance.reaction[${i}]`;
    reviewWords(losses, `${path}.substance`, reaction.substance, allergen);
    reviewSeverity(`${path}.substance`, reaction.substance);
    reaction.manifestation?.forEach((concept, j) => {
      // Its code sets the severity, whatever the words beside it say.
      const name = isAnaphylaxis(concept) ? "Anaphylaxis" : conceptText(concept);
      reviewWords(losses, `${path}.manifestation[${j}]`, concept, name);
      reviewSeverity(`${path}.manifestation[${j}]`, concept);
    });
    const { description } = reaction;
    const names = joinTexts(reaction.manifestation?.map(conceptText) ?? [], "; ") ?? "";
    if (
      description &&
      (disagree(description, names) || namesOtherSeverity(description, input.severity ?? ""))
    ) {
      reportLoss(losses, `${path}.description`, "needs_review");
    }
  });
  const words = [resource.code?.text, ...(resource.code?.coding ?? []).map((c) => c.display)];
  if (isDenied || words.some(doubtsAllergy))
    reportLoss(losses, "AllergyIntolerance.code", "needs_review");
  for (const path of wrong) reportLoss(losses, path, "needs_review");
  if (!allergen) losses.push({ path: "AllergyIntolerance.code", kind: "missing" });
  if (!resource.category?.length) {
    losses.push({ path: "AllergyIntolerance.category", kind: "missing" });
  }
  if (input.verificationStatus === "entered_in_error") {
    losses.push({ path: "AllergyIntolerance.verificationStatus", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.patient?.reference ?? null, losses };
}
