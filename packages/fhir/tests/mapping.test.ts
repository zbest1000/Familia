import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirCheckIn,
  fromFhirCondition,
  fromFhirEncounter,
  fromFhirImmunization,
  fromFhirMedication,
  fromFhirPatient,
  toFhirAllergy,
  toFhirCheckIn,
  toFhirCondition,
  toFhirEncounter,
  toFhirImmunization,
  toFhirMedication,
  toFhirPatient,
} from "../src/index.js";

import * as fx from "./fixtures.js";
import { expectValidR4, schemaErrors } from "./schema.js";

import type { Medication } from "fhir/r4";

const { ref } = fx;
const DAR = "http://terminology.hl7.org/CodeSystem/data-absent-reason";

describe("schema check", () => {
  it("rejects an element FHIR does not define and a badly written date", () => {
    const valid = toFhirCondition(fx.condition, ref);
    expect(schemaErrors(valid)).toEqual([]);
    expect(schemaErrors({ ...valid, diagnosis: "x" } as never)).not.toEqual([]);
    expect(schemaErrors({ ...valid, onsetDateTime: "2019-1" } as never)).not.toEqual([]);
  });
});

describe("condition", () => {
  const statusOf = (status: typeof fx.condition.status) =>
    toFhirCondition({ ...fx.condition, status }, ref).clinicalStatus?.coding?.[0]?.code;

  it.each([
    ["active", "active"],
    ["resolved", "resolved"],
    ["in_remission", "remission"],
    ["unknown", undefined],
  ] as const)("status %s becomes %s", (status, code) => {
    expect(statusOf(status)).toBe(code);
  });

  it.each([
    ["active", "active"],
    ["recurrence", "active"],
    ["relapse", "active"],
    ["remission", "in_remission"],
    ["resolved", "resolved"],
    ["inactive", "inactive"],
    ["something-new", "unknown"],
    ["constructor", "unknown"],
  ])("FHIR status %s becomes %s", (code, status) => {
    const resource = toFhirCondition(fx.condition, ref);
    const system = "http://terminology.hl7.org/CodeSystem/condition-clinical";
    expect(
      fromFhirCondition({ ...resource, clinicalStatus: { coding: [{ system, code }] } }).status,
    ).toBe(status);
  });

  it("omits the clinical status when it is unknown", () => {
    const resource = toFhirCondition({ ...fx.condition, status: "unknown" }, ref);
    expect(resource).not.toHaveProperty("clinicalStatus");
  });

  it.each(["2019", "2019-06", "2019-06-14"])("keeps the onset date %s as entered", (value) => {
    const precision = ({ 4: "year", 7: "month", 10: "day" } as const)[value.length as 4 | 7 | 10];
    const resource = toFhirCondition({ ...fx.condition, onset: { value, precision } }, ref);
    expect(resource.onsetDateTime).toBe(value);
    expect(fromFhirCondition(resource).onset).toEqual({ value, precision });
  });

  it("marks what the user reports as unconfirmed, with the date it was recorded", () => {
    const resource = toFhirCondition(fx.condition, ref);
    expect(resource.verificationStatus?.coding?.[0]?.code).toBe("unconfirmed");
    expect(resource.recordedDate).toBe(fx.condition.createdAt);
    expect(resource.subject.reference).toBe(`Patient/${ref.patientId}`);
  });

  // FHIR rule con-4: an end date needs a status that has ended.
  it.each(["active", "unknown"] as const)("moves a resolved date to a note when %s", (status) => {
    const record = { ...fx.condition, status };
    const resource = toFhirCondition(record, ref);
    expect(resource).not.toHaveProperty("abatementDateTime");
    expect(resource.note?.map((n) => n.text)).toEqual([
      fx.condition.notes,
      "Resolved date entered: 2021-06",
    ]);
    expect(fromFhirCondition(resource)).toMatchObject({
      resolved: fx.condition.resolved,
      notes: fx.condition.notes,
    });
  });

  // FHIR rule con-5: no clinical status on a record entered in error.
  it("omits the status of a record entered in error, and says so on import", () => {
    const record = { ...fx.condition, verificationStatus: "entered_in_error" } as const;
    const resource = toFhirCondition(record, ref);
    expect(resource).not.toHaveProperty("clinicalStatus");
    expect(resource).not.toHaveProperty("abatementDateTime");
    const imported = fromFhirCondition(resource);
    expect(imported).toMatchObject({ status: "unknown", resolved: fx.condition.resolved });
    expect(imported.losses).toContainEqual({
      path: "Condition.verificationStatus",
      kind: "entered_in_error",
    });
  });

  it("keeps a code system it cannot name as text instead of guessing", () => {
    const resource = toFhirCondition({ ...fx.condition, codeSystem: "ICD-10" }, ref);
    expect(resource.code?.coding?.[0]).toEqual({
      code: "I10",
      _system: {
        extension: [
          { url: "http://hl7.org/fhir/StructureDefinition/originalText", valueString: "ICD-10" },
        ],
      },
    });
  });
});

describe("what a person did not say", () => {
  it("is left out: how severe a condition is, and how often a medicine is taken", () => {
    const condition = toFhirCondition({ ...fx.condition, severity: null }, ref);
    expect(condition).not.toHaveProperty("severity");
    expect(fromFhirCondition(condition).severity).toBeNull();

    const medication = toFhirMedication({ ...fx.medication, frequencyText: null }, ref);
    expect(medication.dosage?.[0]).toBeDefined();
    expect(medication.dosage?.[0]).not.toHaveProperty("timing");
    expect(fromFhirMedication(medication).frequencyText).toBeNull();
  });
});

describe("medication", () => {
  it.each([
    ["active", "active"],
    ["paused", "on-hold"],
    ["completed", "completed"],
    ["stopped", "stopped"],
    ["unknown", "unknown"],
  ] as const)("status %s becomes %s and back", (status, code) => {
    const resource = toFhirMedication({ ...fx.medication, status }, ref);
    expect(resource.status).toBe(code);
    expect(fromFhirMedication(resource).status).toBe(status);
  });

  it.each(["intended", "not-taken", "entered-in-error"] as const)(
    "FHIR status %s becomes unknown and is reported",
    (status) => {
      const imported = fromFhirMedication({ ...toFhirMedication(fx.medication, ref), status });
      expect(imported.status).toBe("unknown");
      expect(imported.losses).toContainEqual({
        path: "MedicationStatement.status",
        kind: "needs_review",
      });
    },
  );

  it("names the user as the source only when the user gave the information", () => {
    expect(toFhirMedication(fx.medication, ref).informationSource?.reference).toBe(
      `Patient/${ref.patientId}`,
    );
    const imported = toFhirMedication({ ...fx.medication, source: "fhir_import" }, ref);
    expect(imported).not.toHaveProperty("informationSource");
  });

  it("writes the dose, route and frequency together in the dosage text", () => {
    const resource = toFhirMedication(fx.medication, ref);
    expect(resource.dosage?.[0]?.text).toBe("half a tablet, by mouth, twice a day");
    expect(fromFhirMedication(resource).doseText).toBe("half a tablet");
  });

  it("does not repeat what a hospital's dosage text already says", () => {
    const text = "Take one tablet by mouth daily";
    const imported = fromFhirMedication({
      ...toFhirMedication(fx.medication, ref),
      dosage: [{ text, timing: { code: { text: "daily" } } }],
    });
    expect(imported.doseText).toBe(text);
    const again = toFhirMedication({ ...fx.medication, ...imported }, ref);
    expect(again.dosage?.[0]?.text).toBe(text);
  });

  it("does not read a dose of less than 5 mg as 5 mg", () => {
    const imported = fromFhirMedication({
      ...toFhirMedication(fx.medication, ref),
      dosage: [{ doseAndRate: [{ doseQuantity: { value: 5, comparator: "<", unit: "mg" } }] }],
    });
    expect(imported.doseValue).toBeNull();
    expect(imported.losses).toContainEqual({
      path: "MedicationStatement.dosage[0].doseAndRate[0].doseQuantity.comparator",
      kind: "needs_review",
    });
  });

  it("reads the medicine from a contained Medication", () => {
    const { medicationCodeableConcept: _concept, ...rest } = toFhirMedication(fx.medication, ref);
    const imported = fromFhirMedication({
      ...rest,
      contained: [{ resourceType: "Medication", id: "m", code: { text: "Otherol" } } as Medication],
      medicationReference: { reference: "#m" },
    });
    expect(imported.name).toBe("Otherol");
  });

  // FHIR rule per-1: a period must certainly not end before it starts.
  it.each([
    ["2020", "2019"],
    ["2019", "2019-05"],
    ["2020-02", "2020"],
  ])("keeps the stop date as text when %s to %s is not a valid period", (start, stop) => {
    const partial = (value: string) =>
      ({ value, precision: value.length === 4 ? "year" : "month" }) as const;
    const record = { ...fx.medication, startDate: partial(start), stopDate: partial(stop) };
    const resource = toFhirMedication(record, ref);
    expectValidR4(resource);
    expect(resource.effectivePeriod?.start).toBe(start);
    expect(resource.effectivePeriod).not.toHaveProperty("end");
    expect(fromFhirMedication(resource).stopDate).toEqual(record.stopDate);
  });
});

describe("allergy", () => {
  it.each([
    ["drug", "medication"],
    ["food", "food"],
    ["environment", "environment"],
  ] as const)("type %s becomes %s", (allergyType, category) => {
    expect(toFhirAllergy({ ...fx.allergy, allergyType }, ref).category).toEqual([category]);
  });

  it("marks anaphylaxis with its code, since FHIR severity stops at severe", () => {
    const reaction = toFhirAllergy(fx.allergy, ref).reaction?.[0];
    expect(reaction?.severity).toBe("severe");
    expect(reaction?.manifestation.map((m) => m.text)).toEqual([
      "Anaphylaxis",
      "Hives and swelling",
    ]);
    expect(reaction?.manifestation[0]?.coding?.[0]).toEqual({
      system: "http://snomed.info/sct",
      code: "39579001",
    });
  });

  it("does not turn the word anaphylaxis into a severity the user did not choose", () => {
    const record = { ...fx.allergy, severity: "severe", reaction: "Anaphylaxis" } as const;
    const imported = fromFhirAllergy(toFhirAllergy(record, ref));
    expect(imported).toMatchObject({ severity: "severe", reaction: "Anaphylaxis" });
  });

  it("keeps a severity that nobody stated apart from one that they were not sure of", () => {
    const allergy = { ...fx.allergy, reaction: null };
    const unsaid = toFhirAllergy({ ...allergy, severity: null }, ref);
    expect(unsaid).not.toHaveProperty("reaction");
    expect(fromFhirAllergy(unsaid).severity).toBeNull();

    const hives = toFhirAllergy({ ...fx.allergy, reaction: "Hives", severity: null }, ref);
    expect(hives.reaction).toEqual([{ manifestation: [{ text: "Hives" }] }]);
    expect(fromFhirAllergy(hives)).toMatchObject({ reaction: "Hives", severity: null });

    const unsure = toFhirAllergy({ ...allergy, severity: "unknown" }, ref);
    expect(unsure).not.toHaveProperty("reaction");
    const { notes } = allergy;
    const again = fromFhirAllergy(unsure);
    expect(again).toMatchObject({ reaction: null, severity: "unknown", notes });

    // Another system may give a reason for having none instead.
    const reason = { url: "http://hl7.org/fhir/StructureDefinition/data-absent-reason" };
    const [reaction] = hives.reaction ?? [];
    const withReason = {
      ...reaction,
      _severity: { extension: [{ ...reason, valueCode: "unknown" }] },
    };
    const other = { ...hives, reaction: [withReason] } as typeof hives;
    expect(fromFhirAllergy(other).severity).toBe("unknown");
  });

  it("says the reaction is unknown when only its severity is known", () => {
    const record = { ...fx.allergy, severity: "mild", reaction: null } as const;
    const resource = toFhirAllergy(record, ref);
    expect(resource.reaction?.[0]?.manifestation[0]?.coding?.[0]).toMatchObject({
      system: DAR,
      code: "unknown",
    });
    expect(fromFhirAllergy(resource)).toMatchObject({ severity: "mild", reaction: null });
  });

  // FHIR rule ait-1: the clinical status must be there, even when not known.
  it("says why the status is absent when it is unknown", () => {
    const resource = toFhirAllergy({ ...fx.allergy, status: "unknown" }, ref);
    expect(resource.clinicalStatus?.extension?.[0]?.valueCode).toBe("unknown");
    expect(resource).not.toHaveProperty("meta");
  });

  it("omits the status of an allergy entered in error", () => {
    const record = { ...fx.allergy, verificationStatus: "entered_in_error" } as const;
    expect(toFhirAllergy(record, ref)).not.toHaveProperty("clinicalStatus");
  });

  it("keeps every reaction and the worst severity of a hospital's allergy", () => {
    const imported = fromFhirAllergy({
      ...toFhirAllergy(fx.allergy, ref),
      category: ["biologic"],
      criticality: "high",
      reaction: [
        { manifestation: [{ text: "Rash" }], severity: "mild" },
        { manifestation: [{ coding: [{ display: "Wheezing" }] }], severity: "moderate" },
      ],
    });
    expect(imported).toMatchObject({
      reaction: "Rash; Wheezing",
      severity: "moderate",
      allergyType: "other",
    });
    expect(imported.losses.map((l) => l.path)).toEqual(
      expect.arrayContaining([
        "AllergyIntolerance.category",
        "AllergyIntolerance.criticality",
        "AllergyIntolerance.reaction[0].severity",
      ]),
    );
  });
});

describe("immunization", () => {
  it("says the date is unknown when there is none", () => {
    const resource = toFhirImmunization({ ...fx.immunization, administeredAt: null }, ref);
    expect(resource.occurrenceString).toBe("unknown");
    expect(resource).not.toHaveProperty("occurrenceDateTime");
  });

  it.each([
    ["completed", "completed"],
    ["not_done", "not-done"],
    ["entered_in_error", "entered-in-error"],
  ] as const)("status %s becomes %s and back", (status, code) => {
    const resource = toFhirImmunization({ ...fx.immunization, status }, ref);
    expect(resource.status).toBe(code);
    expect(fromFhirImmunization(resource).status).toBe(status);
  });

  it("never shows a vaccine with an unknown status as given", () => {
    const resource = toFhirImmunization({ ...fx.immunization, status: "unknown" }, ref);
    expect(resource).not.toHaveProperty("status");
    expect(resource._status?.extension?.[0]?.valueCode).toBe("unknown");
    expect(fromFhirImmunization({ ...resource, status: "pending" as never }).status).toBe(
      "unknown",
    );
  });

  it("reports a date given only in words", () => {
    const { occurrenceDateTime: _date, ...rest } = toFhirImmunization(fx.immunization, ref);
    const imported = fromFhirImmunization({ ...rest, occurrenceString: "as a child" });
    expect(imported.administeredAt).toBeNull();
    expect(imported.losses).toContainEqual({
      path: "Immunization.occurrenceString",
      kind: "changed",
    });
  });
});

describe("encounter", () => {
  it.each([
    ["clinic", "AMB"],
    ["emergency", "EMER"],
    ["hospital", "IMP"],
    ["virtual", "VR"],
  ] as const)("setting %s becomes %s", (setting, code) => {
    expect(toFhirEncounter({ ...fx.encounter, setting }, ref).class).toMatchObject({
      system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
      code,
    });
  });

  it("uses the data-absent-reason system for an unknown setting", () => {
    const resource = toFhirEncounter({ ...fx.encounter, setting: "unknown" }, ref);
    expect(resource.class).toMatchObject({ system: DAR, code: "unknown" });
  });

  it.each([
    ["ACUTE", "hospital"],
    ["NONAC", "hospital"],
    ["HH", "unknown"],
  ])("FHIR class %s becomes %s and is reported", (code, setting) => {
    const resource = toFhirEncounter(fx.encounter, ref);
    const imported = fromFhirEncounter({ ...resource, class: { ...resource.class, code } });
    expect(imported.setting).toBe(setting);
    expect(imported.losses).not.toEqual([]);
  });

  it("does not export a time of day the user did not give", () => {
    const record = {
      ...fx.encounter,
      startTime: "2019-01-01T00:00:00.000Z",
      startTimePrecision: "year",
      endTime: null,
    } as const;
    const resource = toFhirEncounter(record, ref);
    expect(resource.period).toEqual({ start: "2019" });
    expect(fromFhirEncounter(resource)).toMatchObject({
      startTime: record.startTime,
      startTimePrecision: "year",
    });
  });

  it("keeps a visit type it does not know as other, and reports it", () => {
    const resource = toFhirEncounter(fx.encounter, ref);
    const imported = fromFhirEncounter({ ...resource, type: [{ text: "Office visit, level 3" }] });
    expect(imported.type).toBe("other");
    expect(imported.losses).toContainEqual({ path: "Encounter.type[0]", kind: "dropped" });
  });
});

describe("check-in", () => {
  it("leaves unanswered questions out", () => {
    const resource = toFhirCheckIn(fx.checkIn, ref);
    expect(resource.item?.map((i) => i.linkId)).not.toContain("energy");
    expect(fromFhirCheckIn(resource).energy).toBeNull();
  });

  it("does not read answers from another form", () => {
    const imported = fromFhirCheckIn({
      resourceType: "QuestionnaireResponse",
      questionnaire: "http://example.org/other-form",
      status: "completed",
      item: [{ linkId: "pain", answer: [{ valueInteger: 3 }] }],
    });
    expect(imported).toMatchObject({ pain: null, cadence: null, scoredAt: null });
    expect(imported.losses).toEqual(
      expect.arrayContaining([
        { path: "QuestionnaireResponse.item", kind: "dropped" },
        { path: "QuestionnaireResponse.authored", kind: "missing" },
      ]),
    );
  });

  it.each(["physical", "mental", "energy"])("refuses to export %s outside 1 to 10", (field) => {
    for (const score of [0, 11, 2.5]) {
      expect(() => toFhirCheckIn({ ...fx.checkIn, [field]: score }, ref)).toThrow(
        `CheckIn.${field} is not a whole number from 1 to 10`,
      );
    }
    const resource = toFhirCheckIn({ ...fx.checkIn, [field]: 1 }, ref);
    const item = resource.item?.find((i) => i.linkId === field);
    if (item) item.answer = [{ valueInteger: 0 }];
    expect(fromFhirCheckIn(resource)).toMatchObject({ [field]: null });
  });

  it.each([0, 10])("keeps the pain score %s", (pain) => {
    const resource = toFhirCheckIn({ ...fx.checkIn, pain }, ref);
    const item = resource.item?.find((i) => i.linkId === "pain");
    expect(item).toMatchObject({
      text: "Pain, from 0 (no pain) to 10 (worst pain imaginable)",
      answer: [{ valueInteger: pain }],
    });
    expect(fromFhirCheckIn(resource)).toMatchObject({ pain, losses: [] });
  });

  it("does not export pain that was not answered as 0", () => {
    const resource = toFhirCheckIn({ ...fx.checkIn, pain: null }, ref);
    expect(resource.item?.map((i) => i.linkId)).not.toContain("pain");
    expect(fromFhirCheckIn(resource).pain).toBeNull();
  });

  it.each([-1, 11, 2.5])("refuses to export the pain score %s", (pain) => {
    expect(() => toFhirCheckIn({ ...fx.checkIn, pain }, ref)).toThrow(
      "CheckIn.pain is not a whole number from 0 to 10",
    );
  });

  it("does not import a score outside the scale, and reports it", () => {
    const resource = toFhirCheckIn({ ...fx.checkIn, pain: 2 }, ref);
    const answers = JSON.stringify(resource).replace('{"valueInteger":2}', '{"valueInteger":11}');
    const imported = fromFhirCheckIn(JSON.parse(answers));
    expect(imported.pain).toBeNull();
    expect(imported.losses).toHaveLength(1);
  });
});

describe("patient", () => {
  it("does not derive gender from sex at birth", () => {
    const resource = toFhirPatient({ ...fx.patient, sexAtBirth: "female" }, ref);
    expect(resource.gender).toBe("unknown");
    expect(resource.extension?.[0]?.valueCode).toBe("F");
  });

  it("does not turn a birth year into a full date", () => {
    const imported = fromFhirPatient({ ...toFhirPatient(fx.patient, ref), birthDate: "1984" });
    expect(imported.dateOfBirth).toBeNull();
    expect(imported.losses).toContainEqual({ path: "Patient.birthDate", kind: "dropped" });
  });

  it("says the name is unknown when there is none", () => {
    const nameless = { ...fx.patient, firstName: null, lastName: null, displayName: null };
    const resource = toFhirPatient(nameless, ref);
    expect(resource.name?.[0]?.extension?.[0]?.valueCode).toBe("unknown");
    expect(fromFhirPatient(resource).losses).toContainEqual({
      path: "Patient.name",
      kind: "missing",
    });
  });

  it("uses the official name, with all given names", () => {
    const imported = fromFhirPatient({
      resourceType: "Patient",
      name: [
        { use: "old", family: "Before", given: ["A"] },
        { use: "official", family: "Now", given: ["Mary", "Ann"] },
      ],
    });
    expect(imported).toMatchObject({ firstName: "Mary Ann", lastName: "Now" });
    expect(imported.losses.map((l) => l.path)).toEqual(["Patient.name[0]", "Patient.name[1].use"]);
  });
});

describe("values FHIR does not define", () => {
  const bad = "nonsense" as never;

  it.each([
    ["Condition.status", () => toFhirCondition({ ...fx.condition, status: bad }, ref)],
    [
      "Condition.verificationStatus",
      () => toFhirCondition({ ...fx.condition, verificationStatus: bad }, ref),
    ],
    ["Medication.status", () => toFhirMedication({ ...fx.medication, status: bad }, ref)],
    ["Allergy.status", () => toFhirAllergy({ ...fx.allergy, status: bad }, ref)],
    ["Immunization.status", () => toFhirImmunization({ ...fx.immunization, status: bad }, ref)],
    ["Encounter.status", () => toFhirEncounter({ ...fx.encounter, status: bad }, ref)],
    ["Encounter.setting", () => toFhirEncounter({ ...fx.encounter, setting: bad }, ref)],
    ["CheckIn.cadence", () => toFhirCheckIn({ ...fx.checkIn, cadence: bad }, ref)],
  ])("%s throws without repeating the value", (field, convert) => {
    expect(convert).toThrow(`${field} has no FHIR mapping`);
    expect(convert).not.toThrow("nonsense");
  });

  it("refuses a date that does not match its precision", () => {
    for (const value of ["2019-02-30", "2019-2-3", "2019"]) {
      const record = { ...fx.condition, onset: { value, precision: "day" as const } };
      expect(() => toFhirCondition(record, ref)).toThrow(RangeError);
    }
  });
});

describe("import", () => {
  it("refuses a different resource type", () => {
    const resource = toFhirPatient(fx.patient, ref) as never;
    expect(() => fromFhirCondition(resource)).toThrow("expected a FHIR Condition resource");
  });

  it("drops a time of day from a date and reports it", () => {
    const resource = toFhirCondition(fx.condition, ref);
    const imported = fromFhirCondition({ ...resource, onsetDateTime: "2019-03-04T23:30:00-05:00" });
    expect(imported.onset).toEqual({ value: "2019-03-04", precision: "day" });
    expect(imported.losses).toContainEqual({ path: "Condition.onsetDateTime", kind: "changed" });
  });

  it("lists everything it could not keep, without the values", () => {
    const imported = fromFhirCondition({
      resourceType: "Condition",
      id: "hospital-1",
      subject: { reference: "Patient/hospital-9" },
      code: {
        coding: [
          { system: "http://snomed.info/sct", code: "38341003", display: "Hypertension" },
          { system: "http://hl7.org/fhir/sid/icd-10-cm", code: "I10", display: "Primary HTN" },
        ],
      },
      onsetAge: { value: 40, unit: "years" },
      bodySite: [{ text: "Arm" }],
      note: [{ text: "One", authorString: "Dr. Example" }, { text: "Two" }],
    });
    expect(imported).toMatchObject({
      name: "Hypertension",
      codeSystem: "http://snomed.info/sct",
      code: "38341003",
      status: "unknown",
      verificationStatus: "unknown",
      onset: null,
      notes: "One\n\nTwo",
    });
    expect(imported.losses).toEqual([
      { path: "Condition.code.coding[1]", kind: "dropped" },
      { path: "Condition.onsetAge", kind: "dropped" },
      { path: "Condition.bodySite", kind: "dropped" },
      { path: "Condition.note[0].authorString", kind: "dropped" },
    ]);
  });

  it("reports a resource without a name instead of making one up", () => {
    const imported = fromFhirCondition({
      resourceType: "Condition",
      subject: { reference: "Patient/x" },
    });
    expect(imported.name).toBe("");
    expect(imported.losses).toEqual([{ path: "Condition.code", kind: "missing" }]);
    expect(toFhirCondition({ ...fx.condition, ...imported }, ref).code?.coding?.[0]).toMatchObject({
      system: DAR,
      code: "unknown",
    });
  });

  it.each([
    [undefined, "standard"],
    ["N", "standard"],
    ["R", "sensitive"],
    ["V", "highly_sensitive"],
    ["something-new", "sensitive"],
  ])("privacy label %s becomes %s", (code, sensitivity) => {
    const system = "http://terminology.hl7.org/CodeSystem/v3-Confidentiality";
    const meta = code ? { security: [{ system, code }] } : {};
    expect(fromFhirCondition({ ...toFhirCondition(fx.condition, ref), meta }).sensitivity).toBe(
      sensitivity,
    );
  });
});

describe("text", () => {
  const nameAfterExport = (name: string) =>
    toFhirCondition({ ...fx.condition, name }, ref).code?.text;

  it("replaces characters FHIR does not allow with a space", () => {
    const resource = toFhirCondition({ ...fx.condition, name: "a\u00a0b\u0000c\u3000d" }, ref);
    expect(resource.code?.text).toBe("a b c d");
    expectValidR4(resource);
  });

  it("keeps emoji, quotes, accents and line breaks", () => {
    expect(nameAfterExport(fx.TRICKY_NAME)).toBe(fx.TRICKY_NAME);
    expect(nameAfterExport("a\n\tb")).toBe("a\n\tb");
  });

  it("treats blank text as not entered", () => {
    expect(toFhirCondition({ ...fx.condition, notes: "  \n" }, ref)).not.toHaveProperty("note");
  });
});
