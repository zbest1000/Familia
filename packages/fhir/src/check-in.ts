import { fromTimestamp, toTimestamp } from "./dates.js";
import {
  assertResourceType,
  clean,
  cleanText,
  fromCode,
  patientReference,
  toCode,
  toMeta,
  unknownValue,
} from "./elements.js";
import { REBUILD_REF, findLosses } from "./losses.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { CheckIn } from "@familia/domain";
import type { QuestionnaireResponse, QuestionnaireResponseItemAnswer } from "fhir/r4";

/** Cadence and time are null when a response from elsewhere does not have them. */
export type CheckInInput = Omit<RecordInput<CheckIn>, "cadence" | "scoredAt"> & {
  cadence: CheckIn["cadence"] | null;
  scoredAt: string | null;
};

// Identifies our check-in form. It is a fixed name, not an address: the form is
// not published. Never change it, or earlier exports stop being recognised.
const CHECK_IN_FORM = "urn:uuid:e751b428-a40f-4a40-a16b-df1d91dad0ba";

const CADENCE_TEXT: Record<CheckIn["cadence"], string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

const CADENCE_FROM_TEXT: Record<string, CheckIn["cadence"]> = {
  Daily: "daily",
  Weekly: "weekly",
  Monthly: "monthly",
};

const QUESTIONS = {
  cadence: "How often the check-in is done",
  physical: "Physical, from 1 to 10",
  mental: "Mental, from 1 to 10",
  energy: "Energy, from 1 to 10",
  pain: "Pain, from 1 to 10",
  symptoms: "Symptoms",
  freeText: "Notes",
};

type Question = keyof typeof QUESTIONS;

export function toFhirCheckIn(record: CheckIn, ref: PatientRef): QuestionnaireResponse {
  return clean({ ...build(record, ref), id: record.id });
}

function isScore(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 10;
}

function toScore(value: number | null, field: string): number | undefined {
  if (value === null) return undefined;
  if (!isScore(value)) {
    throw new RangeError(`CheckIn.${field} is not a whole number from 1 to 10`);
  }
  return value;
}

function build(input: CheckInInput, ref: PatientRef): QuestionnaireResponse {
  const cadence = input.cadence && toCode(CADENCE_TEXT, input.cadence, "CheckIn.cadence");
  const answers: Record<Question, QuestionnaireResponseItemAnswer[]> = {
    cadence: [{ valueString: cadence ?? undefined }],
    physical: [{ valueInteger: toScore(input.physical, "physical") }],
    mental: [{ valueInteger: toScore(input.mental, "mental") }],
    energy: [{ valueInteger: toScore(input.energy, "energy") }],
    pain: [{ valueInteger: toScore(input.pain, "pain") }],
    symptoms: input.symptoms.map((symptom) => ({ valueString: cleanText(symptom) })),
    freeText: [{ valueString: cleanText(input.freeText) }],
  };

  return clean<QuestionnaireResponse>({
    resourceType: "QuestionnaireResponse",
    meta: toMeta("standard", ref.region, "us-core-questionnaireresponse"),
    questionnaire: CHECK_IN_FORM,
    status: "completed",
    subject: patientReference(ref),
    authored: input.scoredAt ? fromTimestamp(input.scoredAt) : undefined,
    _authored: input.scoredAt ? undefined : unknownValue(),
    item: Object.entries(answers)
      .map(([linkId, answer]) => ({ linkId, answer: clean({ answer }).answer }))
      .filter(({ answer }) => answer !== undefined)
      .map(({ linkId, answer }) => ({ linkId, text: QUESTIONS[linkId as Question], answer })),
  });
}

export function fromFhirCheckIn(resource: QuestionnaireResponse): Imported<CheckInInput> {
  assertResourceType(resource, "QuestionnaireResponse");
  // Another form may use the same ids for different questions.
  const items = resource.questionnaire === CHECK_IN_FORM ? resource.item : undefined;
  const answersTo = (question: Question) =>
    items?.find((item) => item.linkId === question)?.answer ?? [];
  const score = (question: Question) => {
    const value = answersTo(question)[0]?.valueInteger;
    return value !== undefined && isScore(value) ? value : null;
  };

  const input: CheckInInput = {
    cadence: fromCode(CADENCE_FROM_TEXT, answersTo("cadence")[0]?.valueString) ?? null,
    scoredAt: toTimestamp(resource.authored),
    physical: score("physical"),
    mental: score("mental"),
    energy: score("energy"),
    pain: score("pain"),
    symptoms: answersTo("symptoms")
      .map((answer) => cleanText(answer.valueString))
      .filter((symptom): symptom is string => symptom !== undefined),
    freeText: cleanText(answersTo("freeText")[0]?.valueString) ?? null,
  };

  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF));
  if (!input.cadence) losses.push({ path: "QuestionnaireResponse.item", kind: "missing" });
  if (!input.scoredAt) losses.push({ path: "QuestionnaireResponse.authored", kind: "missing" });
  if (resource.status === "entered-in-error") {
    losses.push({ path: "QuestionnaireResponse.status", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.subject?.reference ?? null, losses };
}
