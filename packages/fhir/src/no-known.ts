// "No known allergies", as FHIR R4 and US Core prefer it: an AllergyIntolerance with a code of
// its own, and not an empty list.

import { answerId, importAnswer, isPatient, sensitivityOf } from "./answers.js";
import { fromTimestamp } from "./dates.js";
import {
  SNOMED,
  assertResourceType,
  clean,
  codeIn,
  patientReference,
  toMeta,
  unknownValue,
} from "./elements.js";

import type { AnswerInput, Answered, ImportedAnswer } from "./answers.js";
import type { PatientRef } from "./elements.js";
import type { AllergyIntolerance, CodeableConcept } from "fhir/r4";

const NO_KNOWN_ALLERGY = "716186003";

/** SNOMED CT codes that say that there is no allergy, or none of some kind. */
const DENIALS = new Set([
  NO_KNOWN_ALLERGY,
  "160244002", // no known allergies
  "409137002", // drugs
  "429625007", // food
  "428607008", // the environment
  "428197003", // insects
  "716184000", // latex
  "1003774007", // latex from the rubber tree
  "716220001", // animals
]);

/** Such a code is never the name of an allergy. */
export function deniesAllergy(concept: CodeableConcept | undefined): boolean {
  return (concept?.coding ?? []).some((c) => c.system === SNOMED && DENIALS.has(c.code ?? ""));
}

/** Read it with `fromFhirNoKnownAllergy` then, and not as an allergy. */
export function isNoKnownAllergy({ code }: AllergyIntolerance): boolean {
  return codeIn(code, SNOMED) === NO_KNOWN_ALLERGY;
}

export function toFhirNoKnownAllergy(
  { at }: Pick<Answered<"noAllergies">, "at">,
  ref: PatientRef,
): AllergyIntolerance {
  return clean({ ...build({ at }, ref), id: answerId(ref.patientId, "noAllergies") });
}

function build({ at }: Pick<AnswerInput, "at">, ref: PatientRef): AllergyIntolerance {
  const patient = patientReference(ref);
  const status = (kind: string, code: string) => ({
    coding: [{ system: `http://terminology.hl7.org/CodeSystem/allergyintolerance-${kind}`, code }],
  });
  return clean<AllergyIntolerance>({
    resourceType: "AllergyIntolerance",
    meta: toMeta(sensitivityOf("noAllergies"), ref.region, "us-core-allergyintolerance"),
    clinicalStatus: status("clinical", "active"),
    // US Core asks for this when the patient was asked and said that there are none.
    verificationStatus: status("verification", "confirmed"),
    code: {
      coding: [{ system: SNOMED, code: NO_KNOWN_ALLERGY }],
      text: "No known allergies, said by the patient",
    },
    patient,
    asserter: patient,
    recordedDate: at ? fromTimestamp(at) : undefined,
    _recordedDate: at ? undefined : unknownValue(),
  });
}

export function fromFhirNoKnownAllergy(resource: AllergyIntolerance): ImportedAnswer {
  assertResourceType(resource, "AllergyIntolerance");
  const answers = isNoKnownAllergy(resource)
    ? { noAllergies: { state: "answered", value: true } }
    : {};
  const said = { answers, at: resource.recordedDate };
  const imported = importAnswer(resource, said, "recordedDate", (input, ref) => ({
    ...build(input, ref),
    asserter: isPatient(resource.asserter, resource.patient) ? resource.asserter : undefined,
  }));
  if (codeIn(resource.verificationStatus, VERIFICATION) === "entered-in-error") {
    const path = "AllergyIntolerance.verificationStatus";
    imported.losses.push({ path, kind: "entered_in_error" });
  }
  return imported;
}
const VERIFICATION = "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification";
