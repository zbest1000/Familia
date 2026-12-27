import { createHash } from "node:crypto";

import { AnswerKey, FamilyCondition, NoValue, Relative } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirFamilyHistory,
  fromFhirHealthAnswer,
  isNoKnownAllergy,
  toBundle,
  toFhirFamilyHistory,
  toFhirHealthAnswers,
} from "../src/index.js";

import * as fx from "./fixtures.js";
import { expectValidR4 } from "./schema.js";

import type { FamilyHistoryEntry, HealthAnswers } from "@familia/domain";
import type {
  AllergyIntolerance,
  FamilyMemberHistory,
  Observation,
  QuestionnaireResponse,
} from "fhir/r4";

const at = fx.ANSWERED_AT;
const exported = (answers: HealthAnswers, region: "us" | "international" = "us") => {
  const resources = toFhirHealthAnswers(answers, { patientId: fx.PATIENT_ID, region });
  expect(resources).toHaveLength(1);
  const [resource] = resources;
  if (!resource) throw new Error("no resource");
  return resource;
};
/** What an answer is without the date and what follows from the rest. */
const asInput = (answers: object) =>
  Object.fromEntries(
    Object.entries(answers).map(([key, { at: _at, ...answer }]) => {
      if (answer.typed) delete answer.value;
      return [key, answer];
    }),
  );
const KEYS = AnswerKey.exclude(["sexAtBirth"]).options;

describe.each(["us", "international"] as const)("every answer, %s", (region) => {
  it.each(fx.EVERY_ANSWER)("%j comes back as it was", (answers) => {
    const resource = exported(answers, region);
    expectValidR4(resource);
    const back = fromFhirHealthAnswer(JSON.parse(JSON.stringify(resource)));
    expect(back).toEqual({
      answers: asInput(answers),
      at: Object.values(answers).flatMap((answer) => ("at" in answer ? [answer.at] : []))[0],
      subjectReference: `Patient/${fx.PATIENT_ID}`,
      losses: [],
    });
  });

  it.each(KEYS)("%s: unknown, declined and not answered stay apart", (key) => {
    const texts = NoValue.options.map((state) => {
      const resource = exported({ [key]: { state, at } }, region);
      expect(resource.resourceType).toBe("QuestionnaireResponse");
      return JSON.stringify(resource);
    });
    expect(texts[0]).toContain('"valueCode":"asked-unknown"');
    expect(texts[1]).toContain('"valueCode":"asked-declined"');
    expect(toFhirHealthAnswers({}, { patientId: fx.PATIENT_ID, region })).toEqual([]);
  });
});

describe("the resources", () => {
  it("has the US Core codes and units, with what was typed", () => {
    const height = exported({
      heightCm: { state: "answered", value: 177.8, typed: { value: 70, unit: "in" }, at },
    });
    expect(height).toMatchObject({
      meta: { profile: ["http://hl7.org/fhir/us/core/StructureDefinition/us-core-body-height"] },
      code: { coding: [{ system: "http://loinc.org", code: "8302-2" }] },
      valueQuantity: { value: 70, system: "http://unitsofmeasure.org", code: "[in_i]" },
      effectiveDateTime: at,
    });
    const weight = exported({
      weightKg: { state: "answered", value: 70.31, typed: { value: 155, unit: "lb" }, at },
    });
    expect(weight).toMatchObject({
      code: { coding: [{ code: "29463-7" }] },
      valueQuantity: { value: 155, code: "[lb_av]" },
    });
  });

  it.each([
    ["never", "266919005"],
    ["former", "8517006"],
    ["current", "77176002"],
  ] as const)("says %s with the SNOMED CT code", (status, code) => {
    expect(exported({ smoking: { state: "answered", value: { status }, at } })).toMatchObject({
      code: { coding: [{ code: "72166-2" }] },
      valueCodeableConcept: { coding: [{ system: "http://snomed.info/sct", code }] },
    });
  });

  it("says that there is no known allergy, and when the patient said it", () => {
    const resource = exported({ noAllergies: { state: "answered", value: true, at } });
    expect(resource).toMatchObject({
      resourceType: "AllergyIntolerance",
      clinicalStatus: { coding: [{ code: "active" }] },
      verificationStatus: { coding: [{ code: "confirmed" }] },
      code: { coding: [{ system: "http://snomed.info/sct", code: "716186003" }] },
      recordedDate: at,
      asserter: { reference: `Patient/${fx.PATIENT_ID}` },
    });
  });

  it("labels cancer, gene and family history as sensitive, whatever the answer", () => {
    for (const answers of fx.EVERY_ANSWER) {
      const [key = ""] = Object.keys(answers);
      const isSensitive = ["hadCancer", "riskGene", "familyHistoryNone"].includes(key);
      const security = exported(answers).meta?.security?.map((c) => c.code);
      expect(security, key).toEqual(isSensitive ? ["R"] : undefined);
    }
    expect(toFhirFamilyHistory(fx.relativeIllness, fx.abroad).meta?.security).toMatchObject([
      { code: "R" },
    ]);
  });

  it("is worded so that nobody reads more in it than the person said", () => {
    const textOf = (answers: HealthAnswers) =>
      (exported(answers) as QuestionnaireResponse).item?.[0]?.text;
    const yes = { state: "answered", value: true, at } as const;
    for (const key of ["noConditions", "noMedications", "familyHistoryNone"] as const) {
      expect(textOf({ [key]: yes }), key).toMatch(/ that the person knows of$/);
    }
    // "No" is that a test found none, and not that nobody has looked.
    const found = "Has a test found a gene change that raises the risk of cancer";
    const gene = textOf({ riskGene: { state: "answered", value: { has: false }, at } });
    expect(gene).toContain(found);
    expect(gene).toContain('"False" means that a test found none.');
    expect(textOf({ riskGene: { state: "unknown", at } })).toMatch(/^Has a test found .*\?$/);
  });

  it("says that several cancers can be of one relative", () => {
    const [note] = toFhirFamilyHistory(fx.relativeIllness, fx.abroad).note ?? [];
    expect(note?.text).toContain("Several entries can be about the same relative.");
  });

  it("gives an answer the same ID in every export, and each its own", () => {
    const ids = (patientId: string) =>
      KEYS.map(
        (key) =>
          toFhirHealthAnswers({ [key]: { state: "unknown", at } }, { patientId, region: "us" })[0]
            ?.id,
      );
    expect(ids(fx.PATIENT_ID)).toEqual(ids(fx.PATIENT_ID.toUpperCase()));
    const other = "0b8f4c1e-5a53-4a53-9d3c-000000000000";
    expect(new Set([...ids(fx.PATIENT_ID), ...ids(other)]).size).toBe(2 * KEYS.length);
    expect(exported({ smoking: { state: "answered", value: { status: "never" }, at } }).id).toBe(
      exported({ smoking: { state: "declined", at } }).id,
    );
  });

  it("makes the ID from SHA-256, and says so: a UUID of version 8", () => {
    // Worked out here once more, so that a change of the rule can't pass unseen. It would
    // give every answer that a receiver already has a new ID.
    const hash = createHash("sha256")
      .update(Buffer.from("7c1f0b0e4d0a4b6e9d3b5a2f8e6c1d47", "hex"))
      .update(`${fx.PATIENT_ID.toLowerCase()}/smoking`)
      .digest("hex");
    const { id = "" } = exported({ smoking: { state: "unknown", at } });
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const plain = id.replaceAll("-", "");
    // All but the version and the variant.
    const kept = (hex: string) => hex.slice(0, 12) + hex.slice(13, 16) + hex.slice(17, 32);
    expect(kept(plain)).toBe(kept(hash));
  });
});

it("asks a question where there is no answer, so that nobody reads a denial", () => {
  for (const key of KEYS) {
    for (const state of NoValue.options) {
      const { item } = exported({ [key]: { state, at } }) as QuestionnaireResponse;
      expect(item?.[0]?.text).toMatch(/\?$/);
      expect(item?.[0]?.text).not.toMatch(/\b(no|none)\b/i);
    }
  }
});

describe("reading what others wrote", () => {
  const height = exported({
    heightCm: { state: "answered", value: 180, typed: { value: 180, unit: "cm" }, at },
  }) as Observation;
  const smoking = exported({
    smoking: { state: "answered", value: { status: "never" }, at },
  }) as Observation;
  const none = exported({
    noAllergies: { state: "answered", value: true, at },
  }) as AllergyIntolerance;
  const cancer = exported({
    hadCancer: { state: "answered", value: { had: true }, at },
  }) as QuestionnaireResponse;
  const kinds = (resource: Parameters<typeof fromFhirHealthAnswer>[0]) =>
    fromFhirHealthAnswer(resource).losses.map((l) => l.kind);

  it("takes no value that we could not have", () => {
    for (const valueQuantity of [
      { ...height.valueQuantity, value: 900 },
      { ...height.valueQuantity, code: "m" },
      { ...height.valueQuantity, comparator: "<" as const },
      { value: 180 },
    ]) {
      const { answers, losses } = fromFhirHealthAnswer({ ...height, valueQuantity });
      expect(answers).toEqual({});
      expect(losses.length).toBeGreaterThan(0);
    }
  });

  it("asks for a review when the status is not final, or takes it back", () => {
    expect(kinds({ ...height, status: "preliminary" })).toContain("needs_review");
    expect(kinds({ ...height, status: "entered-in-error" })).toContain("entered_in_error");
    expect(kinds({ ...cancer, status: "entered-in-error" })).toContain("entered_in_error");
    const status = (code: string) => ({
      coding: [
        { system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification", code },
      ],
    });
    expect(kinds({ ...none, verificationStatus: status("refuted") })).toContain("needs_review");
    expect(kinds({ ...none, verificationStatus: status("entered-in-error") })).toContain(
      "entered_in_error",
    );
  });

  it("reads a smoking status that says more, and one that is unknown", () => {
    const withCode = (code: string) => ({
      ...smoking,
      valueCodeableConcept: { coding: [{ system: "http://snomed.info/sct", code }] },
    });
    const daily = fromFhirHealthAnswer(withCode("449868002"));
    expect(daily.answers).toEqual({ smoking: { state: "answered", value: { status: "current" } } });
    expect(daily.losses).toContainEqual({
      path: "Observation.valueCodeableConcept.coding[0].code",
      kind: "changed",
    });
    expect(fromFhirHealthAnswer(withCode("266927001")).answers).toEqual({});
  });

  it("does not know another form, another question or another reason", () => {
    expect(fromFhirHealthAnswer({ ...cancer, questionnaire: "urn:uuid:another" }).answers).toEqual(
      {},
    );
    const item = [{ linkId: "zebra", answer: [{ valueBoolean: true }] }];
    expect(fromFhirHealthAnswer({ ...cancer, item }).answers).toEqual({});
    const url = "http://hl7.org/fhir/StructureDefinition/data-absent-reason";
    const answer = [{ extension: [{ url, valueCode: "not-asked" }] }];
    const unasked = { ...cancer, item: [{ linkId: "hadCancer", answer }] };
    expect(fromFhirHealthAnswer(unasked).answers).toEqual({});
    expect(fromFhirHealthAnswer({ ...height, code: { text: "Body height" } }).answers).toEqual({});
  });

  it("says when there is no date that has at least a day", () => {
    const { effectiveDateTime: _date, ...undated } = height;
    for (const resource of [undated, { ...height, effectiveDateTime: "2024-05" }]) {
      const back = fromFhirHealthAnswer(resource);
      expect(back.at).toBeNull();
      expect(back.losses).toContainEqual({
        path: "Observation.effectiveDateTime",
        kind: "missing",
      });
    }
  });

  it("never takes 'no known allergy' for an allergy", () => {
    expect(isNoKnownAllergy(none)).toBe(true);
    expect(isNoKnownAllergy({ ...none, code: { text: "Peanuts" } })).toBe(false);
    for (const code of ["716186003", "160244002", "409137002", "429625007", "428607008"]) {
      const coding = [{ system: "http://snomed.info/sct", code }];
      const { losses } = fromFhirAllergy({ ...none, code: { coding, text: "NKA" } });
      expect(losses).toContainEqual({
        path: expect.stringMatching(/^AllergyIntolerance\.code/),
        kind: "needs_review",
      });
    }
  });
});

describe("a relative's cancer", () => {
  const every: FamilyHistoryEntry[] = [
    ...Relative.options.map((relative) => ({ ...fx.relativeIllness, relative })),
    ...FamilyCondition.options.map((condition) => ({ ...fx.relativeIllness, condition })),
    ...([52, "unknown", "declined", null] as const).map((ageAtDiagnosis) => ({
      ...fx.relativeIllness,
      ageAtDiagnosis,
    })),
  ];

  it.each(every)("$relative, $condition, $ageAtDiagnosis comes back as it was", (entry) => {
    for (const ref of [fx.ref, fx.abroad]) {
      const resource = toFhirFamilyHistory(entry, ref);
      expectValidR4(resource);
      const { relative, condition, ageAtDiagnosis } = entry;
      expect(fromFhirFamilyHistory(JSON.parse(JSON.stringify(resource)))).toEqual({
        entries: [{ relative, condition, ageAtDiagnosis }],
        at: entry.updatedAt,
        subjectReference: `Patient/${fx.PATIENT_ID}`,
        losses: [],
      });
    }
  });

  it("has the codes for the relative and the cancer, and a whole age in years", () => {
    expect(toFhirFamilyHistory(fx.relativeIllness, fx.ref)).toMatchObject({
      status: "partial",
      relationship: { coding: [{ code: "MTH" }] },
      condition: [
        {
          code: { coding: [{ system: "http://snomed.info/sct", code: "254837009" }] },
          onsetAge: { value: 48, system: "http://unitsofmeasure.org", code: "a" },
        },
      ],
    });
  });

  it("reads two of them at once, and keeps nothing about who the relative is", () => {
    const [cancer] = toFhirFamilyHistory(fx.relativeIllness, fx.ref).condition ?? [];
    if (!cancer) throw new Error("no condition");
    const resource: FamilyMemberHistory = {
      ...toFhirFamilyHistory(fx.relativeIllness, fx.ref),
      status: "completed",
      name: "Zebra Example",
      condition: [
        cancer,
        { code: { coding: [{ system: "http://snomed.info/sct", code: "363443007" }] } },
        { code: { text: "Zebra fever" } },
      ],
    };
    const { entries, losses } = fromFhirFamilyHistory(resource);
    expect(entries.map((e) => [e.condition, e.ageAtDiagnosis])).toEqual([
      ["breast", 48],
      ["ovarian", null],
    ]);
    expect(losses).toEqual([
      { path: "FamilyMemberHistory.condition[2]", kind: "needs_review" },
      { path: "FamilyMemberHistory.name", kind: "dropped" },
    ]);
  });

  it("asks for a review of what is taken back, or was never known", () => {
    const resource = toFhirFamilyHistory(fx.relativeIllness, fx.ref);
    const kinds = (status: FamilyMemberHistory["status"]) =>
      fromFhirFamilyHistory({ ...resource, status }).losses.map((l) => l.kind);
    expect(kinds("health-unknown")).toEqual(["needs_review"]);
    expect(kinds("entered-in-error")).toContain("entered_in_error");
    const cousin = { coding: [{ ...resource.relationship.coding?.[0], code: "COUSN" }] };
    const { entries, losses } = fromFhirFamilyHistory({ ...resource, relationship: cousin });
    expect(entries).toEqual([]);
    expect(losses).toContainEqual({
      path: "FamilyMemberHistory.relationship",
      kind: "missing",
    });
  });
});

describe("an export", () => {
  const none = { state: "answered", value: true, at } as const;
  const answers: HealthAnswers = {
    noAllergies: none,
    noMedications: none,
    noConditions: none,
    familyHistoryNone: none,
  };
  const input = {
    patientId: fx.PATIENT_ID,
    region: "us",
    patient: fx.patient,
    healthProfile: {
      profileId: fx.PATIENT_ID,
      answers,
      familyHistory: [] as FamilyHistoryEntry[],
    },
  } as const;
  const idsOf = (bundle: ReturnType<typeof toBundle>) =>
    bundle.entry?.map((e) => e.resource?.id) ?? [];
  const idOf = (key: string) => exported({ [key]: none }).id;

  it("has every statement when there is no record", () => {
    expect(idsOf(toBundle(input))).toEqual([
      fx.PATIENT_ID,
      ...["noAllergies", "noMedications", "noConditions", "familyHistoryNone"].map(idOf),
    ]);
  });

  it("leaves out what a record contradicts, in every state", () => {
    for (const state of [none, { state: "unknown", at }, { state: "declined", at }] as const) {
      const given = { ...input.healthProfile, answers: { noAllergies: state } };
      const allergies = [fx.allergy];
      const bundle = toBundle({ ...input, healthProfile: given, allergies });
      expect(idsOf(bundle)).toEqual([fx.PATIENT_ID, fx.allergy.id]);
    }
    const all = toBundle({
      ...input,
      allergies: [fx.allergy],
      medications: [{ ...fx.medication, status: "paused" }],
      conditions: [{ ...fx.condition, status: "in_remission" }],
      healthProfile: { ...input.healthProfile, familyHistory: [fx.relativeIllness] },
    });
    expect(all.entry).toHaveLength(5);
  });

  it("keeps an unsure answer about relatives beside one that is known", () => {
    for (const state of ["unknown", "declined"] as const) {
      const bundle = toBundle({
        ...input,
        healthProfile: {
          profileId: fx.PATIENT_ID,
          answers: { familyHistoryNone: { state, at } },
          familyHistory: [fx.relativeIllness],
        },
      });
      expect(idsOf(bundle)).toEqual([
        fx.PATIENT_ID,
        idOf("familyHistoryNone"),
        fx.relativeIllness.id,
      ]);
      expect(JSON.stringify(bundle)).toContain("not already listed");
    }
  });

  it("does not say that someone who has or had cancer has no conditions", () => {
    const bundleWith = (had: boolean) => {
      const hadCancer = { state: "answered", value: { had }, at } as const;
      const answers = { noConditions: none, hadCancer };
      return idsOf(toBundle({ ...input, healthProfile: { ...input.healthProfile, answers } }));
    };
    expect(bundleWith(false)).toContain(idOf("noConditions"));
    expect(bundleWith(true)).not.toContain(idOf("noConditions"));
    expect(bundleWith(true)).toHaveLength(2);
  });

  it("keeps a statement beside what is over or was ruled out", () => {
    const bundle = toBundle({
      ...input,
      allergies: [{ ...fx.allergy, verificationStatus: "refuted" }],
      conditions: [{ ...fx.condition, status: "resolved" }],
    });
    expect(idsOf(bundle)).toEqual(
      expect.arrayContaining([idOf("noAllergies"), idOf("noConditions")]),
    );
  });

  it("has no record that nobody has checked, and no statement against one either", () => {
    const source = "ocr_extracted_pending" as const;
    const bundle = toBundle({
      ...input,
      conditions: [{ ...fx.condition, status: "active", source }],
      medications: [{ ...fx.medication, source }],
      allergies: [{ ...fx.allergy, source }],
      immunizations: [{ ...fx.immunization, source }],
      encounters: [{ ...fx.encounter, source }],
    });
    expect(idsOf(bundle)).toEqual([fx.PATIENT_ID, idOf("familyHistoryNone")]);
  });

  it("refuses the answers and the family history of someone else", () => {
    const other = "0b8f4c1e-5a53-4a53-9d3c-000000000000";
    for (const healthProfile of [
      { ...input.healthProfile, profileId: other },
      { ...input.healthProfile, familyHistory: [{ ...fx.relativeIllness, profileId: other }] },
    ]) {
      expect(() => toBundle({ ...input, healthProfile })).toThrow("another profile");
    }
  });

  it("makes no condition of an answer about cancer or a gene", () => {
    const given: HealthAnswers = {
      hadCancer: { state: "answered", value: { had: true, which: ["Skin"] }, at },
      riskGene: { state: "answered", value: { has: true, which: { name: "BRCA1" } }, at },
    };
    const bundle = toBundle({
      ...input,
      healthProfile: { ...input.healthProfile, answers: given },
    });
    expect(bundle.entry?.map((e) => e.resource?.resourceType)).toEqual([
      "Patient",
      "QuestionnaireResponse",
      "QuestionnaireResponse",
    ]);
  });
});
