// The published examples of the resources that hold health answers. They are copies from the
// packages hl7.fhir.us.core 6.1.0 and hl7.fhir.r4.examples 4.0.1, which HL7 gives away (CC0).
// US Core has none for a relative's illness.

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirFamilyHistory,
  fromFhirHealthAnswer,
  isNoKnownAllergy,
  toFhirHealthAnswers,
} from "../src/index.js";

import * as fx from "./fixtures.js";

import type { HealthAnswers } from "@familia/domain";

const example = (name: string) =>
  JSON.parse(readFileSync(new URL(`examples/${name}.json`, import.meta.url), "utf8"));
const reviewsOf = (losses: { path: string; kind: string }[]) =>
  losses.filter((l) => l.kind === "needs_review").map((l) => l.path);

const measured = (value: number, unit: string) => ({ state: "answered", typed: { value, unit } });

describe("a published example", () => {
  it.each([
    ["us-core-Observation-height", { heightCm: measured(111.506, "cm") }, "1999-07-02"],
    ["us-core-Observation-weight", { weightKg: measured(20.09414, "kg") }, "1999-07-02"],
    ["r4-Observation-body-height", { heightCm: measured(66.89999999999999, "in") }, "1999-07-02"],
    ["r4-Observation-example", { weightKg: measured(185, "lb") }, "2016-03-28"],
    [
      "us-core-Observation-some-day-smoker",
      { smoking: { state: "answered", value: { status: "current" } } },
      "2016-03-18T05:27:04Z",
    ],
    [
      "r4-AllergyIntolerance-nka",
      { noAllergies: { state: "answered", value: true } },
      "2015-08-06T15:37:31-06:00",
    ],
  ])("%s comes in without a review", (name, answers, at) => {
    const back = fromFhirHealthAnswer(example(name));
    expect(back).toMatchObject({ answers, at });
    expect(reviewsOf(back.losses)).toEqual([]);
    expect(back.losses.filter((l) => l.kind === "missing")).toEqual([]);
  });

  it("of a height goes out with the same value and date", () => {
    const { answers, at } = fromFhirHealthAnswer(example("us-core-Observation-height"));
    const saved = { heightCm: { ...answers.heightCm, value: 111.506, at } } as HealthAnswers;
    const { valueQuantity, effectiveDateTime } = example("us-core-Observation-height");
    expect(toFhirHealthAnswers(saved, fx.ref)).toMatchObject([
      { valueQuantity, effectiveDateTime },
    ]);
  });

  it("of a baby's length waits for a person, because it is below what we take", () => {
    const back = fromFhirHealthAnswer(example("us-core-Observation-length"));
    expect(back.answers).toEqual({});
    expect(reviewsOf(back.losses)).toContain("Observation");
  });

  it("of an allergy is an allergy", () => {
    const allergy = example("us-core-AllergyIntolerance-example");
    expect(isNoKnownAllergy(allergy)).toBe(false);
    const { allergen, losses } = fromFhirAllergy(allergy);
    expect(allergen).toBe("sulfonamide antibacterial");
    expect(reviewsOf(losses)).toEqual([]);
  });

  it.each(["glascow-coma-score", "hunger-vital-sign-example", "phq-9-example", "prapare-example"])(
    "of other questions gives no answer: %s",
    (name) => {
      const back = fromFhirHealthAnswer(example(`us-core-QuestionnaireResponse-${name}`));
      expect(back.answers).toEqual({});
      expect(back.losses).toContainEqual({ path: "QuestionnaireResponse", kind: "missing" });
    },
  );

  it.each(["father", "mother"])("of a %s without one of the cancers gives no entry", (name) => {
    const back = fromFhirFamilyHistory(example(`r4-FamilyMemberHistory-${name}`));
    expect(back.entries).toEqual([]);
    expect(back.at).toBe(name === "father" ? "2011-03-18" : null);
  });
});
