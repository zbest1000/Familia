// What others can write beside a code that we know. An answer that something contradicts, or
// that says more than we keep, waits for a person: it is never a plain value.

import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirFamilyHistory,
  fromFhirHealthAnswer,
  toFhirFamilyHistory,
  toFhirHealthAnswers,
} from "../src/index.js";

import * as fx from "./fixtures.js";

import type { HealthAnswers } from "@familia/domain";
import type {
  AllergyIntolerance,
  CodeableConcept,
  FamilyMemberHistory,
  Observation,
  QuestionnaireResponse,
} from "fhir/r4";

const at = fx.ANSWERED_AT;
const SNOMED = "http://snomed.info/sct";
const LOINC = "http://loinc.org";
const said = <T>(value: T) => ({ state: "answered", value, at }) as const;
const written = <T>(answers: HealthAnswers) => toFhirHealthAnswers(answers, fx.ref)[0] as T;

const none = written<AllergyIntolerance>({ noAllergies: said(true) });
const never = written<Observation>({ smoking: said({ status: "never" }) });
const former = written<Observation>({
  smoking: said({ status: "former", perDay: 10, years: 5, stopped: "unknown" }),
});
const weight = written<Observation>({
  weightKg: { ...said(70), typed: { value: 70, unit: "kg" } },
});
const cancer = written<QuestionnaireResponse>({ hadCancer: said({ had: true, which: ["Skin"] }) });
const gene = written<QuestionnaireResponse>({
  riskGene: said({ has: true, which: { name: "BRCA1" } }),
});
const mother = toFhirFamilyHistory(fx.relativeIllness, fx.ref);

/** The concept with other words, or one more code. */
const worded = (concept: CodeableConcept | undefined, text: string) => ({ ...concept, text });
const also = (concept: CodeableConcept | undefined, system: string, code: string) => ({
  ...concept,
  coding: [...(concept?.coding ?? []), { system, code }],
});
const modifierExtension = [{ url: "http://example.org/not", valueBoolean: true }];
const note = [{ text: "Not sure about this" }];
const focus = [{ reference: "Patient/other" }];

type Answer = Parameters<typeof fromFhirHealthAnswer>[0];
const reviewsOf = (losses: { path: string; kind: string }[]) =>
  losses.filter((l) => l.kind === "needs_review").map((l) => l.path);

describe("an answer waits for a person", () => {
  const firstItem = (r: QuestionnaireResponse) => {
    const [item] = r.item ?? [];
    if (!item) throw new Error("no item");
    return item;
  };
  const answering = (r: QuestionnaireResponse, answer: object[]) =>
    ({ ...r, item: [{ ...firstItem(r), answer }] }) as QuestionnaireResponse;
  const reason = {
    url: "http://hl7.org/fhir/StructureDefinition/data-absent-reason",
    valueCode: "asked-declined",
  };
  const quantity = (change: object) => ({
    ...weight,
    valueQuantity: { ...weight.valueQuantity, ...change },
  });
  const component = (i: number, change: object) => ({
    ...former,
    component: former.component?.map((c, j) => (i === j ? { ...c, ...change } : c)) ?? [],
  });

  it.each<[string, Answer]>([
    [
      "no known allergy: another text",
      { ...none, code: worded(none.code, "Allergic to penicillin") },
    ],
    [
      "no known allergy: only drugs",
      { ...none, code: worded(none.code, "No known drug allergies") },
    ],
    [
      "no known allergy: with a question",
      { ...none, code: worded(none.code, "No known allergies?") },
    ],
    ["no known allergy: a second code", { ...none, code: also(none.code, SNOMED, "91936005") }],
    [
      "no known allergy: a reaction",
      { ...none, reaction: [{ manifestation: [{ text: "Hives" }] }] },
    ],
    ["no known allergy: a note", { ...none, note }],
    ["no known allergy: only food", { ...none, category: ["food"] }],
    ["no known allergy: how bad it is", { ...none, criticality: "high" }],
    ["no known allergy: modified", { ...none, modifierExtension }],
    [
      "never smoked: also a current smoker",
      { ...never, valueCodeableConcept: also(never.valueCodeableConcept, SNOMED, "77176002") },
    ],
    [
      "never smoked: another text",
      { ...never, valueCodeableConcept: worded(never.valueCodeableConcept, "Smokes 20 a day") },
    ],
    ["never smoked: a note", { ...never, note }],
    ["never smoked: a reason for no answer", { ...never, dataAbsentReason: { text: "Refused" } }],
    ["never smoked: about someone else", { ...never, focus }],
    ["never smoked: modified", { ...never, modifierExtension }],
    [
      "smoking: a detail twice",
      {
        ...former,
        component: [...(former.component ?? []), ...(former.component?.slice(0, 1) ?? [])],
      },
    ],
    [
      "smoking: a detail with the words of another",
      component(0, { code: worded(former.component?.[0]?.code, "Cigarettes a week") }),
    ],
    [
      "smoking: years in months",
      component(1, {
        valueQuantity: {
          value: 5,
          unit: "months",
          system: "http://unitsofmeasure.org",
          code: "mo",
        },
      }),
    ],
    [
      "smoking: years with the word for months",
      component(1, {
        valueQuantity: { value: 5, unit: "months", system: "http://unitsofmeasure.org", code: "a" },
      }),
    ],
    ["weight: a unit that is not the code", quantity({ value: 150, unit: "lb" })],
    ["weight: less than", quantity({ comparator: "<" })],
    ["weight: modified", { ...weight, modifierExtension }],
    ["weight: of someone else", { ...weight, focus }],
    ["weight: at birth", { ...weight, code: worded(weight.code, "Birth weight") }],
    ["weight: also a birth weight", { ...weight, code: also(weight.code, LOINC, "8339-4") }],
    ["weight: a note", { ...weight, note }],
    ["cancer: yes and no", answering(cancer, [{ valueBoolean: true }, { valueBoolean: false }])],
    ["cancer: yes and declined", answering(cancer, [{ extension: [reason], valueBoolean: true }])],
    ["cancer: then declined", answering(cancer, [{ valueBoolean: true }, { extension: [reason] }])],
    [
      "cancer: another question",
      { ...cancer, item: [{ ...firstItem(cancer), text: "Has a dog" }] },
    ],
    ["cancer: two questions", { ...cancer, item: [firstItem(cancer), firstItem(gene)] }],
    ["cancer: modified", { ...cancer, modifierExtension }],
    ["cancer: modified inside", { ...cancer, item: [{ ...firstItem(cancer), modifierExtension }] }],
    [
      "gene: two names",
      answering(gene, [
        {
          valueBoolean: true,
          item: [
            {
              linkId: "riskGene.which",
              answer: [{ valueString: "BRCA1" }, { valueString: "BRCA2" }],
            },
          ],
        },
      ]),
    ],
    [
      "gene: a name without the gene",
      answering(gene, [{ ...firstItem(gene).answer?.[0], valueBoolean: false }]),
    ],
  ])("%s", (_name, resource) => {
    expect(reviewsOf(fromFhirHealthAnswer(resource).losses)).not.toEqual([]);
  });

  it("not when the other words say the same, or say nothing about the answer", () => {
    const smoker = {
      ...never,
      identifier: [{ value: "1" }],
      issued: at,
      encounter: { reference: "Encounter/1" },
      performer: [{ reference: "Practitioner/1" }],
      code: {
        coding: [
          { system: LOINC, code: "72166-2", display: "Tobacco smoking status", version: "2" },
        ],
      },
      valueCodeableConcept: {
        coding: [{ system: SNOMED, code: "266919005", display: "Never smoked tobacco (finding)" }],
        text: "Never smoker",
      },
    };
    const allergy = {
      ...none,
      clinicalStatus: {
        coding: [{ ...none.clinicalStatus?.coding?.[0], display: "Active" }],
      },
      code: {
        coding: [{ system: SNOMED, code: "716186003", display: "No known allergy (situation)" }],
        text: "NKA",
      },
    };
    for (const resource of [smoker, allergy, quantity({ unit: "kilograms" })] as Answer[]) {
      const back = fromFhirHealthAnswer(resource);
      expect(reviewsOf(back.losses)).toEqual([]);
      expect(Object.keys(back.answers)).toHaveLength(1);
    }
  });
});

describe("another code beside one that we know", () => {
  const local = (display?: string) => ({ system: "urn:oid:1.2.3.4", code: "77", display });
  const beside = (o: Observation, key: "code" | "valueCodeableConcept", other: object) =>
    [0, 1].map((i) => {
      const coding = [...(o[key]?.coding ?? [])];
      coding.splice(i, 0, other);
      return { ...o, [key]: { ...o[key], coding } } as Observation;
    });
  const current = written<Observation>({ smoking: said({ status: "current" }) });
  const VALUE = "valueCodeableConcept";

  it.each([
    [never, ["never", "Never.", "NEVER SMOKED", "Never-smoker", "Never smoked (finding)"]],
    [former, ["Former", "former smoker", "Ex-smoker", "EX SMOKER", "Ex smoker (finding)"]],
    [current, ["Current", "current smoker", "Smoker", "Smokes", "Smoker, current"]],
  ])("passes with words that are on the list for its status", (answer, list) => {
    for (const words of list) {
      const text = { ...answer, [VALUE]: worded(answer[VALUE], words) } as Observation;
      for (const resource of [...beside(answer, VALUE, local(words)), text]) {
        expect(reviewsOf(fromFhirHealthAnswer(resource).losses), words).toEqual([]);
      }
    }
  });

  it.each<[string, Observation[]]>([
    ["a local one without words", beside(never, VALUE, local())],
    ["a local one that agrees", beside(never, VALUE, local("Never Smoker"))],
    ["a narrower one", beside(current, VALUE, { system: SNOMED, code: "449868002" })],
    [
      "LOINC's answer with the same words",
      beside(never, VALUE, { system: LOINC, code: "LA18978-9", display: "Never smoker" }),
    ],
    ["a local one for the question", beside(weight, "code", local())],
    ["the question in the same words", beside(weight, "code", local("WEIGHT"))],
  ])("is no reason to ask: %s", (_name, resources) => {
    for (const resource of resources) {
      const back = fromFhirHealthAnswer(resource);
      expect(reviewsOf(back.losses)).toEqual([]);
      expect(Object.keys(back.answers)).toHaveLength(1);
    }
  });

  it.each<[string, Observation[]]>([
    ...(
      [
        ...["Smoking", "Yes", "No", "Tobacco abuse", "Nicotine dependence", "Cigarettes", "SMK-0"],
        ...["Never asked", "Never used tobacco", "Never, former", "Never/current", "?"],
      ] as const
    ).map((words): [string, Observation[]] => [
      `never, and ${words}`,
      [
        ...beside(never, VALUE, local(words)),
        { ...never, [VALUE]: worded(never[VALUE], words) } as Observation,
      ],
    ]),
    ...["Smoking", "Non-smoker", "Never", "Current"].map((words): [string, Observation[]] => [
      `former, and ${words}`,
      beside(former, VALUE, local(words)),
    ]),
    ...["Ceased", "Smoking", "Heavy smoker, 20/day", "Former"].map(
      (words): [string, Observation[]] => [
        `current, and ${words}`,
        beside(current, VALUE, local(words)),
      ],
    ),
    [
      "another word for the same code",
      beside(current, VALUE, { system: SNOMED, code: "449868002", display: "Ceased" }),
    ],
    ["a smoker", beside(never, VALUE, local("Current every day smoker"))],
    ["a former smoker", beside(never, VALUE, local("Ex-smoker"))],
    ["an amount", beside(never, VALUE, local("20/day"))],
    ["a doubt", beside(never, VALUE, local("Never smoker?"))],
    ["not known", beside(never, VALUE, local("Unknown if ever smoked"))],
    ["never", beside(current, VALUE, local("Never smoker"))],
    ["not a smoker", beside(current, VALUE, local("Does not smoke"))],
    ["never, for someone who stopped", beside(former, VALUE, local("Never smoked"))],
    ["another status in SNOMED CT", beside(never, VALUE, { system: SNOMED, code: "77176002" })],
    ["an unknown public code", beside(never, VALUE, { system: LOINC, code: "LA18976-3" })],
    [
      "an extension",
      beside(never, VALUE, { ...local(), extension: [{ url: "http://example.org/x" }] }),
    ],
    ["another question", beside(weight, "code", local("Birth weight"))],
  ])("waits for a person: %s", (_name, resources) => {
    for (const resource of resources) {
      expect(reviewsOf(fromFhirHealthAnswer(resource).losses)).not.toEqual([]);
    }
  });
});

describe("words beside the status of an answer", () => {
  const status = (words: string, change: "display" | "text") => {
    const [coding] = none.verificationStatus?.coding ?? [];
    const verificationStatus =
      change === "text"
        ? { coding: [coding], text: words }
        : { coding: [{ ...coding, display: words }] };
    return reviewsOf(fromFhirHealthAnswer({ ...none, verificationStatus } as Answer).losses);
  };
  it.each(["Pending", "To be checked", "Confirmed by mother", "Confirmed?"])("%s asks", (words) => {
    expect(status(words, "display")).not.toEqual([]);
    expect(status(words, "text")).not.toEqual([]);
  });
  it.each(["Confirmed", "CONFIRMED."])("%s doesn't", (words) => {
    expect(status(words, "display")).toEqual([]);
    expect(status(words, "text")).toEqual([]);
  });
});

describe("a day without a time", () => {
  it("is kept as it is written", () => {
    const date = "2020-05-04";
    const answer = { ...never, effectiveDateTime: date };
    expect(fromFhirHealthAnswer(answer).at).toBe(date);
    expect(fromFhirHealthAnswer({ ...cancer, authored: date }).at).toBe(date);
    expect(fromFhirHealthAnswer({ ...none, recordedDate: date }).at).toBe(date);
    expect(fromFhirFamilyHistory({ ...mother, date }).at).toBe(date);
    expect(fromFhirHealthAnswer(answer).losses).toEqual([]);
    const saved = { smoking: { ...said({ status: "never" as const }), at: date } };
    expect(written<Observation>(saved).effectiveDateTime).toBe(date);
  });

  it.each(["2020", "2020-05", "2020-02-30", "2020-5-4", "20200504", "May 2020"])(
    "%s is none",
    (date) => {
      const { at, losses } = fromFhirHealthAnswer({ ...never, effectiveDateTime: date });
      expect(at).toBeNull();
      expect(losses).toContainEqual({ path: "Observation.effectiveDateTime", kind: "missing" });
    },
  );
});

describe("a relative's cancer waits for a person", () => {
  const [breast] = mother.condition ?? [];
  if (!breast) throw new Error("no condition");
  const withCondition = (change: object): FamilyMemberHistory => ({
    ...mother,
    condition: [{ ...breast, ...change }],
  });

  it.each<[string, FamilyMemberHistory]>([
    ["denied", withCondition({ code: worded(breast.code, "No breast cancer") })],
    ["doubted", withCondition({ code: worded(breast.code, "Breast cancer?") })],
    ["a second code", withCondition({ code: also(breast.code, SNOMED, "363443007") })],
    ["a note", withCondition({ note })],
    ["an outcome", withCondition({ outcome: { text: "Ruled out" } })],
    ["an age in months", withCondition({ onsetAge: { ...breast.onsetAge, code: "mo" } })],
    [
      "an age with another unit",
      withCondition({ onsetAge: { ...breast.onsetAge, unit: "months" } }),
    ],
    ["an age in words", withCondition({ onsetAge: undefined, onsetString: "Before 50" })],
    ["modified", withCondition({ modifierExtension })],
    ["a step-mother", { ...mother, relationship: worded(mother.relationship, "Step-mother") }],
    ["a step-mother by name", { ...mother, name: "Step-mother" }],
    [
      "two relations",
      {
        ...mother,
        relationship: also(
          mother.relationship,
          "http://terminology.hl7.org/CodeSystem/v3-RoleCode",
          "STPMTH",
        ),
      },
    ],
    [
      "a mother who is male",
      {
        ...mother,
        sex: { coding: [{ system: "http://hl7.org/fhir/administrative-gender", code: "male" }] },
      },
    ],
    ["a note about it all", { ...mother, note }],
    ["a reason for no answer", { ...mother, dataAbsentReason: { text: "Withheld" } }],
    ["words about the death", { ...mother, deceasedString: "Of another illness" }],
    ["modified as a whole", { ...mother, modifierExtension }],
    ["another cancer", { ...mother, condition: [breast, { code: { text: "No breast cancer" } }] }],
  ])("%s", (_name, resource) => {
    expect(reviewsOf(fromFhirFamilyHistory(resource).losses)).not.toEqual([]);
  });
});

describe("the name of a relative", () => {
  it.each(["Stephanie", "Godfrey", "Stephen Halford", "Christina Lawson", "Stepan"])(
    "%s says nothing about how they are related",
    (name) => {
      expect(reviewsOf(fromFhirFamilyHistory({ ...mother, name }).losses)).toEqual([]);
    },
  );

  it.each([
    ...["Stepmother", "step mother", "Step-Mum", "Half-sister", "halfbrother", "Foster mother"],
    ...["Mother (adoptive)", "Adopted", "Mother-in-law", "mother in law", "Godmother"],
  ])("%s waits for a person", (name) => {
    expect(reviewsOf(fromFhirFamilyHistory({ ...mother, name }).losses)).not.toEqual([]);
  });
});

describe("no allergy in words is not an allergy", () => {
  it.each([
    ...["No known allergies", "NKDA", "nka", "N.K.D.A.", "None", "Allergies: none", "No allergies"],
    ...["Denies any allergies", "Not allergic to penicillin", "None known", "NKFA", "NKMA"],
    ...["No drug or food allergies", "No history of allergies", "Without allergies", "Nil known"],
    ...["Negative for allergies", "Not known to be allergic", "Allergies: not known"],
  ])("%s", (text) => {
    for (const code of [
      { text },
      { coding: [{ system: "urn:oid:1.2.3", code: "x", display: text }] },
    ]) {
      const { allergen, code: kept, losses } = fromFhirAllergy({ ...none, code });
      expect([allergen, kept]).toEqual(["", null]);
      expect(reviewsOf(losses)).not.toEqual([]);
    }
  });

  // The name must not get lost: the words after it deny something else.
  it.each([
    ...["Peanut allergy, not severe", "Latex allergy (no reaction known)"],
    ...["Allergy, not otherwise specified", "Penicillin allergy - no anaphylaxis"],
    ...["NKDA, but peanuts", "No known allergies except penicillin", "Nuts ".repeat(200).trim()],
  ])("%s keeps its name", (text) => {
    expect(fromFhirAllergy({ ...none, code: { text } }).allergen).toBe(text);
  });

  it.each(["NKDA, but peanuts", "Peanut allergy, not severe", "Penicillin allergy ruled out"])(
    "%s waits for a person",
    (text) => {
      const { losses } = fromFhirAllergy({ ...none, code: { text } });
      expect(reviewsOf(losses)).toContainEqual(expect.stringMatching(/^AllergyIntolerance\.code/));
    },
  );

  it("keeps a real name beside the code for none", () => {
    const code = worded(none.code, "Penicillin");
    const { allergen, code: kept, losses } = fromFhirAllergy({ ...none, code });
    expect([allergen, kept]).toEqual(["Penicillin", null]);
    expect(reviewsOf(losses)).toContainEqual(expect.stringMatching(/^AllergyIntolerance\.code/));
  });

  it.each(["Penicillin", "NSAIDs", "Non-steroidal anti-inflammatory drugs", "Nonoxynol", "Nickel"])(
    "%s is one",
    (text) => {
      const { allergen, losses } = fromFhirAllergy({ ...none, code: { text } });
      expect(allergen).toBe(text);
      expect(reviewsOf(losses)).toEqual([]);
    },
  );
});

describe("a broken resource", () => {
  // Every element in turn is replaced by something that has no place there.
  function* broken(value: unknown): Generator<unknown> {
    for (const wrong of [null, [null], 5, "x", {}, [], [[null]]]) yield wrong;
    if (typeof value !== "object" || value === null) return;
    for (const [key, item] of Object.entries(value)) {
      if (key === "resourceType") continue;
      for (const part of broken(item)) {
        yield Array.isArray(value)
          ? value.map((other: unknown, i) => (String(i) === key ? part : other))
          : { ...value, [key]: part };
      }
    }
  }
  const all = <T extends object>(resource: T) =>
    [...broken(resource)].filter(
      (r): r is T =>
        (r as { resourceType?: string } | null)?.resourceType ===
        (resource as { resourceType?: string }).resourceType,
    );

  it("never throws, whatever is wrong", () => {
    for (const resource of [none, never, former, weight, cancer, gene]) {
      for (const wrong of all<Answer>(resource)) {
        expect(() => fromFhirHealthAnswer(wrong), JSON.stringify(wrong)).not.toThrow();
      }
    }
    for (const wrong of all(mother)) {
      expect(() => fromFhirFamilyHistory(wrong), JSON.stringify(wrong)).not.toThrow();
    }
    const allergy = { ...none, reaction: [{ manifestation: [{ text: "Hives" }] }], note };
    for (const wrong of all<AllergyIntolerance>(allergy)) {
      expect(() => fromFhirAllergy(wrong), JSON.stringify(wrong)).not.toThrow();
    }
  });

  it("does not throw when it is nested without end, and asks for a review", () => {
    const nest = (key: string) => {
      let inner: object = {};
      for (let i = 0; i < 20_000; i++) inner = { [key]: [inner] };
      return inner;
    };
    const deep = nest("item") as never;
    expect(fromFhirHealthAnswer({ ...cancer, ...deep }).answers).toEqual({});
    const item = cancer.item?.map((i) => ({ ...i, answer: [...(i.answer ?? []), deep] })) ?? [];
    expect(reviewsOf(fromFhirHealthAnswer({ ...cancer, item }).losses)).not.toEqual([]);
    const extended = nest("extension");
    expect(reviewsOf(fromFhirHealthAnswer({ ...never, ...extended }).losses)).not.toEqual([]);
    expect(reviewsOf(fromFhirFamilyHistory({ ...mother, ...extended }).losses)).not.toEqual([]);
    expect(() => fromFhirAllergy({ ...none, ...extended })).not.toThrow();
    let list: unknown = [];
    for (let i = 0; i < 20_000; i++) list = [list];
    expect(() => fromFhirHealthAnswer({ ...never, note: list as never })).not.toThrow();
  });

  it("asks for a review when an empty place was in a list", () => {
    const component = [null, ...(former.component ?? [])] as never;
    expect(reviewsOf(fromFhirHealthAnswer({ ...former, component }).losses)).toContain(
      "Observation.component",
    );
  });

  it("is read in time, however long its lists are", () => {
    const [breast] = mother.condition ?? [];
    const long = Array.from({ length: 5000 }, () => breast) as FamilyMemberHistory["condition"];
    const start = performance.now();
    expect(fromFhirFamilyHistory({ ...mother, condition: long ?? [] }).losses).toEqual([]);
    const other = Array.from({ length: 5000 }, (_, i) => ({ code: { text: `Zebra ${i}` } }));
    const mixed = other.flatMap((c) => (breast ? [c, breast] : []));
    fromFhirFamilyHistory({ ...mother, condition: mixed });
    fromFhirHealthAnswer({ ...former, component: other });
    fromFhirAllergy({
      ...none,
      code: { text: "Nuts" },
      reaction: other.map((c) => ({ manifestation: [c.code] })),
    });
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
