// The answers that no other resource holds, one response for each, because each has its own
// date and privacy label. That includes every "I don't know" and "I'd rather not say".

import { answerId, importAnswer, readReason, reasonExtension, sensitivityOf } from "./answers.js";
import { fromTimestamp } from "./dates.js";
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

import type { AnswerInput, AnswerTo, ExportedKey, ImportedAnswer } from "./answers.js";
import type { PatientRef } from "./elements.js";
import type { NoValue, Organ } from "@familia/domain";
import type {
  QuestionnaireResponse,
  QuestionnaireResponseItem,
  QuestionnaireResponseItemAnswer,
} from "fhir/r4";

// Identifies our health questions. It is a fixed name, not an address: the form is not
// published. Never change it, or earlier exports stop being recognised.
const HEALTH_QUESTIONS = "urn:uuid:2f6c5a0e-8f0b-4c57-9b1e-6a7d3c9e4b12";

/** Worded so that "true" says the same as our answer. */
const QUESTIONS: Record<ExportedKey, string> = {
  organs: "Organs that the person has: cervix, uterus, ovaries, breasts, prostate",
  heightCm: "Height",
  weightKg: "Weight",
  noAllergies: "Has no known allergies",
  noMedications: "Takes no medications",
  noConditions: "Has no health conditions",
  smoking: "Smoking",
  hadCancer: "Has or had cancer",
  riskGene: "Has a gene that raises the risk of cancer",
  familyHistoryNone: "No parent, sibling or child had breast, ovarian or colorectal cancer",
};
const WHICH = { hadCancer: "Which kind of cancer", riskGene: "Which gene" };

// Words, because we have not found one list of codes for "has this organ".
const ORGAN_TEXT: Record<Organ, string> = {
  cervix: "Cervix",
  uterus: "Uterus",
  ovaries: "Ovaries",
  breasts: "Breasts",
  prostate: "Prostate",
};
const ORGAN_FROM_TEXT = Object.fromEntries(
  Object.entries(ORGAN_TEXT).map(([organ, text]) => [text, organ]),
);
const NO_ORGAN = "None of these";

export function toFhirScreeningAnswer<K extends ExportedKey>(
  key: K,
  answer: AnswerTo<K>,
  ref: PatientRef,
): QuestionnaireResponse {
  const { at, ...said } = answer;
  const input = { answers: { [key]: said }, at } as AnswerInput;
  return clean({ ...build(input, ref), id: answerId(ref.patientId, key) });
}

function build({ answers, at }: AnswerInput, ref: PatientRef): QuestionnaireResponse {
  const [key] = Object.keys(answers) as [ExportedKey];
  return clean<QuestionnaireResponse>({
    resourceType: "QuestionnaireResponse",
    meta: toMeta(sensitivityOf(key), ref.region, "us-core-questionnaireresponse"),
    questionnaire: HEALTH_QUESTIONS,
    status: "completed",
    subject: patientReference(ref),
    authored: at ? fromTimestamp(at) : undefined,
    _authored: at ? undefined : unknownValue(),
    item: [
      { linkId: key, text: toCode(QUESTIONS, key, "HealthAnswers"), answer: toAnswers(answers) },
    ],
  });
}

const noValue = (reason: NoValue): QuestionnaireResponseItemAnswer[] => [
  { extension: [reasonExtension(reason)] },
];

function toAnswers(answers: AnswerInput["answers"]): QuestionnaireResponseItemAnswer[] {
  const [answer] = Object.values(answers);
  if (answer && answer.state !== "answered") return noValue(answer.state);

  const { organs, hadCancer, riskGene, noMedications, noConditions, familyHistoryNone } = answers;
  if (organs?.state === "answered") {
    const names = organs.value.map((organ) => toCode(ORGAN_TEXT, organ, "organs"));
    return (names.length > 0 ? names : [NO_ORGAN]).map((valueString) => ({ valueString }));
  }
  if (hadCancer?.state === "answered") {
    return withWhich("hadCancer", hadCancer.value.had, hadCancer.value.which);
  }
  if (riskGene?.state === "answered") {
    return withWhich("riskGene", riskGene.value.has, riskGene.value.which);
  }
  if (noMedications ?? noConditions ?? familyHistoryNone) return [{ valueBoolean: true }];
  throw new TypeError("this answer belongs in another resource");
}

function withWhich(
  key: keyof typeof WHICH,
  valueBoolean: boolean,
  which: string[] | string | undefined,
): QuestionnaireResponseItemAnswer[] {
  if (which === undefined) return [{ valueBoolean }];
  const answer =
    which === "unknown" || which === "declined"
      ? noValue(which)
      : [which].flat().map((name) => ({ valueString: cleanText(name) }));
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  return [{ valueBoolean, item: [{ linkId: `${key}.which`, text: WHICH[key], answer }] }];
}

export function fromFhirScreeningAnswer(resource: QuestionnaireResponse): ImportedAnswer {
  assertResourceType(resource, "QuestionnaireResponse");
  // Another form may use the same ids for different questions.
  const item = resource.questionnaire === HEALTH_QUESTIONS ? resource.item?.[0] : undefined;
  const said = { answers: item ? readItem(item) : {}, at: resource.authored };
  return importAnswer(resource, said, "authored", build);
}

function readItem({ linkId, answer = [] }: QuestionnaireResponseItem): object {
  if (!Object.hasOwn(QUESTIONS, linkId)) return {};
  const [first] = answer;
  const state = readReason(first?.extension);
  if (state) return { [linkId]: { state } };
  const value = readValue(linkId as ExportedKey, answer);
  return value === undefined ? {} : { [linkId]: { state: "answered", value } };
}

/** Whether the value is one that we take is checked afterwards. */
function readValue(key: ExportedKey, answer: QuestionnaireResponseItemAnswer[]): unknown {
  const [first] = answer;
  if (key === "organs") {
    const names = answer.map((a) => a.valueString);
    if (names.length === 1 && names[0] === NO_ORGAN) return [];
    return names.map((name) => fromCode(ORGAN_FROM_TEXT, name) ?? null);
  }
  if (key !== "hadCancer" && key !== "riskGene") return first?.valueBoolean;

  const answers = first?.item?.find((i) => i.linkId === `${key}.which`)?.answer ?? [];
  const names = answers.flatMap((a) => cleanText(a.valueString) ?? []);
  const which =
    readReason(answers[0]?.extension) ??
    (names.length === 0 ? undefined : key === "riskGene" ? names[0] : names);
  return clean({ [key === "hadCancer" ? "had" : "has"]: first?.valueBoolean, which });
}
