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
      // No sign of doubt, and not its word.
      ...["Pending", "To be checked", "Ceased", "Aktiv", "See notes"],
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
    for (const text of [
      "Female?",
      "Not female",
      "No longer female",
      "Changed",
      "Boy",
      "See notes",
    ]) {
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
      ["26643006", "PO/NG"],
      ["26643006", "PO or NG tube"],
      ["26643006", "by mouth or G-tube"],
      ["26643006", "PO/PEG"],
      ["26643006", "PO/SL"],
      ["26643006", "PO?"],
      ["26643006", "Nothing by mouth"],
      ["26643006", "Oral inhalation"],
      ["26643006", "On the tongue"],
      ["47625008", "IV push"],
      ["34206005", "Subcutaneous injections"],
      ["47625008", "IV/IO"],
      ["47625008", "IV or intraosseous"],
      ["47625008", "IV or intrathecal"],
      ["78421000", "IM, intra-articular"],
      ["54485002", "intravitreal, eye"],
      ["6064005", "Into the skin"],
      ["6064005", "Under the skin"],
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
      ["26643006", "PO - Per os"],
      ["26643006", "Oral use"],
      ["26643006", "Via the oral route"],
      ["37839007", "SL"],
      ["37839007", "Under the tongue"],
      ["47625008", "Injection, intravenous"],
      ["54485002", "Into the eye"],
      ["447694001", "Respiratory tract route (qualifier value)"],
    ] as const) {
      expect(review(coded(code, text)), `${code} ${text}`).toEqual([]);
    }
    // Words that name two routes, beside a code we do not know.
    expect(review({ coding: [{ ...other, display: "By mouth or rectally" }] })).toHaveLength(1);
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
    ["0,500 mg", 500, "mg"],
    ["1 g", 100, "mg"],
    ["II tablets", 1, "tablet"],
    // A number of tablets says nothing about milligrams that we can check.
    ["half a tablet", 2.5, "mg"],
    ["2 tablets", 10, "mg"],
    ["1 tablet (10 mg)", 1, "tablet"],
    ["one 10mg tablet twice a day for 5 days", 10, "mg"],
    ["10 mg", 10, ""],
    // Words that nobody put on a list of forbidden ones.
    ["a fourth of a tablet", 1, "tablet"],
    ["an eighth of a tablet", 1, "tablet"],
    ["part of a tablet", 1, "tablet"],
    ["1 tablet, doubled at night", 1, "tablet"],
    ["a fourth of a 10 mg tablet", 10, "mg"],
    ["10 mg doubled", 10, "mg"],
    ["10 mg halved", 10, "mg"],
    ["10 mg tripled", 10, "mg"],
    ["10 mg and 10 mg", 10, "mg"],
    ["10 mg, 10 mg", 10, "mg"],
    ["do not exceed 10 mg daily", 10, "mg"],
    ["not to exceed 10 mg daily", 10, "mg"],
    ["under 10 mg", 10, "mg"],
    ["over 10 mg", 10, "mg"],
    ["10 mg or higher", 10, "mg"],
    ["10 mg tapering", 10, "mg"],
    ["10 mg increased weekly", 10, "mg"],
    ["10 mg in divided doses", 10, "mg"],
    ["not 10 mg", 10, "mg"],
    ["stop 10 mg", 10, "mg"],
    ["10 units and sliding scale", 10, "unit"],
    ["10 units per hour", 10, "unit"],
    ["2 puffs in each nostril", 2, "puff"],
    ["5.000 mg", 5, "mg"],
    ["5.000 mg", 5000, "mg"],
    // Our own: rates, numbers that can be read in two ways, and two of anything.
    ["10 units every hour", 10, "unit"],
    ["10 units an hour", 10, "unit"],
    ["10 units once per hour", 10, "unit"],
    ["10 mg per day", 10, "mg"],
    [".5 mg", 5, "mg"],
    ["daily.5 mg", 0.5, "mg"],
    ["05 mg", 5, "mg"],
    ["-10 mg", 10, "mg"],
    ["１０ mg", 10, "mg"],
    ["10\u200b0 mg", 10, "mg"],
    ["10 mg at 8 am and 8 pm", 10, "mg"],
    ["10 mg in the morning and at bedtime", 10, "mg"],
    ["10 mg every 8 hours, twice daily", 10, "mg"],
    ["10 mg as directed", 10, "mg"],
    ["10 mg?", 10, "mg"],
    // Letter case can change a unit by a factor of 10^9.
    ["30 MU", 30, "mU"],
    ["30 mU", 30, "MU"],
    ["30 MIU", 30, "mIU"],
    ["30 miu", 30, "mIU"],
    ["TAKE 30 MIU DAILY", 30, "mIU"],
    ["30 M.U.", 30, "mU"],
    ["30 MU", 30, "unit"],
    ["10 Mg", 10, "mg"],
    ["10 Ml", 10, "mL"],
    ["1 G", 1, "g"],
    ["5 Mmol", 5, "mmol"],
    ["5 Meq", 5, "mEq"],
    ["2 Scoops", 2, "scoop"],
    // Digits that are not grouped as in a number.
    ["10,0000 units", 10, "unit"],
    ["5,0000 mg", 5, "mg"],
    ["5.0000 mg", 5, "mg"],
    ["1,0000,000 mg", 1000000, "mg"],
    ["10 mg in the morning, nightly", 10, "mg"],
    ["10 mg every morning, nightly", 10, "mg"],
    // A time beside a frequency other than once a day, and "nightly" beside any.
    ["10 mg nightly every 6 hours", 10, "mg"],
    ["10 mg twice daily, nightly", 10, "mg"],
    ["10 mg weekly, nightly", 10, "mg"],
    ["10 mg daily, nightly", 10, "mg"],
    ["10 mg twice daily at bedtime", 10, "mg"],
    ["10 mg every 6 hours at bedtime", 10, "mg"],
    ["10 mg at 8 am BID", 10, "mg"],
    ["10 mg 3 times a day with breakfast", 10, "mg"],
    ["10 mg once a week at noon", 10, "mg"],
    ["10 mg daily, every night", 10, "mg"],
    ["10 mg daily, once at bedtime", 10, "mg"],
    // Just outside what a count, an hour and a clock time can be.
    ["10 mg for 0 days", 10, "mg"],
    ["10 mg for 100 days", 10, "mg"],
    ["10 mg for 07 days", 10, "mg"],
    ["10 mg for 1.5 days", 10, "mg"],
    ["10 mg at 0 am", 10, "mg"],
    ["10 mg at 13 pm", 10, "mg"],
    ["10 mg at 24:00", 10, "mg"],
    ["10 mg at 12:60", 10, "mg"],
    ["10 mg at 8:5", 10, "mg"],
    ["10 mg at 008:00", 10, "mg"],
    ["1,00,000 mg", 100000, "mg"],
    ["0,000,010 mg", 10, "mg"],
    // A comma or a second point after the decimal point.
    ["1,000.000,000 mg", 1000, "mg"],
    ["1,000.0,0 mg", 1000, "mg"],
    ["1,000.5,000 mg", 1000.5, "mg"],
    ["1,000.5,3 mg", 1000.53, "mg"],
    ["1,000.5.0 mg", 1000.5, "mg"],
    ["1.5.0 mg", 1.5, "mg"],
    ["1 錠.剤", 1, "錠.剤"],
    ["10 mg tablets", 10, "mg"],
    ["10 000 mg", 10, "mg"],
    ["10 mg/m2", 10, "mg"],
    ["10mg/5mL", 10, "mg"],
    ["10 mg down from 20", 10, "mg"],
    ["10 mg hs", 10, "mg"],
    ["10 mg total daily in 2 doses", 10, "mg"],
    ["tablet and a half", 1, "tablet"],
    ["1 tablet alternating with 2 tablets", 1, "tablet"],
    ["1 tablet every other day", 1, "tablet"],
    ["1 double-strength tablet", 1, "tablet"],
    ["10 mg rectally", 10, "mg"],
    ["2 drops by mouth into the eye", 2, "drop"],
  ])("asks for a review of the text %j beside %d %s", (text, value, unit) => {
    const dosage = [{ ...quantity(value, unit), text }];
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage }))).toContain(
      "MedicationStatement.dosage[0].text",
    );
    // The same in a prescription, with a coded dose of its own and with words only.
    for (const instruction of [dosage, [{ text }]]) {
      const reviews = importWith([quantity(value, unit)], instruction).filter(
        (l) => l.kind === "needs_review",
      );
      expect(reviews.map((l) => l.path).join()).toContain(PRESCRIPTION);
    }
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
    ["10 MG", 10, "mg"],
    ["5 ML", 5, "mL"],
    ["5 ml", 5, "ML"],
    ["50 MCG", 50, "ug"],
    ["30 mIU", 30, "mIU"],
    ["30 MU daily", 30, "MU"],
    ["10 u", 10, "U"],
    ["1000 IU", 1000, "iu"],
    ["20 mEq", 20, "MEQ"],
    ["5 MMOL", 5, "mmol"],
    ["TAKE 1 TABLET(S) BY MOUTH DAILY", 1, "Tablet"],
    ["2 PUFFS", 2, "puff"],
    ["1 Patch", 1, "patch"],
    ["0.0625 mg", 0.0625, "mg"],
    ["10 mg nightly", 10, "mg"],
    ["10 mg once daily at bedtime", 10, "mg"],
    ["10 mg daily in the morning", 10, "mg"],
    ["10 mg every day at 8 am", 10, "mg"],
    ["10 mg for 1 day", 10, "mg"],
    ["10 mg for 99 days", 10, "mg"],
    ["10 mg at 1 am", 10, "mg"],
    ["10 mg at 12 pm", 10, "mg"],
    ["10 mg at 0:00", 10, "mg"],
    ["10 mg at 8:00", 10, "mg"],
    ["10 mg at 08:00", 10, "mg"],
    ["10 mg at 23:59", 10, "mg"],
    ["1,000.5 mg", 1000.5, "mg"],
    ["1,000,000 units", 1000000, "unit"],
    ["1 tablet every 4-6 hours", 1, "tablet"],
    ["1 tablet every 4 to 6 hours as needed", 1, "tablet"],
    ["10 mg at bedtime", 10, "mg"],
    ["10 mg once at bedtime", 10, "mg"],
    ["Give 10 mg PO BID PRN.", 10, "mg"],
    ["Take one capsule by mouth daily in the morning with food", 1, "capsule"],
    ["Inject 10 units once daily", 10, "unit"],
    ["10-mg tablet q8h", 10, "mg"],
    ["0.125 mg p.o. every day", 0.125, "mg"],
    ["1 tablet at 20:00 with water", 1, "tablet"],
  ])("does not for the text %j beside %d %s", (text, value, unit) => {
    const dosage = [{ ...quantity(value, unit), text }];
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage }))).toEqual([]);
    expect(importWith([quantity(value, unit)], dosage)).toEqual([
      { path: PRESCRIPTION, kind: "dropped" },
    ]);
  });

  it("reads the letter case of a unit that has only a code, or only words", () => {
    const coded = (code: string): Dosage => ({
      doseAndRate: [{ doseQuantity: { value: 30, code } }],
    });
    const asks = (ours: Dosage, theirs: Dosage) =>
      importWith([ours], [theirs]).some((l) => l.kind === "needs_review");
    const daily = { ...coded("mIU"), text: "30 MIU daily" };
    expect(reviewsOf(fromFhirMedication({ ...statement, dosage: [daily] }))).toEqual([
      "MedicationStatement.dosage[0].text",
    ]);
    expect(asks(coded("mIU"), daily)).toBe(true);
    expect(asks(coded("mIU"), { text: "30 MIU daily" })).toBe(true);
    expect(asks(coded("mIU"), coded("MIU"))).toBe(true);
    // Two texts, with and without a coded dose.
    expect(asks({ text: "30 mU daily" }, { text: "30 MU daily" })).toBe(true);
    expect(asks({ ...coded("mU"), text: "30 mU daily" }, { text: "30 MU daily" })).toBe(true);
    expect(asks({ text: "30 MU daily" }, { text: "30 MU  Daily" })).toBe(false);
    expect(asks({ text: "Take one tab PO" }, { text: "TAKE ONE TAB po" })).toBe(false);
  });

  it("asks about very long texts without reading them", () => {
    const route = (text: string) => ({
      coding: [{ system: "http://snomed.info/sct", code: "26643006" }],
      text,
    });
    // The processor's time, so that other tests on the same machine change nothing.
    const start = process.cpuUsage();
    for (const part of ["10 mg ", "1", "1,", "a.", "daily ", "by ", "(", " ", "½"]) {
      const text = `${part.repeat(100_000)} mouth`;
      const dosage = [{ ...quantity(10), text, route: route(text) }];
      const paths = reviewsOf(fromFhirMedication({ ...statement, dosage })).join();
      expect(paths, part).toContain("dosage[0].text");
      expect(paths, part).toContain("dosage[0].route");
      expect(importWith([quantity(10)], dosage).map((l) => l.kind)).toContain("needs_review");
    }
    expect(process.cpuUsage(start).user / 1_000).toBeLessThan(3000);
  });

  it("asks when the dose text names another route than the coded one", () => {
    const route = (code: string, display: string): CodeableConcept => ({
      coding: [{ system: "http://snomed.info/sct", code, display }],
    });
    const oral = route("26643006", "Oral route");
    const under = route("34206005", "Subcutaneous route");
    const eye = route("54485002", "Ophthalmic route");
    const asks = (value: number, unit: string, text: string, coded: CodeableConcept) => {
      const plain = { ...quantity(value, unit), route: coded };
      const own = reviewsOf(fromFhirMedication({ ...statement, dosage: [{ ...plain, text }] }));
      const inside = importWith([plain], [{ ...plain, text }]);
      const isAsked = inside.some((l) => l.kind === "needs_review");
      expect(own.length > 0, text).toBe(isAsked);
      return isAsked;
    };
    expect(asks(10, "mg", "10 mg by mouth daily", oral)).toBe(false);
    expect(asks(10, "mg", "10 mg rectally daily", oral)).toBe(true);
    expect(asks(10, "mg", "10 mg PO/NG", oral)).toBe(true);
    expect(asks(10, "mg", "Inject 10 mg", oral)).toBe(true);
    expect(asks(10, "unit", "Inject 10 units subcutaneously at bedtime", under)).toBe(false);
    expect(asks(10, "unit", "Inject 10 units under the skin once daily", under)).toBe(false);
    expect(asks(10, "unit", "10 units by mouth", under)).toBe(true);
    expect(asks(1, "drop", "1 drop into the eye twice daily", eye)).toBe(false);
    // One drop in each eye is two.
    expect(asks(1, "drop", "1 drop into the eyes twice daily", eye)).toBe(true);
    expect(asks(1, "mg", "1 mg by mouth", { text: "Intrathecal" })).toBe(true);
  });

  it.each([
    ["mg", "ug"],
    ["mg", "mL"],
    ["g", "mg"],
    ["tablet", "{capsule}"],
    // A digit, a power or a multiplier must be the same on both sides.
    ["IU", "10*6.[iU]"],
    ["units", "10*3.[U]"],
    ["10*3 IU", "[iU]"],
    ["5 mg", "mg"],
    ["mg", "mg/mL"],
    ["mg.mL", "mg/mL"],
    ["m²", "m"],
    ["MU", "mU"],
    ["MIU", "mIU"],
    ["mIU", "miu"],
    ["Mg", "mg"],
    ["G", "g"],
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
    ["tablet(s)", "{tablet}"],
    ["MG", "mg"],
    ["mIU", "mIU"],
    ["iu", "[IU]"],
    ["10*6.[iU]", "10*6.[iU]"],
    ["mg/mL", "mg/mL"],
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
