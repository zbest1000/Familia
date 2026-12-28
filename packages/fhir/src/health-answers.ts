// Which resource holds which answer. The table is in the README.

import { fromFhirNoKnownAllergy, toFhirNoKnownAllergy } from "./no-known.js";
import { fromFhirObservation, toFhirObservation } from "./observation.js";
import { fromFhirScreeningAnswer, toFhirScreeningAnswer } from "./screening-answers.js";

import type { AnswerTo, ExportedKey, ImportedAnswer } from "./answers.js";
import type { PatientRef } from "./elements.js";
import type { HealthAnswers } from "@familia/domain";
import type { AllergyIntolerance, Observation, QuestionnaireResponse } from "fhir/r4";

type AnswerResource = AllergyIntolerance | Observation | QuestionnaireResponse;

/** One resource for each answer. Sex at birth is not among them: it is part of Patient. */
export function toFhirHealthAnswers(answers: HealthAnswers, ref: PatientRef): AnswerResource[] {
  const { sexAtBirth: _onPatient, heightCm, weightKg, smoking, noAllergies, ...others } = answers;
  const respond = <K extends ExportedKey>(key: K, answer: AnswerTo<K> | undefined) =>
    answer ? [toFhirScreeningAnswer(key, answer, ref)] : [];
  return [
    ...(heightCm?.state === "answered"
      ? [toFhirObservation("heightCm", heightCm, ref)]
      : respond("heightCm", heightCm)),
    ...(weightKg?.state === "answered"
      ? [toFhirObservation("weightKg", weightKg, ref)]
      : respond("weightKg", weightKg)),
    ...(smoking?.state === "answered"
      ? [toFhirObservation("smoking", smoking, ref)]
      : respond("smoking", smoking)),
    ...(noAllergies?.state === "answered"
      ? [toFhirNoKnownAllergy(noAllergies, ref)]
      : respond("noAllergies", noAllergies)),
    ...respond("organs", others.organs),
    ...respond("noMedications", others.noMedications),
    ...respond("noConditions", others.noConditions),
    ...respond("hadCancer", others.hadCancer),
    ...respond("riskGene", others.riskGene),
    ...respond("familyHistoryNone", others.familyHistoryNone),
  ];
}

/** At most one answer. An importer reads an allergy with `fromFhirAllergy`, and not with this. */
export function fromFhirHealthAnswer(resource: AnswerResource): ImportedAnswer {
  switch (resource.resourceType) {
    case "AllergyIntolerance":
      return fromFhirNoKnownAllergy(resource);
    case "Observation":
      return fromFhirObservation(resource);
    case "QuestionnaireResponse":
      return fromFhirScreeningAnswer(resource);
  }
}
