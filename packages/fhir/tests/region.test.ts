import { describe, expect, it } from "vitest";

import {
  fromFhirPatient,
  toBundle,
  toFhirAllergy,
  toFhirCheckIn,
  toFhirCondition,
  toFhirEncounter,
  toFhirImmunization,
  toFhirMedication,
  toFhirPatient,
} from "../src/index.js";

import * as fx from "./fixtures.js";
import { expectValidR4 } from "./schema.js";

import type { PatientRef } from "../src/index.js";

const US_CORE = "http://hl7.org/fhir/us/core/StructureDefinition/";

const exports = [
  ["patient", (ref: PatientRef) => toFhirPatient(fx.patient, ref), "us-core-patient"],
  [
    "condition",
    (ref: PatientRef) => toFhirCondition(fx.condition, ref),
    "us-core-condition-problems-health-concerns",
  ],
  ["medication", (ref: PatientRef) => toFhirMedication(fx.medication, ref), undefined],
  ["allergy", (ref: PatientRef) => toFhirAllergy(fx.allergy, ref), "us-core-allergyintolerance"],
  [
    "immunization",
    (ref: PatientRef) => toFhirImmunization(fx.immunization, ref),
    "us-core-immunization",
  ],
  ["encounter", (ref: PatientRef) => toFhirEncounter(fx.encounter, ref), "us-core-encounter"],
  [
    "check-in",
    (ref: PatientRef) => toFhirCheckIn(fx.checkIn, ref),
    "us-core-questionnaireresponse",
  ],
] as const;

describe("region", () => {
  it.each(exports)("us: %s names its US Core profile, where there is one", (_n, build, profile) => {
    const resource = build(fx.ref);
    expectValidR4(resource);
    expect(resource.meta?.profile).toEqual(profile && [`${US_CORE}${profile}`]);
  });

  it.each(exports)("international: %s has nothing from US Core", (_name, build) => {
    const resource = build(fx.abroad);
    expectValidR4(resource);
    expect(JSON.stringify(resource)).not.toContain("/us/core/");
  });

  it("applies to the whole bundle", () => {
    const input = {
      patientId: fx.PATIENT_ID,
      patient: fx.patient,
      conditions: [fx.condition],
      encounters: [fx.encounter],
    };
    expect(JSON.stringify(toBundle({ ...input, region: "us" }))).toContain("/us/core/");
    expect(JSON.stringify(toBundle({ ...input, region: "international" }))).not.toContain(
      "/us/core/",
    );
  });

  it("keeps the privacy label in both", () => {
    for (const ref of [fx.ref, fx.abroad]) {
      expect(toFhirCondition(fx.condition, ref).meta?.security?.[0]?.code).toBe("R");
    }
  });

  const allergyWithoutProfile = (ref: PatientRef) =>
    toFhirAllergy({ ...fx.allergy, status: "unknown" }, ref);
  const vaccineWithoutProfile = (ref: PatientRef) =>
    toFhirImmunization({ ...fx.immunization, status: "unknown" }, ref);
  it.each([
    ...exports.map(([name, build]) => [name, build] as const),
    ["allergy with no profile", allergyWithoutProfile] as const,
    ["immunization with no profile", vaccineWithoutProfile] as const,
  ])("refuses a missing or unknown region for a %s", (_name, build) => {
    for (const region of [undefined, "eu", "toString"]) {
      const ref = { patientId: fx.PATIENT_ID, region } as never;
      expect(() => build(ref)).toThrow("region has no FHIR mapping");
    }
  });

  it("reports two different answers for sex at birth", () => {
    const female = toFhirPatient({ ...fx.patient, sexAtBirth: "female" }, fx.ref);
    const male = toFhirPatient({ ...fx.patient, sexAtBirth: "male" }, fx.abroad);
    const both = [...(female.extension ?? []), ...(male.extension ?? [])];
    const imported = fromFhirPatient({ ...female, extension: both });
    expect(imported.sexAtBirth).toBe("female");
    expect(imported.losses).toEqual([
      expect.objectContaining({
        path: expect.stringMatching(/^Patient\.extension\[\d\]/) as string,
        kind: "needs_review",
      }),
    ]);
  });
});
