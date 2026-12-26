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
    ["total in words only", [quantity(10)], [{ ...quantity(10), text: "take two, 20 mg total" }]],
    ["amount in words only", [quantity(10)], [{ text: "20 mg" }]],
    [
      "unit, or does it: its own unit and code disagree",
      [{ doseAndRate: [{ doseQuantity: { value: 10, unit: "mg", code: "mL" } }] }],
      [{ text: "10 mg" }],
    ],
    ["unit in words only", [quantity(10)], [{ ...quantity(10), text: "10 mL" }]],
    ["dose, and the statement none", [{ route: { text: "by mouth" } }], [{ text: "1 tablet" }]],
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
    ["value, restated in words", [quantity(10)], [{ ...quantity(10), text: "10 mg" }]],
    ["value, only in words", [quantity(2.5)], [{ text: "Take 2.5mg." }]],
    [
      "text, but no value",
      [{ ...quantity(1, "tablet"), text: "1 tablet" }],
      [{ text: "1 tablet" }],
    ],
  ])("does not when the prescription has the same %s", (_what, dosage, instruction) => {
    expect(importWith(dosage, instruction)).toEqual([{ path: PRESCRIPTION, kind: "dropped" }]);
  });

  const DOSELESS: Array<[string, Dosage]> = [
    ["only a route", { route: { text: "by mouth" } }],
    ["only a frequency", { timing: { code: { text: "daily" } } }],
    ["a unit without a value", { doseAndRate: [{ doseQuantity: { unit: "mg" } as Quantity }] }],
  ];

  it.each(DOSELESS)("a dosage with %s asks only beside a dose in the prescription", (_, dosage) => {
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage: [dosage] }))).toEqual([]);
    expect(importWith([dosage], [quantity(10)])).toEqual(
      expect.arrayContaining([
        { path: "MedicationStatement.dosage[0]", kind: "needs_review" },
        { path: PRESCRIPTION, kind: "needs_review" },
      ]),
    );
  });

  it("does not ask about a medicine with no dose anywhere, so our own export stays quiet", () => {
    const doseless = { ...fx.medication, doseValue: null, doseUnit: null, doseText: null };
    for (const record of [
      doseless,
      { ...doseless, route: null },
      { ...doseless, route: null, frequencyText: null },
    ]) {
      expect(reviewsOf(fromFhirMedication(toFhirMedication(record, ref)))).toEqual([]);
    }
  });

  it("asks for a review of another route in the prescription", () => {
    const ROUTES = "http://snomed.info/sct";
    const oral = { coding: [{ system: ROUTES, code: "26643006", display: "Oral route" }] };
    const rectal = { coding: [{ system: ROUTES, code: "37161004", display: "Rectal route" }] };
    const asks = (ours: CodeableConcept | undefined, theirs: CodeableConcept | undefined) =>
      importWith(
        [{ ...quantity(10), ...(ours && { route: ours }) }],
        [{ ...quantity(10), ...(theirs && { route: theirs }) }],
      ).some((l) => l.path.startsWith(PRESCRIPTION) && l.kind === "needs_review");
    expect(asks(oral, rectal)).toBe(true);
    expect(asks({ text: "by mouth" }, { text: "rectally" })).toBe(true);
    expect(asks({ ...oral, text: "Same words" }, { ...rectal, text: "Same words" })).toBe(true);
    // The record would not say that it is not taken by mouth.
    expect(asks(undefined, rectal)).toBe(true);
    expect(asks(oral, { ...oral, text: "By mouth" })).toBe(false);
    expect(asks({ text: "By mouth" }, { text: "by  mouth" })).toBe(false);
    expect(asks(oral, undefined)).toBe(false);
    // Words against the code that both share.
    expect(asks(oral, { ...oral, text: "rectally" })).toBe(true);
    expect(asks({ coding: [{ system: ROUTES, code: "26643006" }] }, { ...oral, text: "PR" })).toBe(
      true,
    );
    expect(asks(oral, { ...oral, text: "Not by mouth" })).toBe(true);
    expect(
      asks({ coding: [oral.coding[0]!] }, { coding: [{ ...oral.coding[0]!, display: "PO" }] }),
    ).toBe(false);
    expect(asks({ text: "By mouth" }, { text: "Not by mouth" })).toBe(true);
    // Two routes in one.
    expect(asks(oral, { coding: [...oral.coding, ...rectal.coding] })).toBe(true);
  });

  it("asks for a review of a route that names two, or denies its code", () => {
    const oral = { system: "http://snomed.info/sct", code: "26643006", display: "Oral route" };
    const rectal = { system: "http://snomed.info/sct", code: "37161004" };
    const review = (route: CodeableConcept) =>
      reviewsOf(fromFhirMedication({ ...statement, dosage: [{ ...quantity(10), route }] }));
    for (const route of [
      { coding: [oral, rectal] },
      { coding: [oral], text: "Rectal" },
      { coding: [oral], text: "By mouth or rectally" },
    ]) {
      const paths = review(route);
      expect(paths).toHaveLength(1);
      expect(paths[0]).toMatch(/^MedicationStatement\.dosage\[0\]\.route/);
    }
    expect(review({ coding: [oral], text: "By mouth" })).toEqual([]);
    // Words that do not name the route of the code, also when we do not know them.
    const coded = (code: string, text: string) => ({ coding: [{ ...rectal, code }], text });
    for (const [code, text] of [
      ["26643006", "Swallow"],
      ["26643006", "Transdermal patch"],
      ["26643006", "Buccal"],
      ["26643006", "Injection"],
      ["26643006", "Oral injection"],
      ["78421000", "Injection"],
      ["78421000", "SubQ"],
      ["34206005", "Intradermal"],
      ["447694001", "As directed"],
    ] as const) {
      expect(review(coded(code, text)), `${code} ${text}`).toHaveLength(1);
    }
    // A code we do not know, with words that do not agree with each other.
    const other = { ...rectal, code: "1", display: "Intrathecal" };
    expect(review({ coding: [other], text: "By mouth" })).toHaveLength(1);
    expect(review({ coding: [other], text: "Intrathecal" })).toEqual([]);
    for (const [code, text] of [
      ["34206005", "SubQ"],
      ["34206005", "sub-q"],
      ["34206005", "S.C. injection"],
      ["34206005", "Under the skin"],
      ["45890007", "Transdermal route (qualifier value)"],
      ["54471007", "Buccal"],
      ["372464004", "Intradermal injection"],
      ["78421000", "Intramuscular"],
    ] as const) {
      expect(review(coded(code, text)), `${code} ${text}`).toEqual([]);
    }
    // Typed by the user and kept as it is.
    expect(review({ text: "by mouth or rectally" })).toEqual([]);
  });

  it.each([
    ["20 mg total", 10, "mg"],
    ["take two, 20 mg total", 10, "mg"],
    ["10-20 mg", 10, "mg"],
    ["10 mg, at most 40 mg a day", 10, "mg"],
    ["10 mcg", 10, "mg"],
    ["10 mL", 10, "mg"],
    ["2 tablets", 1, "tablet"],
    ["2 tabs", 1, "tablet"],
    ["2 tablets", 1, "tab"],
    ["2 capsules", 1, "cap"],
    ["5-10 mg", 10, "mg"],
    ["5 to 10 mg", 10, "mg"],
    ["5 – 10 mg", 10, "mg"],
    ["1-2 tablets", 2, "tablet"],
    ["2 x 10 mg", 10, "mg"],
    ["10 mg x 2", 10, "mg"],
    ["2 × 10 mg", 10, "mg"],
    ["two tablets", 1, "tablet"],
    ["½ tablet", 1, "tablet"],
    ["1/2 tablet", 1, "tablet"],
    ["1½ tablets", 0.5, "tablet"],
    ["1 1/2 tablets", 0.5, "tablet"],
    ["one and a half tablets", 0.5, "tablet"],
    ["¼ tablet", 1, "tablet"],
    ["a tablet", 2, "tablet"],
    ["a teaspoon", 5, "mL"],
    ["twenty mg", 10, "mg"],
    ["10 mg twice", 10, "mg"],
    ["double dose of 10 mg", 10, "mg"],
    ["10 mg/kg", 10, "mg"],
    ["10 mg per kg", 10, "mg"],
    ["1 tablet twice daily and 2 at night", 1, "tablet"],
    ["1 tablet every 4-6 hours", 1, "tablet"],
    ["0,500 mg", 500, "mg"],
    ["1 g", 100, "mg"],
    ["II tablets", 1, "tablet"],
    // A number of tablets says nothing about milligrams that we can check.
    ["half a tablet", 2.5, "mg"],
    ["2 tablets", 10, "mg"],
    ["1 tablet (10 mg)", 1, "tablet"],
    ["one 10mg tablet twice a day for 5 days", 10, "mg"],
    ["10 mg", 10, ""],
  ])("asks for a review of the text %j beside %d %s", (text, value, unit) => {
    const dosage = [{ ...quantity(value, unit), text }];
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage }))).toContain(
      "MedicationStatement.dosage[0].text",
    );
    // The same in a prescription that has its own coded dose.
    const reviews = importWith([quantity(value, unit)], dosage).filter(
      (l) => l.kind === "needs_review",
    );
    expect(reviews.map((l) => l.path).join()).toContain(PRESCRIPTION);
  });

  it.each([
    ["10 mg", 10, "mg"],
    ["10 mg twice daily", 10, "mg"],
    ["10mg tablet twice a day for 5 days", 10, "mg"],
    ["Take 1 tablet by mouth every 8 hours for 7 days", 1, "tablet"],
    ["one tab daily", 1, "tablet"],
    ["500 mg", 0.5, "g"],
    ["0.5 g", 500, "mg"],
    ["1,000 mg", 1000, "mg"],
    ["2,5 mg", 2.5, "mg"],
    ["10.0 milligrams", 10, "mg"],
    ["50 µg", 50, "mcg"],
    ["50 μg", 50, "ug"],
    ["5 ml", 5, "mL"],
    ["2 puffs 2 times a day", 2, "puff"],
    ["two drops at 8 am", 2, "drop"],
    ["10 units at 8:30 p.m.", 10, "unit"],
    ["½ tablet", 0.5, "tablet"],
    ["half a tablet", 0.5, "tablet"],
    ["1/2 tab", 0.5, "tablet"],
    ["a capsule every day", 1, "capsule"],
    ["1 tablet(s) three times a day", 1, "tablet"],
    ["1 sachet", 1, "sachet"],
    ["in the morning", 10, "mg"],
  ])("does not for the text %j beside %d %s", (text, value, unit) => {
    const dosage = [{ ...quantity(value, unit), text }];
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage }))).toEqual([]);
    expect(importWith([quantity(value, unit)], dosage)).toEqual([
      { path: PRESCRIPTION, kind: "dropped" },
    ]);
  });

  it.each([
    ["mg", "ug"],
    ["mg", "mL"],
    ["g", "mg"],
    ["tablet", "{capsule}"],
  ])("asks for a review of a dose with the unit %j and the code %j", (unit, code) => {
    const doseQuantity = { value: 10, unit, system: "http://unitsofmeasure.org", code };
    const dosage = [{ doseAndRate: [{ doseQuantity }] }];
    // The unit is kept, so what a person must look at is mostly the code.
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage })).join()).toContain(
      "MedicationStatement.dosage[0].doseAndRate[0].doseQuantity",
    );
  });

  it.each([
    ["mcg", "ug"],
    ["ML", "mL"],
    ["tablets", "{tbl}"],
    ["IU", "[iU]"],
  ])("does not for a dose with the unit %j and the code %j", (unit, code) => {
    const doseQuantity = { value: 10, unit, system: "http://unitsofmeasure.org", code };
    const dosage = [{ doseAndRate: [{ doseQuantity }] }];
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage }))).toEqual([]);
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
