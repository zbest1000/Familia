// Height, weight and smoking, when the person gave a value. A US Core observation of any of
// them needs one, so "I don't know" and "I'd rather not say" are in screening-answers.ts.

import {
  answerId,
  fromReasonCode,
  importAnswer,
  isPatient,
  reasonConcept,
  sensitivityOf,
} from "./answers.js";
import { fromPartialDate, fromAnswerDate, toPartialDate } from "./dates.js";
import {
  DATA_ABSENT_REASON_CODES,
  SNOMED,
  assertResourceType,
  clean,
  cleanText,
  codeIn,
  fromCode,
  isOneOf,
  patientReference,
  saysOnly,
  toCode,
  toMeta,
  unknownValue,
} from "./elements.js";
import { isLocal, isPlainCoding } from "./other-codes.js";
import { UNIT_NAMES } from "./strict.js";
import { tidy } from "./tidy.js";

import type { AnswerInput, Answered, ImportedAnswer } from "./answers.js";
import type { PatientRef } from "./elements.js";
import type { NoValue, Smoking } from "@familia/domain";
import type { CodeableConcept, Coding, Observation, ObservationComponent, Quantity } from "fhir/r4";

const LOINC = "http://loinc.org";
export const UCUM = "http://unitsofmeasure.org";
const CATEGORIES = "http://terminology.hl7.org/CodeSystem/observation-category";

export type MeasuredKey = "heightCm" | "weightKg" | "smoking";

const KINDS: Record<
  MeasuredKey,
  { loinc: string; text: string; category: string; profile: string; units: Record<string, string> }
> = {
  heightCm: {
    loinc: "8302-2",
    text: "Body height",
    category: "vital-signs",
    profile: "us-core-body-height",
    units: { cm: "cm", in: "[in_i]" },
  },
  weightKg: {
    loinc: "29463-7",
    text: "Body weight",
    category: "vital-signs",
    profile: "us-core-body-weight",
    units: { kg: "kg", lb: "[lb_av]" },
  },
  smoking: {
    loinc: "72166-2",
    text: "Tobacco smoking status",
    category: "social-history",
    profile: "us-core-smokingstatus",
    units: {},
  },
};

const SMOKING_CODE: Record<Smoking["status"], { code: string; text: string }> = {
  never: { code: "266919005", text: "Never smoked" },
  former: { code: "8517006", text: "Smoked before, and stopped" },
  current: { code: "77176002", text: "Smokes" },
};

const SMOKING_FROM_CODE: Record<string, Smoking["status"]> = {
  "266919005": "never",
  "8517006": "former",
  "77176002": "current",
  // These say more than we keep, which the losses show.
  "449868002": "current", // daily
  "428041000124106": "current", // occasionally
  "428061000124105": "current", // light
  "428071000124103": "current", // heavy
};

/** The details of smoking. We found no code for cigarettes a day that fits our question. */
const DETAILS: Record<"perDay" | "years" | "stopped", CodeableConcept> = {
  perDay: { text: "Cigarettes a day" },
  years: { coding: [{ system: LOINC, code: "67741-9" }], text: "Years of smoking" },
  stopped: { coding: [{ system: LOINC, code: "74010-0" }], text: "Date of stopping smoking" },
};

export function toFhirObservation<K extends MeasuredKey>(
  key: K,
  answer: Answered<K>,
  ref: PatientRef,
): Observation {
  const { at, ...said } = answer;
  const input = { answers: { [key]: said }, at } as AnswerInput;
  return clean({ ...build(input, ref), id: answerId(ref.patientId, key) });
}

function build({ answers, at }: AnswerInput, ref: PatientRef): Observation {
  const [key] = Object.keys(answers) as [MeasuredKey];
  const { loinc, text, category, profile } = toCode(KINDS, key, "HealthAnswers");
  const patient = patientReference(ref);
  return clean<Observation>({
    resourceType: "Observation",
    meta: toMeta(sensitivityOf(key), ref.region, profile),
    status: "final",
    category: [{ coding: [{ system: CATEGORIES, code: category }] }],
    code: { coding: [{ system: LOINC, code: loinc }], text },
    subject: patient,
    // Nobody measured or checked it: the person said it.
    performer: [patient],
    effectiveDateTime: at ? fromAnswerDate(at) : undefined,
    _effectiveDateTime: at ? undefined : unknownValue(),
    ...toValue(answers),
  });
}

function toValue({ heightCm, weightKg, smoking }: AnswerInput["answers"]): Partial<Observation> {
  if (heightCm?.state === "answered") {
    return { valueQuantity: toQuantity("heightCm", heightCm.typed) };
  }
  if (weightKg?.state === "answered") {
    return { valueQuantity: toQuantity("weightKg", weightKg.typed) };
  }
  if (smoking?.state !== "answered") throw new TypeError("an observation needs a value");
  const { status, perDay, years, stopped } = smoking.value;
  const { code, text } = toCode(SMOKING_CODE, status, "smoking.status");
  const detail = <T extends number | object>(
    concept: CodeableConcept,
    value: T | NoValue | undefined,
    toFhir: (value: T) => Partial<ObservationComponent>,
  ): ObservationComponent[] => {
    if (value === undefined) return [];
    if (typeof value === "string") {
      return [{ code: concept, dataAbsentReason: reasonConcept(value) }];
    }
    return [{ code: concept, ...toFhir(value) }];
  };
  return {
    valueCodeableConcept: { coding: [{ system: SNOMED, code }], text },
    component: [
      ...detail(DETAILS.perDay, perDay, (valueInteger) => ({ valueInteger })),
      ...detail(DETAILS.years, years, (value) => ({
        valueQuantity: { value, unit: "years", system: UCUM, code: "a" },
      })),
      ...detail(DETAILS.stopped, stopped, (date) => ({ valueDateTime: fromPartialDate(date) })),
    ],
  };
}

/** As typed. A conversion would add digits that nobody gave. */
function toQuantity(key: MeasuredKey, typed: { value: number; unit: string }): Quantity {
  const code = toCode(toCode(KINDS, key, "HealthAnswers").units, typed.unit, "unit");
  return { value: typed.value, unit: typed.unit, system: UCUM, code };
}

/** Published names of the codes above, and usual words for them. */
const CODE_NAMES: Record<MeasuredKey, readonly string[]> = {
  heightCm: ["body height", "body height measured", "height"],
  weightKg: ["body weight", "body weight measured", "weight"],
  smoking: ["tobacco smoking status", "tobacco smoking status nhis", "smoking status"],
};
const SMOKING_NAMES: Record<Smoking["status"], readonly string[]> = {
  never: ["never", "never smoked", "never smoked tobacco", "never smoker"],
  former: ["former", "former smoker", "ex-smoker", "smoked before, and stopped"],
  current: [
    ...[
      "current",
      "smokes",
      "smoker",
      "current smoker",
      "smoker, current",
      "smokes tobacco daily",
      "current every day smoker",
    ],
    ...["occasional tobacco smoker", "current some day smoker", "light tobacco smoker"],
    ...["heavy tobacco smoker"],
  ],
};
const DETAIL_NAMES: Record<keyof typeof DETAILS, readonly string[]> = {
  perDay: [],
  years: ["smoking tobacco use duration"],
  stopped: ["date quit tobacco smoking"],
};

/** Which words may stand beside the codes of this answer. */
function namesFor(key: MeasuredKey, resource: Observation) {
  const unit = resource.valueQuantity?.code;
  const status = fromCode(SMOKING_FROM_CODE, codeIn(resource.valueCodeableConcept, SNOMED));
  const details = (resource.component ?? []).map(({ code, valueQuantity }, i) => {
    const [detail] =
      Object.entries(DETAILS).find(
        ([, { coding }]) => coding && codeIn(code, LOINC) === coding[0]?.code,
      ) ?? [];
    return {
      [`component[${i}].code`]: fromCode(DETAIL_NAMES, detail),
      [`component[${i}].valueQuantity.unit`]: fromCode(UNIT_NAMES, valueQuantity?.code),
    };
  });
  return {
    code: toCode(CODE_NAMES, key, "HealthAnswers"),
    "valueQuantity.unit": fromCode(UNIT_NAMES, unit),
    valueCodeableConcept: status && toCode(SMOKING_NAMES, status, "smoking.status"),
    ...Object.assign({}, ...details),
  } as Record<string, readonly string[] | undefined>;
}

/** Whether a second code asks the same. */
function isSameQuestion(coding: Coding, key: MeasuredKey): boolean {
  return isSame(coding, toCode(CODE_NAMES, key, "HealthAnswers"));
}

/** Whether a second code says the same status. */
function isSameStatus(coding: Coding, status: Smoking["status"]): boolean {
  const names = toCode(SMOKING_NAMES, status, "smoking.status");
  if (coding.system !== SNOMED) return isSame(coding, names);
  const isSameCode = fromCode(SMOKING_FROM_CODE, coding.code) === status;
  return isPlainCoding(coding) && isSameCode && saysOnly(coding.display, names);
}

/** Its words must be on the list. Without words, only a system's own code passes. */
function isSame(coding: Coding, names: readonly string[]): boolean {
  const { display } = coding;
  const hasWords = cleanText(display) !== undefined;
  return isPlainCoding(coding) && (hasWords ? isOneOf(display ?? "", names) : isLocal(coding));
}

export function fromFhirObservation(source: Observation): ImportedAnswer {
  assertResourceType(source, "Observation");
  const { resource, wrong } = tidy(source);
  // It can be the second code: "Body height --lying" and then "Body height".
  const key = (Object.keys(KINDS) as MeasuredKey[]).find((k) =>
    resource.code?.coding?.some(
      ({ system, code }) => system === LOINC && code === toCode(KINDS, k, "HealthAnswers").loinc,
    ),
  );
  const value = key && (key === "smoking" ? readSmoking(resource) : readQuantity(key, resource));
  return importAnswer({
    resource,
    wrong,
    // Without a value that we can read, it is still about our question, so a person looks.
    answers: key && { [key]: { state: "answered", ...value } },
    at: resource.effectiveDateTime,
    dateField: "effectiveDateTime",
    rebuild: (input, ref) => ({
      ...build(input, ref),
      // Whom a receiver would call the patient has another name here.
      performer: isPatient(resource.performer?.[0], resource.subject)
        ? resource.performer?.slice(0, 1)
        : undefined,
    }),
    harmless: {
      fields: ["category"],
      names: key ? namesFor(key, resource) : {},
      isFine: (path, value) => {
        const status = fromCode(SMOKING_FROM_CODE, codeIn(resource.valueCodeableConcept, SNOMED));
        // "Smokes daily" is kept as "smokes".
        const codings = resource.valueCodeableConcept?.coding ?? [];
        if (codings.some((_, i) => path === `valueCodeableConcept.coding[${i}].code`)) {
          return fromCode(SMOKING_FROM_CODE, String(value)) === status;
        }
        const [, concept] = /^(\w+)\.coding\[\d+\]$/.exec(path) ?? [];
        if (concept === "code") return key !== undefined && isSameQuestion(value as Coding, key);
        return (
          concept === "valueCodeableConcept" &&
          status !== undefined &&
          isSameStatus(value as Coding, status)
        );
      },
    },
  });
}

function readQuantity(key: MeasuredKey, { valueQuantity }: Observation) {
  const { value, system, code } = valueQuantity ?? {};
  const [unit] =
    Object.entries(toCode(KINDS, key, "HealthAnswers").units).find(([, c]) => c === code) ?? [];
  // A "less than" is not a height.
  if (!unit || system !== UCUM || value === undefined || valueQuantity?.comparator) return null;
  return { typed: { value, unit } };
}

function readSmoking({ valueCodeableConcept, component = [] }: Observation) {
  const status = fromCode(SMOKING_FROM_CODE, codeIn(valueCodeableConcept, SNOMED));
  if (!status) return null;
  const find = ({ coding, text }: CodeableConcept) =>
    component.find(({ code }: { code?: CodeableConcept }) =>
      coding ? codeIn(code, LOINC) === coding[0]?.code : !code?.coding && code?.text === text,
    );
  const reason = (c: ObservationComponent | undefined) =>
    fromReasonCode(codeIn(c?.dataAbsentReason, DATA_ABSENT_REASON_CODES));

  const [perDay, years, stopped] = [
    find(DETAILS.perDay),
    find(DETAILS.years),
    find(DETAILS.stopped),
  ];
  const inYears = years?.valueQuantity?.system === UCUM && years.valueQuantity.code === "a";
  return {
    value: clean({
      status,
      perDay: perDay?.valueInteger ?? reason(perDay),
      years: (inYears ? years.valueQuantity?.value : undefined) ?? reason(years),
      stopped: toPartialDate(stopped?.valueDateTime) ?? reason(stopped),
    }),
  };
}
