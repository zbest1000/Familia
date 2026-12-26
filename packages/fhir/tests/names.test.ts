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
import type { AllergyIntoleranceReaction, CodeableConcept } from "fhir/r4";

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
  ["No 5-ASA allergy", "Allergy to 5-aminosalicylic acid"],
  ["No 21-hydroxylase deficiency", "21-hydroxylase deficiency"],
  ["No 3rd degree burn", "Third degree burn"],
  ["Patient with no epilepsy", "Seizure disorder"],
  ["Patient without epilepsy", "Patient has seizures"],
  ["Diabetes: patient without diabetes", "Diabetes"],
  ["Patient without diabetes, hypertension or asthma", "Hypertension"],
  ["Diabetes without complications ruled out", "Diabetes"],
  ["Absence of seizures", "Epilepsy"],
  ["Without diabetes", "Type 2 DM"],
  ["Free of cancer", "Malignant neoplasm of breast"],
  ["Diabetes absent", "Diabetes"],
  ["Exclude diabetes", "Diabetes"],
  ["Suspect diabetes", "Diabetes"],
  ["Maybe diabetes", "Diabetes"],
  ["May have diabetes", "Diabetes"],
  ["Might be diabetes", "Diabetes"],
  ["Provisional: diabetes", "Diabetes"],
  ["Differential: diabetes", "Diabetes"],
  ["Uncertain asthma", "Asthma"],
  ["Unsure if asthma", "Asthma"],
  ["Penicillin allergy - negative", "Penicillin allergy"],
  ["Neither diabetes nor asthma", "Diabetes"],
  ["Non-diabetic retinopathy", "Diabetic retinopathy"],
  ["Non-Hodgkin lymphoma", "Hodgkin lymphoma"],
  ["Non Hodgkin lymphoma", "Hodgkin lymphoma"],
  ["Nonallergic rhinitis", "Allergic rhinitis"],
  ["Non-ischemic cardiomyopathy", "Ischemic cardiomyopathy"],
  ["Non-insulin-dependent diabetes mellitus", "Insulin-dependent diabetes mellitus"],
  ["Non-ST elevation myocardial infarction", "ST elevation myocardial infarction"],
  ["Non-diabetic", "Diabetes"],
  ["Non-Hodgkin lymphoma", "Hodgkin or non-Hodgkin lymphoma"],
  ["NSTEMI", "STEMI"],
  ["Atypical pneumonia", "Typical pneumonia"],
  ["Inactive tuberculosis", "Active tuberculosis"],
  ["Asymptomatic HIV", "Symptomatic HIV"],
  ["Unstable angina", "Stable angina"],
  ["Un-controlled asthma", "Controlled asthma"],
  ["Incomplete miscarriage", "Complete miscarriage"],
  ["Irregular heartbeat", "Regular heartbeat"],
  ["Abnormal ECG", "Normal ECG"],
  ["Peanut allergy entered in error", "Peanut allergy"],
  ["Peanut allergy (removed)", "Peanut allergy"],
  ["Tolerates penicillin", "Penicillin"],
  ["Penicillin tolerated", "Penicillin"],
  ["Unable to confirm diabetes", "Diabetes"],
  ["Cannot confirm diabetes", "Diabetes"],
  ["Concern for sepsis", "Sepsis"],
  ["Suspicious for melanoma", "Melanoma"],
  ["Syphilis, non-reactive", "Syphilis"],
  ["Syphilis nonreactive", "Syphilis"],
  ["No evidence of cancer", "Cancer"],
  ["Lung cancer with no evidence of disease", "Lung cancer"],
  ["Lung cancer without evidence of disease", "Lung cancer"],
  ["Penicillin allergy with no reaction", "Penicillin allergy"],
  ["Hypothyroidism", "Hyperthyroidism"],
  ["Hypotension", "Hypertensive disorder"],
  // The other side has what the ending denies.
  ["GERD without esophagitis", "GERD with esophagitis"],
  ["Urinary tract infection, uncomplicated", "Complicated UTI"],
  ["COPD without acute exacerbation", "Acute exacerbation of COPD"],
  ["Diabetes ruled out, without complications", "T2DM"],
  ["T2DM with ketoacidosis", "Type 2 diabetes mellitus without complications"],
  ["T2DM w/ ketoacidosis", "Type 2 diabetes mellitus without complications"],
  ["Asthma with exacerbation", "Asthma, uncomplicated"],
  ["UTI with sepsis", "Urinary tract infection, site not specified"],
  ["None", "Diabetes"],
  ["Non diabetic", "Diabetes"],
  ["History of diabetes", "Diabetes"],
  ["h/o diabetes", "Diabetes"],
  ["Family history of diabetes", "Diabetes"],
  ["Risk of diabetes", "Diabetes"],
  ["Screening for diabetes", "Diabetes"],
  ["Exposure to measles", "Measles"],
  ["Suspected exposure to measles", "Measles"],
  ["NKA", "Allergy to penicillin"],
  ["NKFA", "Allergy to peanut"],
  ["N.K.D.A.", "Allergy to penicillin"],
  ["Migraine without aura", "Migraine with aura"],
  ["Type 2 diabetes without complications", "Type 2 diabetes with complication"],
  ["Epilepsy, not intractable", "Epilepsy, intractable"],
  ["Leukemia not having achieved remission", "Leukemia, in remission"],
  ["No known penicillin allergy, latex allergy", "No known latex allergy, penicillin allergy"],
  // Published names that ask although they agree. We accept that (see the README).
  ["Asthma", "Asthma, not specified as acute"],
  ["Migraine", "Migraine without aura, not intractable, without status migrainosus"],
  ["Acute lymphoblastic leukemia", "Acute lymphoblastic leukemia not having achieved remission"],
  ["Mastectomy", "Acquired absence of left breast"],
  ["Epilepsy", "Absence epilepsy"],
  ["Preeclampsia", "Pre-eclampsia, not delivered"],
  ["COVID-19 exposure", "Contact with and (suspected) exposure to COVID-19"],
  ["Breast cancer", "HER2-negative carcinoma of breast"],
  ["Tetanus and diphtheria vaccine", "Td (adult), 2 Lf tetanus toxoid, not adsorbed"],
  ["Observation", "Encounter for observation for suspected condition ruled out"],
  // The same marker on both sides, but other words around it.
  ["Not controlled diabetes", "Not diabetes"],
  ["Breast cancer, HER2 negative", "Breast cancer negative"],
  ["Never smoker", "Never smoked tobacco"],
  ["Suspected COVID-19", "Suspected disease caused by SARS-CoV-2"],
  ["Diabetes ruled out", "Diabetes mellitus ruled out"],
  ["Diabetes?", "Diabetes mellitus?"],
  ["History of breast cancer", "History of malignant neoplasm of breast"],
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
  ["Type 2 diabetes", "Non-insulin-dependent diabetes mellitus"],
  ["Non-insulin dependent diabetes", "Type 2 diabetes mellitus"],
  ["Lymphoma", "Non-Hodgkin's lymphoma (disorder)"],
  ["NHL", "Non-Hodgkin lymphoma"],
  ["Lung cancer", "Non-small cell lung cancer"],
  ["NSTEMI", "Acute non-ST segment elevation myocardial infarction"],
  ["Fatty liver", "Nonalcoholic steatohepatitis (NASH)"],
  ["Type 2 diabetes mellitus", "Type 2 diabetes mellitus without complications"],
  ["Hernia", "Unilateral inguinal hernia with no obstruction or gangrene"],
  ["Hemorrhoids", "Hemorrhoids without hemorrhage"],
  ["Concussion", "Concussion without loss of consciousness, initial encounter"],
  ["Migraine", "Migraine without aura"],
  ["Epilepsy", "Epilepsy, unspecified, without status epilepticus"],
  ["Asthma, unspecified", "Asthma w/o status asthmaticus"],
  // Fixed endings of ICD-10 names, whatever the other side is called.
  ["Type 2 diabetes mellitus without complications", "T2DM"],
  ["Type 1 diabetes mellitus without complication", "Juvenile diabetes"],
  ["Gastro-esophageal reflux disease without esophagitis", "GERD"],
  ["Urinary tract infection, site not specified", "UTI"],
  ["Asthma, uncomplicated", "Reactive airway disease"],
  ["Chronic obstructive pulmonary disease without acute exacerbation", "COPD"],
  ["Emphysema without exacerbation", "COPD"],
  ["Asthma without status asthmaticus", "Reactive airway disease"],
  // An opposite that the other side does not name, or names in the same way.
  ["Non-insulin-dependent diabetes mellitus", "Type 2 diabetes mellitus"],
  ["Non-Hodgkin lymphoma", "Non-Hodgkin's lymphoma, unspecified"],
  ["Non Hodgkin lymphoma", "Non-Hodgkin's lymphoma"],
  ["Non Hodgkin lymphoma", "Lymphoma, non Hodgkin"],
  ["Nonsteroidal anti-inflammatory", "NSAID"],
  ["Atypical pneumonia", "Mycoplasma pneumonia"],
  ["Unstable angina", "Angina, unstable"],
  ["Inactive tuberculosis", "Latent tuberculosis"],
  // Words that only look like an opposite.
  ["Vitamin D deficiency", "Deficiency of calcium and vitamin D"],
  ["Acute infection of intestine", "Intestinal infectious disease"],
  ["Factor VIII", "Factor nr 8"],
  ["NPO", "Nothing by mouth"],
  ["Nothing by mouth", "NPO status"],
  ["Trisomy", "Karyotype no. 21 trisomy"],
  ["Nodule of thyroid", "Thyroid nodule (disorder)"],
  ["Notalgia", "Notalgia paresthetica"],
  ["Knot in muscle", "Muscle knot"],
  // The same negation on both sides.
  ["No known allergies", "No known allergy (situation)"],
  ["Suspected measles", "suspected Measles (disorder)"],
  ["Measles?", "MEASLES ?"],
  ["NKDA", "No known drug allergy"],
  ["N.K.D.A.", "nkda"],
  ["Not pregnant", "Not pregnant (finding)"],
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

  it("asks about a very long name without reading it", () => {
    // The processor's time, so that other tests on the same machine change nothing.
    const start = process.cpuUsage();
    const long = " non a".repeat(17_000);
    expect(reviewCondition(coded(long, "Asthma"))).toHaveLength(2);
    expect(reviewCondition(coded("Asthma", long))).toEqual(["Condition.code.coding[0].display"]);
    expect(reviewCondition(coded(`${long} b`, long))).toHaveLength(2);
    expect(reviewCondition(coded("a".repeat(1000), "a".repeat(1000)))).toEqual([]);
    expect(process.cpuUsage(start).user / 1_000).toBeLessThan(2000);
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

  it("keeps quiet about a typed name in doubt beside its generic name", () => {
    const typed = { ...fx.medication, name: "Examplol?" };
    expect(reviewsOf(fromFhirMedication(toFhirMedication(typed, ref)))).toEqual([]);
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
  const HIVES = { manifestation: [{ text: "Hives" }] };
  const reviewReaction = (reaction: AllergyIntoleranceReaction) =>
    reviewsOf(fromFhirAllergy({ ...toFhirAllergy(fx.allergy, ref), reaction: [reaction] }));
  const MILD = { system: SNOMED, code: "255604002" };
  const SEVERE = { system: SNOMED, code: "24484000" };
  const review = (severity: CodeableConcept) =>
    reviewsOf(fromFhirCondition({ ...toFhirCondition(fx.condition, ref), severity }));

  it.each<[string, CodeableConcept]>([
    ["another severity in the text", { coding: [MILD], text: "Severe" }],
    ["another severity in the display", { coding: [{ ...MILD, display: "Severe" }] }],
    ["another severity as well", { coding: [MILD], text: "Mild to moderate" }],
    ["serious beside mild", { coding: [MILD], text: "Serious" }],
    ["a question", { coding: [{ ...MILD, display: "Mild" }], text: "Mild?" }],
    ["a worse end of a range", { coding: [MILD], text: "Mild to extreme" }],
    ["a grade", { coding: [MILD], text: "mild, grade 4" }],
    ["a word before it", { coding: [MILD], text: "More than mild" }],
    ["words we cannot read", { coding: [{ ...MILD, display: "Leve" }] }],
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
    ["minor for mild", { coding: [MILD], text: "Minor" }],
    ["the word severity", { coding: [MILD], text: "Mild severity" }],
  ])("stays quiet about %s", (_what, severity) => {
    expect(review(severity)).toEqual([]);
  });

  const ICD = "http://hl7.org/fhir/sid/icd-10-cm";
  const reviewName = (code: CodeableConcept, severity?: CodeableConcept) => {
    const { severity: _severity, ...rest } = toFhirCondition(fx.condition, ref);
    return reviewsOf(fromFhirCondition({ ...rest, code, ...(severity && { severity }) }));
  };

  it("asks when the name of a condition says another one", () => {
    const mild = { coding: [MILD] };
    expect(reviewName({ text: "Severe asthma" }, mild)).toEqual(["Condition.code.text"]);
    // The record would not say "severe" anywhere.
    const dropped = {
      text: "Asthma",
      coding: [{ system: ICD, code: "J45", display: "Severe asthma" }],
    };
    expect(reviewName(dropped)).toEqual(["Condition.code.coding[0].display"]);
    expect(reviewName(dropped, mild)).toHaveLength(1);
    expect(reviewName({ text: "Severe asthma" })).toHaveLength(1);
    expect(reviewName({ text: "Mild asthma" }, mild)).toEqual([]);
    expect(reviewName({ text: "Asthma" }, mild)).toEqual([]);
  });

  it("asks when the name of an allergy says another one", () => {
    const reviewCode = (code: CodeableConcept, severity: "mild" | "severe") =>
      reviewsOf(
        fromFhirAllergy({
          ...toFhirAllergy(fx.allergy, ref),
          code,
          reaction: [{ ...HIVES, severity }],
        }),
      );
    expect(reviewCode({ text: "Severe peanut allergy" }, "mild")).toHaveLength(1);
    expect(
      reviewCode({ text: "Peanut", coding: [{ display: "Severe peanut allergy" }] }, "mild"),
    ).toHaveLength(1);
    expect(reviewCode({ text: "Severe peanut allergy" }, "severe")).toEqual([]);
  });

  it.each<[string, AllergyIntoleranceReaction]>([
    ["the description", { ...HIVES, severity: "mild", description: "Severe hives" }],
    ["the reaction", { manifestation: [{ text: "Severe hives" }], severity: "mild" }],
    [
      "a coding of the reaction",
      {
        manifestation: [{ text: "Hives", coding: [{ display: "Severe hives" }] }],
        severity: "mild",
      },
    ],
    ["the reaction, a milder one", { manifestation: [{ text: "Minor rash" }], severity: "severe" }],
    ["the reaction, serious", { manifestation: [{ text: "Serious rash" }], severity: "moderate" }],
    ["the reaction, anaphylaxis", { manifestation: [{ text: "Anaphylaxis" }], severity: "severe" }],
    ["the description, anaphylactic", { ...HIVES, description: "Anaphylactic shock" }],
    ["words only", { manifestation: [{ text: "Severe hives" }] }],
    ["the description only", { ...HIVES, description: "Moderate" }],
  ])("of an allergy asks when another one is named in %s", (_what, reaction) => {
    expect(reviewReaction(reaction)).toHaveLength(1);
  });

  it.each<[string, AllergyIntoleranceReaction]>([
    ["the same one", { ...HIVES, severity: "mild", description: "Mild hives" }],
    ["another word for it", { ...HIVES, severity: "severe", description: "Serious hives" }],
    ["minor for mild", { ...HIVES, severity: "mild", description: "Minor hives" }],
    ["none", { ...HIVES, severity: "mild", description: "Hives" }],
    [
      "anaphylaxis with its code",
      {
        manifestation: [
          { coding: [{ system: SNOMED, code: "39579001" }], text: "Anaphylactic shock" },
        ],
        severity: "severe",
      },
    ],
  ])("of an allergy stays quiet when the words name %s", (_what, reaction) => {
    expect(reviewReaction(reaction)).toEqual([]);
  });
});
