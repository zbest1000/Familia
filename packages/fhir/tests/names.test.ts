import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirCondition,
  fromFhirEncounter,
  fromFhirImmunization,
  fromFhirMedication,
  toFhirAllergy,
  toFhirCondition,
  toFhirEncounter,
  toFhirImmunization,
  toFhirMedication,
} from "../src/index.js";

import * as fx from "./fixtures.js";

import type { MappingLoss } from "../src/index.js";
import type { CodeableConcept } from "fhir/r4";

// The record keeps one name. Words beside it that deny or doubt it, or that it
// denies, need a person. Ordinary names must not.

const { ref } = fx;
const SNOMED = "http://snomed.info/sct";
const coded = (text: string | undefined, ...displays: string[]): CodeableConcept => ({
  coding: displays.map((display, i) => ({ system: SNOMED, code: String(i + 1), display })),
  ...(text === undefined ? {} : { text }),
});
const reviewsOf = ({ losses }: { losses: MappingLoss[] }) =>
  losses.filter((l) => l.kind === "needs_review").map((l) => l.path);
const reviewCondition = (code: CodeableConcept) =>
  reviewsOf(fromFhirCondition({ ...toFhirCondition(fx.condition, ref), code }));

const IN_DOUBT: Array<[string, string]> = [
  ["Not diabetes", "Diabetes mellitus"],
  ["No diabetes", "Type 2 DM"],
  ["Diabetes ruled out", "Diabetes mellitus"],
  ["Diabetes - excluded", "Diabetes mellitus"],
  ["Diabetes, not confirmed", "Diabetes mellitus"],
  ["Diabetes: patient does not have this", "Diabetes mellitus"],
  ["Diabetes (isn’t present)", "Diabetes mellitus"],
  ["Never had diabetes", "Diabetes mellitus"],
  ["No longer diabetic", "Diabetes mellitus"],
  ["Denies diabetes", "Diabetes mellitus"],
  ["No evidence of diabetes", "Diabetes mellitus"],
  ["Negative for diabetes", "Diabetes mellitus"],
  ["Without diabetes", "Diabetes mellitus"],
  ["r/o diabetes", "Diabetes mellitus"],
  ["Rule out diabetes", "Diabetes mellitus"],
  ["Diabetes unlikely", "Diabetes mellitus"],
  ["Suspected diabetes", "Diabetes mellitus"],
  ["Possible diabetes", "Diabetes mellitus"],
  ["Diabetes?", "Diabetes mellitus"],
  ["Diabetes ？", "Diabetes mellitus"],
  ["Not diabetes?", "Not diabetes"],
  ["NKDA", "Allergy to penicillin"],
  ["Query asthma", "Asthma"],
  ["Diabetes, disproven", "Diabetes mellitus"],
  ["Absence of diabetes", "Diabetes mellitus"],
  ["Free of diabetes", "Diabetes mellitus"],
  // A negation inside a name counts when the other side says the opposite.
  ["Non-diabetic retinopathy", "Diabetic retinopathy"],
  ["Non-diabetic", "Diabetes mellitus"],
  ["Non-Hodgkin lymphoma", "Hodgkin lymphoma"],
  ["Nonallergic rhinitis", "Allergic rhinitis"],
  ["Non-insulin-dependent diabetes mellitus", "Insulin-dependent diabetes mellitus"],
  ["Migraine without aura", "Migraine with aura"],
  ["Type 2 diabetes without complications", "Type 2 diabetes with complication"],
  ["Epilepsy, not intractable", "Epilepsy, intractable"],
  ["Leukemia not having achieved remission", "Leukemia, in remission"],
  // The same number of negations, about different things.
  ["Diabetes, not hypertension", "Hypertension, not diabetes"],
  ["Not otherwise specified diabetes, ruled out", "Diabetes, not otherwise specified"],
];

const ORDINARY: Array<[string, string]> = [
  ["Hypertension", "Hypertensive disorder, systemic arterial (disorder)"],
  ["Diabetes", "Diabetes mellitus, not otherwise specified"],
  ["Diabetes NOS", "Diabetes mellitus"],
  ["Headache", "Headache, not elsewhere classified"],
  ["Anemia", "Anemia NEC"],
  ["Asthma", "Asthma, not specified as acute"],
  ["Type 2 diabetes", "Non-insulin-dependent diabetes mellitus"],
  ["Non-insulin dependent diabetes", "Type 2 diabetes mellitus"],
  ["Lymphoma", "Non-Hodgkin's lymphoma (disorder)"],
  ["NHL", "Non-Hodgkin lymphoma"],
  ["Lung cancer", "Non-small cell lung cancer"],
  ["NSTEMI", "Acute non-ST segment elevation myocardial infarction"],
  ["Fatty liver", "Nonalcoholic steatohepatitis (NASH)"],
  ["Type 2 diabetes mellitus", "Type 2 diabetes mellitus without complications"],
  ["Migraine", "Migraine without aura, not intractable, without status migrainosus"],
  ["Epilepsy", "Epilepsy, unspecified, not intractable, without status epilepticus"],
  ["Hernia", "Unilateral inguinal hernia with no obstruction or gangrene"],
  ["Acute lymphoblastic leukemia", "Acute lymphoblastic leukemia not having achieved remission"],
  ["Hemorrhoids", "Hemorrhoids without hemorrhage"],
  ["Concussion", "Concussion without loss of consciousness, initial encounter"],
  ["NPO", "Nothing by mouth"],
  ["Nothing by mouth", "NPO status"],
  ["Mastectomy", "Acquired absence of left breast"],
  ["Epilepsy", "Absence epilepsy"],
  ["Preeclampsia", "Pre-eclampsia, not delivered"],
  ["COVID-19 exposure", "Contact with and (suspected) exposure to COVID-19"],
  ["Trisomy", "Karyotype no. 21 trisomy"],
  ["Breast cancer", "HER2-negative carcinoma of breast"],
  ["Nodule of thyroid", "Thyroid nodule (disorder)"],
  ["Notalgia", "Notalgia paresthetica"],
  ["Knot in muscle", "Muscle knot"],
  // The same negation on both sides.
  ["No known allergies", "No known allergy (situation)"],
  ["NKDA", "No known drug allergy"],
  ["Not pregnant", "Not pregnant (finding)"],
  ["Never smoker", "Never smoked tobacco"],
  ["Suspected COVID-19", "Suspected disease caused by SARS-CoV-2"],
  ["Diabetes ruled out", "Diabetes mellitus ruled out"],
  ["Diabetes?", "Diabetes mellitus?"],
];

describe("a condition name", () => {
  it.each(IN_DOUBT)("asks a person about %j beside %j", (one, other) => {
    expect(reviewCondition(coded(one, other))).toEqual(["Condition.code.coding[0].display"]);
    expect(reviewCondition(coded(other, one))).toEqual(["Condition.code.coding[0].display"]);
    // Without a text, the first display is the name.
    expect(reviewCondition(coded(undefined, one, other))).toEqual([
      "Condition.code.coding[1].display",
    ]);
  });

  it.each(ORDINARY)("stays quiet about %j beside %j", (one, other) => {
    expect(reviewCondition(coded(one, other))).toEqual([]);
    expect(reviewCondition(coded(other, one))).toEqual([]);
    expect(reviewCondition(coded(undefined, one, other))).toEqual([]);
  });

  it("stays quiet about what the user typed, also with a code", () => {
    for (const [name] of IN_DOUBT) {
      const typed = { ...fx.condition, name };
      expect(reviewsOf(fromFhirCondition(toFhirCondition(typed, ref)))).toEqual([]);
    }
  });
});

describe("other names", () => {
  const allergy = toFhirAllergy(fx.allergy, ref);
  const medication = toFhirMedication(fx.medication, ref);
  const importers: Array<[string, (value: CodeableConcept) => { losses: MappingLoss[] }]> = [
    ["AllergyIntolerance.code", (code) => fromFhirAllergy({ ...allergy, code })],
    [
      "AllergyIntolerance.reaction[0].substance",
      (substance) =>
        fromFhirAllergy({
          ...allergy,
          code: { text: "Penicillin" },
          reaction: [{ substance, manifestation: [{ text: "Hives" }] }],
        }),
    ],
    [
      "AllergyIntolerance.reaction[0].manifestation[0]",
      (concept) => fromFhirAllergy({ ...allergy, reaction: [{ manifestation: [concept] }] }),
    ],
    [
      "Immunization.vaccineCode",
      (vaccineCode) =>
        fromFhirImmunization({ ...toFhirImmunization(fx.immunization, ref), vaccineCode }),
    ],
    [
      "MedicationStatement.medicationCodeableConcept",
      (medicationCodeableConcept) =>
        fromFhirMedication({ ...medication, medicationCodeableConcept }),
    ],
    [
      "MedicationStatement.contained[2].code",
      (code) => {
        const { medicationCodeableConcept: _concept, ...rest } = medication;
        const contained = [
          ...(medication.contained ?? []),
          { resourceType: "Medication" as const, id: "m", code },
        ];
        return fromFhirMedication({ ...rest, medicationReference: { reference: "#m" }, contained });
      },
    ],
    [
      "MedicationStatement.reasonCode[0]",
      (reason) => fromFhirMedication({ ...medication, reasonCode: [reason] }),
    ],
    [
      "Encounter.type[0]",
      (type) => fromFhirEncounter({ ...toFhirEncounter(fx.encounter, ref), type: [type] }),
    ],
    [
      "Encounter.reasonCode[0]",
      (reason) =>
        fromFhirEncounter({ ...toFhirEncounter(fx.encounter, ref), reasonCode: [reason] }),
    ],
  ];

  it.each(importers)("%s asks about a denial or question on one side only", (path, review) => {
    const asked = (value: CodeableConcept) =>
      reviewsOf(review(value)).filter((p) => p.startsWith(path) || path.startsWith(p));
    for (const [one, other] of [
      ["Not penicillin", "Penicillin"],
      ["Penicillin", "Penicillin?"],
      ["Penicillin", "Penicillin - ruled out"],
    ] as const) {
      expect(asked(coded(one, other)), `${one} / ${other}`).toHaveLength(1);
    }
    // These two are compared with another name, or with none, not with each other.
    const isOwnName = !["AllergyIntolerance.reaction[0].substance", "Encounter.type[0]"].includes(
      path,
    );
    for (const [one, other] of [
      ["Penicillin", "Product containing penicillin (medicinal product)"],
      ["Penicillin", "Penicillin, not otherwise specified"],
      ...(isOwnName ? [["Not penicillin", "Not penicillin (finding)"]] : []),
    ]) {
      expect(asked(coded(one, other)), `${one} / ${other}`).toEqual([]);
    }
  });

  it("asks when the prescription inside denies the medicine", () => {
    const contained = [
      {
        resourceType: "MedicationRequest" as const,
        id: "prescription",
        status: "active" as const,
        intent: "order" as const,
        subject: medication.subject,
        requester: { display: "Dr. Example" },
        medicationCodeableConcept: { text: "Not Examplol" },
      },
    ];
    const { derivedFrom: _from, ...rest } = medication;
    expect(reviewsOf(fromFhirMedication({ ...rest, contained }))).toEqual([
      "MedicationStatement.contained[0].medicationCodeableConcept.text",
    ]);
  });

  it("asks when a medicine's display text denies the medicine it points to", () => {
    const { medicationCodeableConcept: _concept, ...rest } = medication;
    const contained = [
      ...(medication.contained ?? []),
      { resourceType: "Medication" as const, id: "m", code: { text: "Examplol" } },
    ];
    const review = (display: string) =>
      reviewsOf(
        fromFhirMedication({
          ...rest,
          medicationReference: { reference: "#m", display },
          contained,
        }),
      );
    expect(review("Not Examplol")).toHaveLength(1);
    expect(review("Examplol 5 mg")).toEqual([]);
  });

  it("asks when a visit's words deny its code, though the record keeps no name", () => {
    const visit = toFhirEncounter(fx.encounter, ref);
    const review = (...type: CodeableConcept[]) => reviewsOf(fromFhirEncounter({ ...visit, type }));
    const code = { system: SNOMED, code: "1" };
    expect(review({ coding: [code], text: "Not a dental checkup" })).toHaveLength(1);
    expect(review({ coding: [code], text: "Dental checkup" })).toEqual([]);
    expect(review({ text: "Dental" }, { text: "Not dental" })).toHaveLength(1);
    expect(review({ text: "Dental" }, { text: "Annual checkup" })).toEqual([]);
  });

  it("asks when words deny the code for anaphylaxis, which sets the severity", () => {
    const review = (text: string) =>
      reviewsOf(
        fromFhirAllergy({
          ...allergy,
          reaction: [{ manifestation: [{ coding: [{ system: SNOMED, code: "39579001" }], text }] }],
        }),
      );
    expect(review("No anaphylaxis")).toHaveLength(1);
    expect(review("Anaphylaxis?")).toHaveLength(1);
    expect(review("Anaphylactic shock")).toEqual([]);
  });

  it("asks when the description of a reaction denies it", () => {
    const review = (description: string) =>
      reviewsOf(
        fromFhirAllergy({
          ...allergy,
          reaction: [{ manifestation: [{ text: "Hives" }], description }],
        }),
      );
    expect(review("Not hives")).toHaveLength(1);
    expect(review("Hives on both arms")).toEqual([]);
  });
});

describe("a severity", () => {
  const MILD = { system: SNOMED, code: "255604002" };
  const SEVERE = { system: SNOMED, code: "24484000" };
  const review = (severity: CodeableConcept) =>
    reviewsOf(fromFhirCondition({ ...toFhirCondition(fx.condition, ref), severity }));

  it.each<[string, CodeableConcept]>([
    ["another severity in the text", { coding: [MILD], text: "Severe" }],
    ["another severity in the display", { coding: [{ ...MILD, display: "Severe" }] }],
    ["another severity as well", { coding: [MILD], text: "Mild to moderate" }],
    ["a question", { coding: [{ ...MILD, display: "Mild" }], text: "Mild?" }],
    ["a denial", { coding: [{ ...SEVERE, display: "Severe" }], text: "Not severe" }],
    ["a second code that disagrees", { coding: [MILD, SEVERE] }],
    ["words for a severity whose code we do not know", { text: "Severe" }],
  ])("asks a person about %s", (_what, severity) => {
    expect(review(severity)).toHaveLength(1);
  });

  it.each<[string, CodeableConcept]>([
    ["the same words", { coding: [{ ...MILD, display: "Mild" }], text: "mild" }],
    ["the published display", { coding: [{ ...SEVERE, display: "Severe (severity modifier)" }] }],
    ["no words", { coding: [MILD] }],
    ["other words", { coding: [{ ...MILD, display: "Leve" }] }],
  ])("stays quiet about %s", (_what, severity) => {
    expect(review(severity)).toEqual([]);
  });

  it("of an allergy asks when the description names another one", () => {
    const reviewReaction = (description: string) =>
      reviewsOf(
        fromFhirAllergy({
          ...toFhirAllergy(fx.allergy, ref),
          reaction: [{ manifestation: [{ text: "Hives" }], severity: "mild", description }],
        }),
      );
    expect(reviewReaction("Severe hives")).toHaveLength(1);
    expect(reviewReaction("Mild hives")).toEqual([]);
  });
});
