import { AnswerKey } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirCheckIn,
  fromFhirCondition,
  fromFhirEncounter,
  fromFhirFamilyHistory,
  fromFhirHealthAnswer,
  fromFhirImmunization,
  fromFhirMeasurement,
  fromFhirLabReport,
  fromFhirLabResult,
  fromFhirMedication,
  fromFhirPatient,
  isLabObservation,
  isNoKnownAllergy,
  toBundle,
} from "../src/index.js";

import * as fx from "./fixtures.js";
import { sampleBundle } from "./sample-bundles.js";
import { expectValidR4 } from "./schema.js";

import type { BundleInput, MappingLoss } from "../src/index.js";
import type { AllergyIntolerance, Observation, QuestionnaireResponse } from "fhir/r4";

const input: BundleInput = {
  patientId: fx.PATIENT_ID,
  region: "us",
  patient: fx.patient,
  conditions: [fx.condition],
  medications: [fx.medication],
  allergies: [fx.allergy],
  immunizations: [fx.immunization],
  encounters: [fx.encounter],
  checkIns: [fx.checkIn],
  measurements: [fx.weightOfDay],
  healthProfile: {
    profileId: fx.PATIENT_ID,
    answers: { smoking: { state: "answered", value: { status: "never" }, at: fx.ANSWERED_AT } },
    familyHistory: [fx.relativeIllness],
  },
  labResults: [fx.labResult],
  timestamp: "2026-02-03T04:05:06.789Z",
};

function referencesIn(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key === "reference" && typeof item === "string" ? [item] : referencesIn(item),
  );
}

describe("toBundle", () => {
  const bundle = toBundle(input);

  it("is a valid collection with every record, the patient first", () => {
    expectValidR4(bundle);
    expect(bundle.type).toBe("collection");
    expect(bundle.entry?.map((e) => e.resource?.resourceType)).toEqual([
      "Patient",
      "Condition",
      "MedicationStatement",
      "AllergyIntolerance",
      "Immunization",
      "Encounter",
      "QuestionnaireResponse",
      "Observation",
      "Observation",
      "FamilyMemberHistory",
      "Observation",
      "DiagnosticReport",
    ]);
  });

  it("has unique fullUrls, and references that resolve inside the bundle", () => {
    const urls = bundle.entry?.map((e) => e.fullUrl) ?? [];
    expect(new Set(urls).size).toBe(10);
    expect(new Set(urls).size).toBe(11);
    for (const entry of bundle.entry ?? []) {
      const contained = (entry.resource as { contained?: Array<{ id: string }> }).contained ?? [];
      const known = [...urls, ...contained.map((r) => `#${r.id}`)];
      for (const reference of referencesIn(entry.resource)) expect(known).toContain(reference);
    }
    expect(referencesIn(bundle)).toContain(`urn:uuid:${fx.PATIENT_ID}`);
  });

  it("exports a person with no records", () => {
    const empty = toBundle({ patientId: fx.PATIENT_ID, region: "us", patient: fx.patient });
    expectValidR4(empty);
    expect(empty.entry).toHaveLength(1);
    expect(empty).not.toHaveProperty("timestamp");
  });

  it("refuses two records with the same id", () => {
    expect(() => toBundle({ ...input, conditions: [fx.condition, fx.condition] })).toThrow(
      "same id",
    );
  });

  it("refuses a record that belongs to someone else", () => {
    const other = { ...fx.condition, profileId: "0b8f4c1e-5a53-4a53-9d3c-000000000000" };
    expect(() => toBundle({ ...input, conditions: [other] })).toThrow("another profile");
  });

  it("refuses an id that cannot form a fullUrl", () => {
    const record = { ...fx.condition, id: "1" };
    expect(() => toBundle({ ...input, conditions: [record] })).toThrow("not a UUID");
  });
});

describe("the bundles for the HL7 validator", () => {
  it.each(["us", "international"] as const)("%s has every type of record", (region) => {
    const bundle = sampleBundle(region);
    expectValidR4(bundle);
    expect(new Set(bundle.entry?.map((e) => e.resource?.resourceType))).toEqual(
      new Set([
        "Patient",
        "Condition",
        "MedicationStatement",
        "AllergyIntolerance",
        "Immunization",
        "Encounter",
        "QuestionnaireResponse",
        "Observation",
        "FamilyMemberHistory",
        "DiagnosticReport",
      ]),
    );
    expect(JSON.stringify(bundle).includes("/us/core/")).toBe(region === "us");
  });

  it.each(["us", "international"] as const)("%s imports without a review", (region) => {
    const readers = {
      Condition: fromFhirCondition,
      MedicationStatement: fromFhirMedication,
      AllergyIntolerance: (r: AllergyIntolerance) =>
        isNoKnownAllergy(r) ? fromFhirHealthAnswer(r) : fromFhirAllergy(r),
      // A weight can be either. A height and smoking are only ever answers.
      Observation: (r: Observation) => {
        const measured = fromFhirMeasurement(r);
        return measured.reading ? measured : fromFhirHealthAnswer(r);
      },
      Observation: (r: Observation) =>
        isLabObservation(r) ? fromFhirLabResult(r) : fromFhirHealthAnswer(r),
      DiagnosticReport: fromFhirLabReport,
      QuestionnaireResponse: (r: QuestionnaireResponse) =>
        AnswerKey.safeParse(r.item?.[0]?.linkId).success
          ? fromFhirHealthAnswer(r)
          : fromFhirCheckIn(r),
      FamilyMemberHistory: fromFhirFamilyHistory,
      Immunization: fromFhirImmunization,
      Encounter: fromFhirEncounter,
      Patient: fromFhirPatient,
    };
    const reviews = (sampleBundle(region).entry ?? []).flatMap(({ resource }) => {
      const read = readers[resource?.resourceType as keyof typeof readers] as
        | ((r: typeof resource) => { losses: MappingLoss[] })
        | undefined;
      return read ? read(resource).losses.filter((l) => l.kind === "needs_review") : [];
    });
    expect(reviews).toEqual([]);
  });
});
