// Synthetic bundles for the HL7 validator, made by the package itself: every
// type of record, with every status, answer and kind of date it can have.
// Values come from the domain lists, so a new one is validated without a change here.

import {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  FamilyCondition,
  Immunization,
  LabResult,
  Medication,
  NoValue,
  Relative,
  VisitTimePrecision,
} from "@familia/domain";

import { toBundle, toFhirHealthAnswers } from "../src/index.js";

import * as fx from "./fixtures.js";

import type { Region } from "../src/index.js";
import type { PartialDate } from "@familia/domain";
import type { Bundle } from "fhir/r4";

const PARTIAL_DATES: PartialDate[] = [
  { value: "2019", precision: "year" },
  { value: "2019-05", precision: "month" },
  { value: "2019-05-04", precision: "day" },
  null,
];

export function sampleBundle(region: Region): Bundle {
  let count = 0;
  const withId = <T extends object>(record: T): T => {
    count += 1;
    return { ...record, id: `20000000-0000-4000-8000-${String(count).padStart(12, "0")}` };
  };
  /** The record as it is, then once more for each value of each field. */
  const vary = <T extends object>(record: T, values: { [K in keyof T]?: readonly T[K][] }): T[] => [
    withId(record),
    ...Object.entries(values).flatMap(([field, options]) =>
      (options as readonly unknown[]).map((value) => withId({ ...record, [field]: value })),
    ),
  ];

  const bundle = toBundle({
    patientId: fx.PATIENT_ID,
    region,
    patient: fx.patient,
    timestamp: "2026-02-03T04:05:06.789Z",
    conditions: vary(fx.condition, {
      status: Condition.shape.status.options,
      verificationStatus: Condition.shape.verificationStatus.removeDefault().options,
      severity: [...Condition.shape.severity.unwrap().options, null],
      onset: PARTIAL_DATES,
      resolved: PARTIAL_DATES,
    }),
    medications: vary(fx.medication, {
      status: Medication.shape.status.options,
      startDate: PARTIAL_DATES,
      // Some of these are not certainly after the start date.
      stopDate: PARTIAL_DATES,
      source: ["fhir_import"],
    }),
    // An allergy or a vaccine whose own status is unknown is left out. FHIR
    // requires a status and has no code for "unknown", so the validator rejects
    // it whatever we write. It happens only when an imported record had none.
    allergies: vary(fx.allergy, {
      status: Allergy.shape.status.removeDefault().options.filter((s) => s !== "unknown"),
      verificationStatus: Allergy.shape.verificationStatus.removeDefault().options,
      allergyType: Allergy.shape.allergyType.options,
      severity: [...Allergy.shape.severity.unwrap().options, null],
      firstObserved: PARTIAL_DATES,
    }),
    immunizations: vary(fx.immunization, {
      status: Immunization.shape.status.removeDefault().options.filter((s) => s !== "unknown"),
      administeredAt: PARTIAL_DATES,
    }),
    labResults: [
      ...vary(fx.labResult, {
        status: LabResult.shape.status.options,
        takenOn: PARTIAL_DATES,
        source: ["fhir_import"],
        sensitivity: ["sensitive", "highly_sensitive"],
      }),
      // A number, less than a number, words with and without a unit, and nothing.
      ...["6.7", "<0.5", "1:80", "Negative", null].flatMap((value) => [
        withId({ ...fx.labResult, value }),
        withId({ ...fx.labResult, value, unit: null, unitCode: null, panel: null }),
      ]),
    ],
    encounters: [
      ...vary(fx.encounter, {
        type: Encounter.shape.type.options,
        status: Encounter.shape.status.removeDefault().options,
        setting: Encounter.shape.setting.removeDefault().options,
        sensitivity: Encounter.shape.sensitivity.removeDefault().options,
      }),
      ...VisitTimePrecision.options.map((precision) =>
        withId({
          ...fx.encounter,
          startTime: "2019-01-01T00:00:00.000Z",
          startTimePrecision: precision,
          endTime: null,
        }),
      ),
    ],
    measurements: fx.MEASUREMENTS.map(withId),
    checkIns: vary(fx.checkIn, { cadence: [...CheckIn.shape.cadence.unwrap().options, null] }),
    healthProfile: {
      profileId: fx.PATIENT_ID,
      answers: {},
      familyHistory: vary(fx.relativeIllness, {
        relative: Relative.options,
        condition: FamilyCondition.options,
        ageAtDiagnosis: [...NoValue.options, null],
      }),
    },
  });
  // A person has one answer to a question. Here each has all of them, with an ID for each.
  const answers = fx.EVERY_ANSWER.flatMap((a) =>
    toFhirHealthAnswers(a, { patientId: fx.PATIENT_ID, region }),
  ).map(withId);
  bundle.entry?.push(
    ...answers.map((resource) => ({ fullUrl: `urn:uuid:${resource.id}`, resource })),
  );
  return bundle;
}
