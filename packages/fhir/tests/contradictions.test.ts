import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirCondition,
  fromFhirMedication,
  fromFhirPatient,
  toFhirAllergy,
  toFhirCondition,
  toFhirMedication,
  toFhirPatient,
} from "../src/index.js";

import * as fx from "./fixtures.js";

import type { MappingLoss } from "../src/index.js";
import type { CodeableConcept, Dosage, Extension, MedicationRequest, Quantity } from "fhir/r4";

// When two parts of a record disagree, the import asks a person.

const { ref } = fx;
const reviewsOf = ({ losses }: { losses: MappingLoss[] }) =>
  losses.filter((l) => l.kind === "needs_review").map((l) => l.path);

describe("a status that its own words question or deny", () => {
  const TERMINOLOGY = "http://terminology.hl7.org/CodeSystem/";
  const elements = [
    ["Condition", "clinicalStatus", "condition-clinical", "active", "Active"],
    ["Condition", "clinicalStatus", "condition-clinical", "inactive", "Inactive"],
    ["Condition", "verificationStatus", "condition-ver-status", "confirmed", "Confirmed"],
    ["AllergyIntolerance", "clinicalStatus", "allergyintolerance-clinical", "active", "Active"],
    [
      "AllergyIntolerance",
      "verificationStatus",
      "allergyintolerance-verification",
      "confirmed",
      "Confirmed",
    ],
  ] as const;
  const review = (type: (typeof elements)[number][0], field: string, value: CodeableConcept) => {
    const imported =
      type === "Condition"
        ? fromFhirCondition({ ...toFhirCondition(fx.condition, ref), [field]: value })
        : fromFhirAllergy({ ...toFhirAllergy(fx.allergy, ref), [field]: value });
    return reviewsOf(imported).filter((path) => path.startsWith(`${type}.${field}`));
  };

  it.each(elements)("%s %s (%s) %s", (type, field, system, code, word) => {
    const coding = { system: `${TERMINOLOGY}${system}`, code };
    expect(review(type, field, { coding: [{ ...coding, display: word }], text: word })).toEqual([]);
    for (const words of [
      `${word}?`,
      `${word} ?`,
      `${word}？`,
      `Not ${word}`,
      `not ${word.toLowerCase()}`,
      `No longer ${word}`,
      `NO LONGER ${word.toUpperCase()}`,
      `${word} - ruled out`,
      `${word}: isn't`,
      `${word}: isn’t`,
      `Never ${word}`,
    ]) {
      expect(review(type, field, { coding: [{ ...coding, display: words }] }), words).toEqual([
        `${type}.${field}.coding[0].display`,
      ]);
      expect(review(type, field, { coding: [coding], text: words }), words).toEqual([
        `${type}.${field}.text`,
      ]);
      // The same doubtful words twice do not confirm each other.
      const twice = { coding: [{ ...coding, display: words }], text: words };
      expect(review(type, field, twice), words).toHaveLength(2);
    }
  });
});

describe("sex at birth", () => {
  const GENDER = "http://hl7.org/fhir/administrative-gender";
  const LOINC = "http://loinc.org";
  const BIRTH_SEX = "http://hl7.org/fhir/us/core/StructureDefinition/us-core-birthsex";
  const international = (value: CodeableConcept): Extension => ({
    url: "http://hl7.org/fhir/StructureDefinition/individual-recordedSexOrGender",
    extension: [
      { url: "value", valueCodeableConcept: value },
      { url: "type", valueCodeableConcept: { coding: [{ system: LOINC, code: "76689-9" }] } },
    ],
  });
  const importAll = (...extension: Extension[]) =>
    fromFhirPatient({ ...toFhirPatient({ ...fx.patient, sexAtBirth: null }, ref), extension });
  const female = { system: GENDER, code: "female" };

  it.each([
    { system: "http://snomed.info/sct", code: "1" },
    { system: GENDER, code: "other" },
    { display: "Undetermined" },
  ])("asks for a review of a second coding we do not map: %o", (other) => {
    for (const coding of [
      [female, other],
      [other, female],
    ]) {
      const imported = importAll(international({ coding }));
      expect(imported.sexAtBirth).toBe("female");
      expect(reviewsOf(imported)).not.toEqual([]);
    }
  });

  it("asks for a review when the words question or deny the code", () => {
    for (const text of ["Female?", "Not female", "No longer female"]) {
      expect(reviewsOf(importAll(international({ coding: [female], text })))).not.toEqual([]);
    }
    expect(reviewsOf(importAll(international({ coding: [female], text: "Female" })))).toEqual([]);
  });

  it("asks for a review of a US code we do not map, also beside one that we do", () => {
    const unmapped = { url: BIRTH_SEX, valueCode: "X" };
    expect(reviewsOf(importAll(unmapped)).join()).toContain("Patient.extension[0]");
    const both = importAll(international({ coding: [female] }), unmapped);
    expect(both.sexAtBirth).toBe("unknown");
    expect(reviewsOf(both).some((path) => path.startsWith("Patient.extension[1]"))).toBe(true);
  });
});

describe("the dose of a medicine", () => {
  const {
    contained: _contained,
    derivedFrom: _from,
    ...statement
  } = toFhirMedication(fx.medication, ref);
  const quantity = (value: number, unit = "mg"): Dosage => ({
    doseAndRate: [{ doseQuantity: { value, unit } }],
  });
  const prescribed = (dosageInstruction: Dosage[]): MedicationRequest => ({
    resourceType: "MedicationRequest",
    id: "rx",
    status: "active",
    intent: "order",
    subject: statement.subject,
    requester: { display: "Dr. Example" },
    dosageInstruction,
  });
  const PRESCRIPTION = "MedicationStatement.contained[0].dosageInstruction";
  const importWith = (dosage: Dosage[], instruction: Dosage[]) =>
    fromFhirMedication({
      ...statement,
      basedOn: [{ reference: "#rx" }],
      contained: [prescribed(instruction)],
      dosage,
    }).losses.filter((l) => l.path.includes("dosage"));

  it.each<[string, Dosage[], Dosage[]]>([
    ["value", [quantity(10)], [quantity(20)]],
    ["unit", [quantity(10, "mg")], [quantity(10, "mL")]],
    [
      "unit code",
      [{ doseAndRate: [{ doseQuantity: { value: 1, unit: "x", system: "u", code: "mg" } }] }],
      [{ doseAndRate: [{ doseQuantity: { value: 1, unit: "x", system: "u", code: "g" } }] }],
    ],
    ["text", [{ text: "1 tablet" }], [{ text: "2 tablets" }]],
    ["sign in the text", [{ text: "1-2 tablets" }], [{ text: "1/2 tablets" }]],
    [
      "text beside the same value",
      [{ ...quantity(10), text: "in the morning" }],
      [{ ...quantity(10), text: "in the evening" }],
    ],
    ["form, so it cannot be compared", [{ text: "as directed" }], [quantity(10)]],
    ["number of dosages", [quantity(10)], [quantity(10), quantity(10)]],
  ])("asks for a review when the prescription has another %s", (_what, dosage, instruction) => {
    expect(importWith(dosage, instruction)).toContainEqual({
      path: PRESCRIPTION,
      kind: "needs_review",
    });
  });

  it.each<[string, Dosage[], Dosage[]]>([
    ["value and unit", [quantity(10)], [quantity(10)]],
    ["text", [{ text: "1 tablet" }], [{ text: " 1  Tablet" }]],
    ["value, with text on one side", [{ ...quantity(10), text: "10 mg" }], [quantity(10)]],
  ])("does not when the prescription has the same %s", (_what, dosage, instruction) => {
    expect(importWith(dosage, instruction)).toEqual([{ path: PRESCRIPTION, kind: "dropped" }]);
  });

  it.each<[string, Dosage]>([
    ["only a route", { route: { text: "by mouth" } }],
    ["only a frequency", { timing: { code: { text: "daily" } } }],
    ["a unit without a value", { doseAndRate: [{ doseQuantity: { unit: "mg" } as Quantity }] }],
  ])("asks for a review of a dosage with %s", (_what, dosage) => {
    const path = "MedicationStatement.dosage[0]";
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage: [dosage] }))).toContain(path);
    expect(importWith([dosage], [quantity(10)])).toEqual(
      expect.arrayContaining([
        { path, kind: "needs_review" },
        { path: PRESCRIPTION, kind: "needs_review" },
      ]),
    );
  });

  it("does not ask when there is a dose, zero included, or no dosage", () => {
    const { dosage: _dosage, basedOn: _basedOn, ...rest } = statement;
    for (const dosage of [[quantity(0)], [{ text: "1 tablet" }], undefined]) {
      expect(reviewsOf(fromFhirMedication(dosage ? { ...rest, dosage } : rest))).toEqual([]);
    }
  });
});

describe("a stopped medicine and an inactive condition", () => {
  it("keep their status and dates without a review", () => {
    const stopped = {
      ...fx.medication,
      status: "stopped",
      stopDate: { value: "2024", precision: "year" },
    } as const;
    const medicine = toFhirMedication(stopped, ref);
    expect(medicine).toMatchObject({ status: "stopped", effectivePeriod: { end: "2024" } });
    expect(fromFhirMedication(medicine)).toMatchObject({
      status: "stopped",
      stopDate: stopped.stopDate,
    });
    expect(reviewsOf(fromFhirMedication(medicine))).toEqual([]);

    const condition = toFhirCondition({ ...fx.condition, status: "inactive" }, ref);
    // FHIR allows an end date on an inactive condition (rule con-4).
    expect(condition.abatementDateTime).toBe("2021-06");
    expect(condition.clinicalStatus?.coding?.[0]?.code).toBe("inactive");
    expect(fromFhirCondition(condition)).toMatchObject({
      status: "inactive",
      resolved: fx.condition.resolved,
    });
    expect(reviewsOf(fromFhirCondition(condition))).toEqual([]);
  });
});
