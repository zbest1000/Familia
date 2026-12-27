import {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  Immunization,
  Medication,
  SensitivityTier,
  User,
} from "@familia/domain";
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

import type { AllergyIntoleranceReaction, CodeableConcept, Coding, Extension } from "fhir/r4";

// Every fixed list of values, written out by hand from the FHIR R4 and US Core
// pages. Do not derive these from the mappers: a swapped pair in a mapper still
// survives a round trip, and only these tables would notice.

const { ref } = fx;
const SCT = "http://snomed.info/sct";
const ABSENT = "http://terminology.hl7.org/CodeSystem/data-absent-reason";
const NONE = undefined;

const concept = (system: string, code: string): CodeableConcept => ({ coding: [{ system, code }] });
const codeOf = (c: CodeableConcept | undefined) => c?.coding?.[0]?.code;

/** Fails when an enum gains a value that the table does not list. */
function expectComplete(table: ReadonlyArray<readonly [string, unknown]>, values: string[]) {
  expect(table.map(([value]) => value).sort()).toEqual([...values].sort());
}

describe("condition", () => {
  const CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical";
  const VERIFICATION = "http://terminology.hl7.org/CodeSystem/condition-ver-status";
  const resource = toFhirCondition(fx.condition, ref);

  const statusOut = [
    ["active", "active"],
    ["inactive", "inactive"],
    ["resolved", "resolved"],
    ["in_remission", "remission"],
    ["unknown", NONE],
  ] as const;
  it.each(statusOut)("exports status %s as %s", (status, code) => {
    const { clinicalStatus } = toFhirCondition({ ...fx.condition, status }, ref);
    expect(clinicalStatus).toEqual(code && concept(CLINICAL, code));
  });
  it.each([
    ["active", "active"],
    ["recurrence", "active"],
    ["relapse", "active"],
    ["inactive", "inactive"],
    ["remission", "in_remission"],
    ["resolved", "resolved"],
    ["not-a-code", "unknown"],
    ["constructor", "unknown"],
  ])("imports clinical status %s as %s", (code, status) => {
    const clinicalStatus = concept(CLINICAL, code);
    expect(fromFhirCondition({ ...resource, clinicalStatus }).status).toBe(status);
  });

  const verificationOut = [
    ["unconfirmed", "unconfirmed"],
    ["provisional", "provisional"],
    ["differential", "differential"],
    ["confirmed", "confirmed"],
    ["refuted", "refuted"],
    ["entered_in_error", "entered-in-error"],
    ["unknown", NONE],
  ] as const;
  it.each(verificationOut)("exports verification %s as %s", (verificationStatus, code) => {
    const exported = toFhirCondition({ ...fx.condition, verificationStatus }, ref);
    expect(exported.verificationStatus).toEqual(code && concept(VERIFICATION, code));
  });
  it.each([
    ["unconfirmed", "unconfirmed"],
    ["provisional", "provisional"],
    ["differential", "differential"],
    ["confirmed", "confirmed"],
    ["refuted", "refuted"],
    ["entered-in-error", "entered_in_error"],
    ["not-a-code", "unknown"],
  ])("imports verification %s as %s", (code, verification) => {
    const verificationStatus = concept(VERIFICATION, code);
    const imported = fromFhirCondition({ ...resource, verificationStatus });
    expect(imported.verificationStatus).toBe(verification);
  });
  it("reports a verification it does not know", () => {
    const verificationStatus = concept(VERIFICATION, "not-a-code");
    expect(fromFhirCondition({ ...resource, verificationStatus }).losses).toContainEqual({
      path: "Condition.verificationStatus",
      kind: "needs_review",
    });
  });

  const severityOut = [
    ["mild", SCT, "255604002"],
    ["moderate", SCT, "6736007"],
    ["severe", SCT, "24484000"],
    ["unknown", ABSENT, "unknown"],
  ] as const;
  it.each(severityOut)("exports severity %s as %s %s", (severity, system, code) => {
    const exported = toFhirCondition({ ...fx.condition, severity }, ref);
    expect(exported.severity?.coding?.[0]).toMatchObject({ system, code });
  });
  it.each([
    [SCT, "255604002", "mild"],
    [SCT, "6736007", "moderate"],
    [SCT, "24484000", "severe"],
    [ABSENT, "unknown", "unknown"],
    [SCT, "1", "unknown"],
  ])("imports severity %s %s as %s", (system, code, severity) => {
    const imported = fromFhirCondition({ ...resource, severity: concept(system, code) });
    expect(imported.severity).toBe(severity);
  });

  it("lists every value", () => {
    const { shape } = Condition;
    expectComplete(statusOut, shape.status.options);
    expectComplete(verificationOut, shape.verificationStatus.removeDefault().options);
    expectComplete(
      severityOut.map(([value, , code]) => [value, code] as const),
      shape.severity.unwrap().options,
    );
  });
});

describe("medication", () => {
  const resource = toFhirMedication(fx.medication, ref);
  const statusOut = [
    ["active", "active"],
    ["paused", "on-hold"],
    ["completed", "completed"],
    ["stopped", "stopped"],
    ["unknown", "unknown"],
  ] as const;
  it.each(statusOut)("exports status %s as %s", (status, code) => {
    expect(toFhirMedication({ ...fx.medication, status }, ref).status).toBe(code);
  });
  it.each([
    ["active", "active"],
    ["completed", "completed"],
    ["entered-in-error", "unknown"],
    ["intended", "unknown"],
    ["stopped", "stopped"],
    ["on-hold", "paused"],
    ["unknown", "unknown"],
    ["not-taken", "unknown"],
    ["not-a-code", "unknown"],
  ])("imports status %s as %s", (status, expected) => {
    expect(fromFhirMedication({ ...resource, status: status as never }).status).toBe(expected);
  });
  it("lists every value", () => {
    expectComplete(statusOut, Medication.shape.status.options);
  });
});

describe("allergy", () => {
  const CLINICAL = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical";
  const VERIFICATION = "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification";
  const resource = toFhirAllergy(fx.allergy, ref);

  const statusOut = [
    ["active", "active"],
    ["inactive", "inactive"],
    ["resolved", "resolved"],
    ["unknown", NONE],
  ] as const;
  it.each(statusOut)("exports status %s as %s", (status, code) => {
    const { clinicalStatus } = toFhirAllergy({ ...fx.allergy, status }, ref);
    expect(codeOf(clinicalStatus)).toBe(code);
    if (code) expect(clinicalStatus).toEqual(concept(CLINICAL, code));
  });
  it.each([
    ["active", "active"],
    ["inactive", "inactive"],
    ["resolved", "resolved"],
    ["not-a-code", "unknown"],
  ])("imports clinical status %s as %s", (code, status) => {
    const clinicalStatus = concept(CLINICAL, code);
    expect(fromFhirAllergy({ ...resource, clinicalStatus }).status).toBe(status);
  });

  const verificationOut = [
    ["unconfirmed", "unconfirmed"],
    ["confirmed", "confirmed"],
    ["refuted", "refuted"],
    ["entered_in_error", "entered-in-error"],
    ["unknown", NONE],
  ] as const;
  it.each(verificationOut)("exports verification %s as %s", (verificationStatus, code) => {
    const exported = toFhirAllergy({ ...fx.allergy, verificationStatus }, ref);
    expect(exported.verificationStatus).toEqual(code && concept(VERIFICATION, code));
  });
  it.each([
    ["unconfirmed", "unconfirmed"],
    ["confirmed", "confirmed"],
    ["refuted", "refuted"],
    ["entered-in-error", "entered_in_error"],
    ["not-a-code", "unknown"],
  ])("imports verification %s as %s", (code, verification) => {
    const verificationStatus = concept(VERIFICATION, code);
    const imported = fromFhirAllergy({ ...resource, verificationStatus });
    expect(imported.verificationStatus).toBe(verification);
  });
  it.each(["clinicalStatus", "verificationStatus"] as const)("reports an unknown %s", (field) => {
    const system = field === "clinicalStatus" ? CLINICAL : VERIFICATION;
    const imported = fromFhirAllergy({ ...resource, [field]: concept(system, "not-a-code") });
    expect(imported.losses.map((l) => l.path)).toContain(
      field === "clinicalStatus"
        ? "AllergyIntolerance.clinicalStatus.coding"
        : "AllergyIntolerance.verificationStatus",
    );
  });

  const typeOut = [
    ["drug", ["medication"]],
    ["food", ["food"]],
    ["environment", ["environment"]],
    ["other", NONE],
  ] as const;
  it.each(typeOut)("exports type %s as %s", (allergyType, category) => {
    expect(toFhirAllergy({ ...fx.allergy, allergyType }, ref).category).toEqual(category);
  });
  it.each([
    ["medication", "drug"],
    ["food", "food"],
    ["environment", "environment"],
    ["biologic", "other"],
    ["not-a-code", "other"],
  ])("imports category %s as %s", (category, type) => {
    const imported = fromFhirAllergy({ ...resource, category: [category as never] });
    expect(imported.allergyType).toBe(type);
  });

  const severityOut = [
    ["mild", "mild"],
    ["moderate", "moderate"],
    ["severe", "severe"],
    ["anaphylaxis", "severe"],
    ["unknown", NONE],
  ] as const;
  it.each(severityOut)("exports severity %s as %s", (severity, code) => {
    const reaction = toFhirAllergy({ ...fx.allergy, severity }, ref).reaction?.[0];
    expect(reaction?.severity).toBe(code);
    const codes = reaction?.manifestation.map(codeOf).filter(Boolean);
    expect(codes).toEqual(severity === "anaphylaxis" ? ["39579001"] : []);
  });
  it.each([
    ["mild", "mild"],
    ["moderate", "moderate"],
    ["severe", "severe"],
    ["not-a-code", "unknown"],
  ])("imports severity %s as %s", (severity, expected) => {
    const reaction = { manifestation: [{ text: "Hives" }], severity } as AllergyIntoleranceReaction;
    expect(fromFhirAllergy({ ...resource, reaction: [reaction] }).severity).toBe(expected);
  });
  it("imports the anaphylaxis code as severity anaphylaxis", () => {
    const reaction = [{ manifestation: [concept(SCT, "39579001")] }];
    expect(fromFhirAllergy({ ...resource, reaction }).severity).toBe("anaphylaxis");
  });

  it("lists every value", () => {
    const { shape } = Allergy;
    expectComplete(statusOut, shape.status.removeDefault().options);
    expectComplete(verificationOut, shape.verificationStatus.removeDefault().options);
    expectComplete(typeOut, shape.allergyType.options);
    expectComplete(severityOut, shape.severity.unwrap().options);
  });
});

describe("immunization", () => {
  const resource = toFhirImmunization(fx.immunization, ref);
  const statusOut = [
    ["completed", "completed"],
    ["not_done", "not-done"],
    ["entered_in_error", "entered-in-error"],
    ["unknown", NONE],
  ] as const;
  it.each(statusOut)("exports status %s as %s", (status, code) => {
    expect(toFhirImmunization({ ...fx.immunization, status }, ref).status).toBe(code);
  });
  it.each([
    ["completed", "completed"],
    ["not-done", "not_done"],
    ["entered-in-error", "entered_in_error"],
    ["not-a-code", "unknown"],
  ])("imports status %s as %s", (status, expected) => {
    expect(fromFhirImmunization({ ...resource, status: status as never }).status).toBe(expected);
  });
  it("lists every value", () => {
    expectComplete(statusOut, Immunization.shape.status.removeDefault().options);
  });
});

describe("encounter", () => {
  const ACT = "http://terminology.hl7.org/CodeSystem/v3-ActCode";
  const resource = toFhirEncounter(fx.encounter, ref);

  const statusOut = [
    ["planned", "planned"],
    ["arrived", "arrived"],
    ["triaged", "triaged"],
    ["in_progress", "in-progress"],
    ["on_leave", "onleave"],
    ["finished", "finished"],
    ["cancelled", "cancelled"],
    ["entered_in_error", "entered-in-error"],
    ["unknown", "unknown"],
  ] as const;
  it.each(statusOut)("exports status %s as %s", (status, code) => {
    expect(toFhirEncounter({ ...fx.encounter, status }, ref).status).toBe(code);
  });
  it.each([
    ["planned", "planned"],
    ["arrived", "arrived"],
    ["triaged", "triaged"],
    ["in-progress", "in_progress"],
    ["onleave", "on_leave"],
    ["finished", "finished"],
    ["cancelled", "cancelled"],
    ["entered-in-error", "entered_in_error"],
    ["unknown", "unknown"],
    ["not-a-code", "unknown"],
  ])("imports status %s as %s", (status, expected) => {
    expect(fromFhirEncounter({ ...resource, status: status as never }).status).toBe(expected);
  });
  it("reports a status it does not know", () => {
    expect(fromFhirEncounter({ ...resource, status: "not-a-code" as never }).losses).toEqual([
      { path: "Encounter.status", kind: "needs_review" },
    ]);
  });

  const settingOut = [
    ["clinic", ACT, "AMB"],
    ["emergency", ACT, "EMER"],
    ["hospital", ACT, "IMP"],
    ["virtual", ACT, "VR"],
    ["unknown", ABSENT, "unknown"],
  ] as const;
  it.each(settingOut)("exports setting %s as %s %s", (setting, system, code) => {
    const exported = toFhirEncounter({ ...fx.encounter, setting }, ref);
    expect(exported.class).toMatchObject({ system, code });
  });
  it.each<[Coding, string]>([
    [{ system: ACT, code: "AMB" }, "clinic"],
    [{ system: ACT, code: "EMER" }, "emergency"],
    [{ system: ACT, code: "IMP" }, "hospital"],
    [{ system: ACT, code: "ACUTE" }, "hospital"],
    [{ system: ACT, code: "NONAC" }, "hospital"],
    [{ system: ACT, code: "VR" }, "virtual"],
    [{ system: ACT, code: "HH" }, "unknown"],
    [{ system: ACT, code: "OBSENC" }, "unknown"],
    [{ system: ABSENT, code: "unknown" }, "unknown"],
    [{ system: "http://example.org/other", code: "AMB" }, "unknown"],
  ])("imports class %o as %s", (coding, setting) => {
    expect(fromFhirEncounter({ ...resource, class: coding }).setting).toBe(setting);
  });

  const typeBoth = [
    ["primary_care", "Primary care"],
    ["specialist", "Specialist"],
    ["urgent_care", "Urgent care"],
    ["emergency", "Emergency"],
    ["telehealth", "Telehealth"],
    ["hospital_admission", "Hospital admission"],
    ["dental", "Dental"],
    ["vision", "Vision"],
    ["psychiatric", "Psychiatric"],
    ["therapy", "Therapy"],
    ["other", "Other"],
  ] as const;
  it.each(typeBoth)("exports type %s as %s", (type, text) => {
    expect(toFhirEncounter({ ...fx.encounter, type }, ref).type).toEqual([{ text }]);
  });
  it.each(typeBoth)("imports type %s from %s", (type, text) => {
    expect(fromFhirEncounter({ ...resource, type: [{ text }] }).type).toBe(type);
  });
  it("imports any other type as other", () => {
    expect(fromFhirEncounter({ ...resource, type: [{ text: "Checkup" }] }).type).toBe("other");
  });

  it("lists every value", () => {
    const { shape } = Encounter;
    expectComplete(statusOut, shape.status.removeDefault().options);
    expectComplete(typeBoth, shape.type.options);
    expectComplete(
      settingOut.map(([value, , code]) => [value, code] as const),
      shape.setting.removeDefault().options,
    );
  });
});

describe("check-in cadence", () => {
  const cadenceBoth = [
    ["daily", "Daily"],
    ["weekly", "Weekly"],
    ["monthly", "Monthly"],
  ] as const;
  const withCadence = (text: string) => {
    const resource = toFhirCheckIn(fx.checkIn, ref);
    const others = resource.item?.filter((i) => i.linkId !== "cadence") ?? [];
    const cadence = { linkId: "cadence", answer: [{ valueString: text }] };
    return { ...resource, item: [cadence, ...others] };
  };
  it.each(cadenceBoth)("exports %s as %s", (cadence, text) => {
    const item = toFhirCheckIn({ ...fx.checkIn, cadence }, ref).item;
    expect(item?.find((i) => i.linkId === "cadence")?.answer).toEqual([{ valueString: text }]);
  });
  it.each(cadenceBoth)("imports %s from %s", (cadence, text) => {
    expect(fromFhirCheckIn(withCadence(text)).cadence).toBe(cadence);
  });
  it("does not guess a cadence it does not know", () => {
    expect(fromFhirCheckIn(withCadence("Hourly")).cadence).toBeNull();
  });
  it("lists every value", () => {
    expectComplete(cadenceBoth, CheckIn.shape.cadence.unwrap().options);
  });
  it("says nothing when nobody chose one, and does not count that as a loss", () => {
    const resource = toFhirCheckIn({ ...fx.checkIn, cadence: null }, ref);
    expect(resource.item?.map((i) => i.linkId)).not.toContain("cadence");
    const imported = fromFhirCheckIn(resource);
    expect(imported.cadence).toBeNull();
    expect(imported.losses).toEqual([]);
  });
});

describe("sex at birth, US form", () => {
  const BIRTH_SEX = "http://hl7.org/fhir/us/core/StructureDefinition/us-core-birthsex";
  // Two answers have no code of their own, so their words go with the code.
  const inWords = (valueString: string) => ({
    extension: [{ url: "http://hl7.org/fhir/StructureDefinition/originalText", valueString }],
  });
  const forms = [
    ["female", { url: BIRTH_SEX, valueCode: "F" }],
    ["male", { url: BIRTH_SEX, valueCode: "M" }],
    ["intersex", { url: BIRTH_SEX, valueCode: "OTH", _valueCode: inWords("Intersex") }],
    ["unknown", { url: BIRTH_SEX, valueCode: "UNK" }],
    [
      "prefer_not_to_say",
      { url: BIRTH_SEX, valueCode: "UNK", _valueCode: inWords("Prefer not to say") },
    ],
  ] as const;
  it.each(forms)("exports %s in full", (sexAtBirth, form) => {
    const { extension } = toFhirPatient({ ...fx.patient, sexAtBirth }, ref);
    expect(extension?.filter((e) => e.url === BIRTH_SEX)).toEqual([form]);
  });
  it.each(forms)("imports %s", (sexAtBirth, form) => {
    const extension = structuredClone([form]) as unknown as Extension[];
    expect(fromFhirPatient({ resourceType: "Patient", extension }).sexAtBirth).toBe(sexAtBirth);
  });
  it("lists every value", () => {
    expectComplete(forms, User.shape.sexAtBirth.unwrap().options);
  });
  it.each([
    ["F", "female"],
    ["M", "male"],
    ["UNK", "unknown"],
    ["OTH", "unknown"],
    ["ASKU", "unknown"],
    ["not-a-code", "unknown"],
  ])("imports %s as %s", (valueCode, sex) => {
    const extension = [{ url: BIRTH_SEX, valueCode }];
    const imported = fromFhirPatient({ resourceType: "Patient", extension });
    expect(imported.sexAtBirth).toBe(sex);
    const isMapped = ["F", "M", "UNK"].includes(valueCode);
    expect(imported.losses.some((l) => l.kind === "needs_review")).toBe(!isMapped);
  });
  it.each(["F", "M", "UNK"])("asks for a review when %s comes with other words", (valueCode) => {
    const extension = [{ url: BIRTH_SEX, valueCode, _valueCode: inWords("Something else") }];
    const imported = fromFhirPatient({ resourceType: "Patient", extension });
    expect(imported.sexAtBirth).toBe("unknown");
    expect(imported.losses.map((l) => l.kind)).toContain("needs_review");
  });
  it("reports an extension without a value", () => {
    const extension = [{ url: BIRTH_SEX }];
    const imported = fromFhirPatient({ resourceType: "Patient", extension });
    expect(imported.sexAtBirth).toBeNull();
    expect(imported.losses).toContainEqual({ path: "Patient.extension[0]", kind: "dropped" });
  });
});

describe("sex at birth, international form", () => {
  const RECORDED = "http://hl7.org/fhir/StructureDefinition/individual-recordedSexOrGender";
  const GENDER = "http://hl7.org/fhir/administrative-gender";
  const extensionFor = (value: CodeableConcept, type = "76689-9") => ({
    url: RECORDED,
    extension: [
      { url: "value", valueCodeableConcept: value },
      { url: "type", valueCodeableConcept: concept("http://loinc.org", type) },
    ],
  });
  const forms = [
    ["female", concept(GENDER, "female")],
    ["male", concept(GENDER, "male")],
    ["intersex", { text: "Intersex" }],
    ["unknown", concept(GENDER, "unknown")],
    ["prefer_not_to_say", concept(ABSENT, "asked-declined")],
  ] as const satisfies ReadonlyArray<readonly [string, CodeableConcept]>;

  it.each(forms)("exports %s", (sexAtBirth, value) => {
    const { extension } = toFhirPatient({ ...fx.patient, sexAtBirth }, fx.abroad);
    expect(extension?.find((e) => e.url === RECORDED)).toEqual(extensionFor(value));
  });
  it.each(forms)("imports %s", (sexAtBirth, value) => {
    const extension = [extensionFor(value)];
    expect(fromFhirPatient({ resourceType: "Patient", extension }).sexAtBirth).toBe(sexAtBirth);
  });
  it("lists every value", () => {
    expectComplete(forms, User.shape.sexAtBirth.unwrap().options);
  });
  it.each([
    ["a code we do not map", concept(GENDER, "other")],
    ["only words we do not map", { text: "Undetermined" }],
  ])("imports %s as unknown, for review", (_name, value) => {
    const extension = [{ url: "http://example.org/other" }, extensionFor(value)];
    const imported = fromFhirPatient({ resourceType: "Patient", extension });
    expect(imported.sexAtBirth).toBe("unknown");
    const about = imported.losses.filter((l) => l.path.startsWith("Patient.extension[1]"));
    expect(about.length).toBeGreaterThan(0);
    expect(about.every((l) => l.kind === "needs_review")).toBe(true);
  });
  it.each(forms)("does not ask for a review of %s", (_sex, value) => {
    const { losses } = fromFhirPatient({
      resourceType: "Patient",
      extension: [extensionFor(value)],
    });
    expect(losses.map((l) => l.kind)).not.toContain("needs_review");
  });
  const importValue = (value: CodeableConcept) => {
    const imported = fromFhirPatient({
      resourceType: "Patient",
      extension: [extensionFor(value)],
    });
    return {
      sexAtBirth: imported.sexAtBirth,
      needsReview: imported.losses.some((l) => l.kind === "needs_review"),
    };
  };
  it.each([
    concept(GENDER, "other"),
    concept("http://snomed.info/sct", "1"),
    { coding: [{ display: "Undetermined" }] },
  ])("does not fall back to the text beside a code we do not map: %o", (value) => {
    for (const text of ["Intersex", "Female"]) {
      expect(importValue({ ...value, text })).toEqual({ sexAtBirth: "unknown", needsReview: true });
    }
  });
  const words = [
    ["female", "Female"],
    ["male", "Male"],
    ["intersex", "Intersex"],
    ["unknown", "Unknown"],
    ["prefer_not_to_say", "Prefer not to say"],
    ["prefer_not_to_say", "Asked But Declined"],
  ] as const;
  const coded = forms.filter(([, value]) => "coding" in value);
  it.each(
    coded.flatMap(([sex, value]) => words.map(([other, text]) => ({ sex, value, other, text }))),
  )("compares the code for $sex with the words $text", ({ sex, value, other, text }) => {
    const needsReview = sex !== other;
    const [coding] = (value as CodeableConcept).coding ?? [];
    expect(importValue({ ...value, text })).toEqual({ sexAtBirth: sex, needsReview });
    expect(importValue({ coding: [{ ...coding, display: text }] })).toEqual({
      sexAtBirth: sex,
      needsReview,
    });
  });
  it("asks for a review of two codes that disagree", () => {
    const coding = ["female", "male"].map((code) => ({ system: GENDER, code }));
    expect(importValue({ coding }).needsReview).toBe(true);
    coding.reverse();
    expect(importValue({ coding }).needsReview).toBe(true);
  });
  it("asks for a review of two extensions that disagree", () => {
    const extension = ["female", "male"].map((code) => extensionFor(concept(GENDER, code)));
    const { losses } = fromFhirPatient({ resourceType: "Patient", extension });
    expect(losses.map((l) => l.kind)).toContain("needs_review");
  });
  it("reports a type without a value", () => {
    const { url, extension } = extensionFor({});
    const onlyType = { url, extension: extension.filter((e) => e.url === "type") };
    const report = { path: "Patient.extension[0]", kind: "dropped" };
    const alone = fromFhirPatient({ resourceType: "Patient", extension: [onlyType] });
    expect(alone.sexAtBirth).toBeNull();
    expect(alone.losses).toContainEqual(report);
    const us = {
      url: "http://hl7.org/fhir/us/core/StructureDefinition/us-core-birthsex",
      valueCode: "F",
    };
    const both = fromFhirPatient({ resourceType: "Patient", extension: [onlyType, us] });
    expect(both.sexAtBirth).toBe("female");
    expect(both.losses).toContainEqual(report);
  });
  it("does not read another kind of recorded sex or gender as sex at birth", () => {
    const extension = [extensionFor(concept(GENDER, "female"), "46098-0")];
    const imported = fromFhirPatient({ resourceType: "Patient", extension });
    expect(imported.sexAtBirth).toBeNull();
    expect(imported.losses).toContainEqual({ path: "Patient.extension[0]", kind: "dropped" });
  });
});

describe("gender", () => {
  const US = "http://hl7.org/fhir/us/core/StructureDefinition/us-core-genderIdentity";
  const INTERNATIONAL = "http://hl7.org/fhir/StructureDefinition/individual-genderIdentity";
  const inUs = (valueCodeableConcept: CodeableConcept) => ({ url: US, valueCodeableConcept });
  const abroad = (valueCodeableConcept: CodeableConcept) => ({
    url: INTERNATIONAL,
    extension: [{ url: "value", valueCodeableConcept }],
  });
  const DECLINED = concept(ABSENT, "asked-declined");
  const read = (...extension: Extension[]) => {
    const name = [{ family: "Example" }];
    const imported = fromFhirPatient({ resourceType: "Patient", name, extension });
    const { genderIdentity, genderDeclined, losses } = imported;
    const forReview = losses.filter((l) => l.kind === "needs_review").map((l) => l.path);
    return { genderIdentity, genderDeclined, forReview, losses };
  };

  it.each([
    ["the US", ref, inUs(DECLINED)],
    ["elsewhere", fx.abroad, abroad(DECLINED)],
  ])("says that someone would rather not say, for %s", (_where, target, extension) => {
    const answer = { sexAtBirth: null, genderIdentity: null };
    const declined = { ...fx.patient, ...answer, genderDeclined: true };
    expect(toFhirPatient(declined, target).extension).toEqual([extension]);
    const none = { ...declined, genderDeclined: false };
    expect(toFhirPatient(none, target).extension).toBeUndefined();
    expect(read(extension)).toEqual({
      genderIdentity: null,
      genderDeclined: true,
      forReview: [],
      losses: [],
    });
  });

  it("takes words that say the same for the same", () => {
    for (const words of ["Asked But Declined", "Prefer not to say"]) {
      const [coding] = DECLINED.coding ?? [];
      for (const value of [
        { ...DECLINED, text: words },
        { coding: [{ ...coding, display: words }] },
      ]) {
        const { genderIdentity, genderDeclined, forReview } = read(inUs(value));
        expect([genderIdentity, genderDeclined, forReview]).toEqual([null, true, []]);
      }
    }
  });

  it("asks for a review when the code comes with other words, or another code", () => {
    const snomed = { system: "http://snomed.info/sct", code: "446141000124107", display: "Female" };
    for (const value of [
      { ...DECLINED, text: "Woman" },
      { coding: [...(DECLINED.coding ?? []), snomed] },
    ]) {
      for (const extension of [inUs(value), abroad(value)]) {
        const { genderIdentity, genderDeclined, forReview } = read(extension);
        expect([genderIdentity, genderDeclined]).toEqual([null, true]);
        expect(forReview.length).toBeGreaterThan(0);
      }
    }
  });

  it("asks for a review of two extensions that disagree", () => {
    const words = { text: "Woman" };
    for (const [path, ...extensions] of [
      ["Patient.extension[1]", inUs(DECLINED), abroad(words)],
      ["Patient.extension[0]", abroad(DECLINED), inUs(words)],
    ] as const) {
      const { forReview } = read(...extensions);
      expect(forReview.length).toBeGreaterThan(0);
      expect(forReview.every((where) => where.startsWith(path))).toBe(true);
    }
    expect(read(inUs(DECLINED), abroad(DECLINED)).forReview).toEqual([]);
    expect(read(inUs(words), abroad(words)).losses).toEqual([]);
  });

  it("does not take another reason for no answer as declining", () => {
    const { genderIdentity, genderDeclined, losses } = read(inUs(concept(ABSENT, "unknown")));
    expect([genderIdentity, genderDeclined]).toEqual([null, false]);
    expect(losses).toHaveLength(1);
  });
});

describe("sensitivity", () => {
  const system = "http://terminology.hl7.org/CodeSystem/v3-Confidentiality";
  const resource = toFhirCondition(fx.condition, ref);
  const labels = [
    ["standard", NONE],
    ["sensitive", [{ system, code: "R" }]],
    ["highly_sensitive", [{ system, code: "V" }]],
  ] as const;
  it("lists every value", () => {
    expectComplete(labels, SensitivityTier.options);
  });
  it.each(labels)("exports %s", (sensitivity, security) => {
    const { meta } = toFhirCondition({ ...fx.condition, sensitivity }, ref);
    expect(meta?.security).toEqual(security);
  });
  it.each([
    ["U", "standard"],
    ["L", "standard"],
    ["M", "standard"],
    ["N", "standard"],
    ["R", "sensitive"],
    ["V", "highly_sensitive"],
    ["not-a-code", "sensitive"],
  ])("imports %s as %s", (code, sensitivity) => {
    const meta = { security: [{ system, code }] };
    expect(fromFhirCondition({ ...resource, meta }).sensitivity).toBe(sensitivity);
  });
  it("uses the strictest of several labels, and standard when there is none", () => {
    const security = ["N", "V", "R"].map((code) => ({ system, code }));
    expect(fromFhirCondition({ ...resource, meta: { security } }).sensitivity).toBe(
      "highly_sensitive",
    );
    expect(fromFhirCondition({ ...resource, meta: {} }).sensitivity).toBe("standard");
  });
});
