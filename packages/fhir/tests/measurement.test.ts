import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { fromFhirMeasurement, toBundle, toFhirMeasurement } from "../src/index.js";

import * as fx from "./fixtures.js";
import { expectValidR4 } from "./schema.js";

import type { Measurement, Reading } from "@familia/domain";
import type { Observation } from "fhir/r4";

const example = (name: string) =>
  JSON.parse(readFileSync(new URL(`examples/${name}.json`, import.meta.url), "utf8"));
const of = (reading: Reading): Measurement => ({ ...fx.weightOfDay, reading, notes: null });
const pressureOf = (systolic: number, diastolic: number) =>
  ({ kind: "blood_pressure", systolic, diastolic }) as const;
const rateOf = (perMinute: number) => ({ kind: "heart_rate", perMinute }) as const;
const PRESSURE = of(pressureOf(121, 79));
const RATE = of(rateOf(61));
const reviewsOf = ({ losses }: ReturnType<typeof fromFhirMeasurement>) =>
  losses.filter((l) => l.kind === "needs_review").map((l) => l.path);

describe.each([fx.ref, fx.abroad])("to $region and back", (ref) => {
  it.each(fx.MEASUREMENTS)("$reading comes back as it was", (measurement) => {
    const resource = toFhirMeasurement(measurement, ref);
    expectValidR4(resource);
    const { reading, measuredOn, notes } = measurement;
    expect(fromFhirMeasurement(JSON.parse(JSON.stringify(resource)))).toEqual({
      ...{ reading, measuredOn, notes },
      subjectReference: `Patient/${fx.PATIENT_ID}`,
      losses: [],
    });
  });
});

describe("the resource", () => {
  it("has the US Core code, unit and profile of a weight, as typed", () => {
    expect(toFhirMeasurement(fx.weightOfDay, fx.ref)).toEqual({
      resourceType: "Observation",
      id: fx.weightOfDay.id,
      meta: { profile: ["http://hl7.org/fhir/us/core/StructureDefinition/us-core-body-weight"] },
      status: "final",
      category: [
        {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/observation-category",
              code: "vital-signs",
            },
          ],
        },
      ],
      code: { coding: [{ system: "http://loinc.org", code: "29463-7" }], text: "Body weight" },
      subject: { reference: `Patient/${fx.PATIENT_ID}` },
      performer: [{ reference: `Patient/${fx.PATIENT_ID}` }],
      effectiveDateTime: "2026-02-03",
      note: [{ text: "First line\nSecond line" }],
      valueQuantity: {
        ...{ value: 154.5, unit: "lb" },
        ...{ system: "http://unitsofmeasure.org", code: "[lb_av]" },
      },
    });
  });

  it("has the two numbers of a blood pressure in their own parts, and no value of its own", () => {
    const resource = toFhirMeasurement(PRESSURE, fx.ref);
    expect(resource.valueQuantity).toBeUndefined();
    expect(
      resource.component?.map((c) => [c.code.coding?.[0]?.code, c.valueQuantity?.value]),
    ).toEqual([
      ["8480-6", 121],
      ["8462-4", 79],
    ]);
    expect(resource.component?.[0]?.valueQuantity).toMatchObject({ code: "mm[Hg]" });
  });

  it("says that a heart rate is one at rest, beside the code that US Core asks for", () => {
    const { code, valueQuantity } = toFhirMeasurement(RATE, fx.ref);
    expect(code.coding?.map((c) => c.code)).toEqual(["8867-4", "40443-4"]);
    expect(valueQuantity).toMatchObject({ value: 61, code: "/min" });
  });

  it("follows no US profile abroad, and names nobody as the performer of an import", () => {
    expect(toFhirMeasurement(RATE, fx.abroad).meta).toBeUndefined();
    const imported = { ...RATE, source: "fhir_import" } as const;
    expect(toFhirMeasurement(imported, fx.ref).performer).toBeUndefined();
  });

  it("never calls a value anything", () => {
    for (const measurement of fx.MEASUREMENTS) {
      const resource = toFhirMeasurement(measurement, fx.ref);
      expect(resource).not.toHaveProperty("interpretation");
      expect(resource).not.toHaveProperty("referenceRange");
    }
  });

  it("is refused for a day that is none", () => {
    expect(() => toFhirMeasurement({ ...RATE, measuredOn: "2026-02" }, fx.ref)).toThrow(RangeError);
  });

  it("goes into a bundle, unless it is another person's or nobody checked it", () => {
    const bundle = (measurements: Measurement[]) =>
      toBundle({ ...fx.ref, patient: fx.patient, measurements }).entry?.length;
    expect(bundle([PRESSURE])).toBe(2);
    expect(bundle([{ ...PRESSURE, source: "ocr_extracted_pending" }])).toBe(1);
    expect(() => bundle([{ ...PRESSURE, profileId: fx.weightOfDay.id }])).toThrow("another");
  });
});

describe("from elsewhere", () => {
  const changed = (measurement: Measurement, change: Partial<Observation>) =>
    fromFhirMeasurement({ ...toFhirMeasurement(measurement, fx.ref), ...change });
  const quantity = (value: number, code: string, more = {}) => ({
    valueQuantity: { value, unit: code, code, system: "http://unitsofmeasure.org", ...more },
  });
  const LOINC = "http://loinc.org";

  it("reads the published examples of a weight without a review", () => {
    for (const [name, value, unit, day] of [
      ["us-core-Observation-weight", 20.09414, "kg", "1999-07-02"],
      ["r4-Observation-example", 185, "lb", "2016-03-28"],
    ] as const) {
      const back = fromFhirMeasurement(example(name));
      const reading = { kind: "weight", typed: { value, unit } };
      expect(back).toMatchObject({ reading, measuredOn: day, notes: null });
      expect(reviewsOf(back)).toEqual([]);
    }
  });

  // R4 also says which arm it was, and calls the numbers "low" and "normal", which we don't keep.
  // Its other codes for the upper number have the same words. No heart rate says it was at rest.
  it.each([
    ["us-core-Observation-blood-pressure", pressureOf(109, 44), "1999-07-02", []],
    [
      "r4-Observation-blood-pressure",
      pressureOf(107, 60),
      "2012-09-17",
      [
        ...["Observation.interpretation", "Observation.bodySite"],
        ...["Observation.component[0].interpretation", "Observation.component[1].interpretation"],
      ],
    ],
    [
      "us-core-Observation-heart-rate",
      rateOf(44),
      "1999-07-02",
      // Its text is "heart_rate".
      ["Observation.code.text", "Observation.code"],
    ],
    ["r4-Observation-heart-rate", rateOf(44), "1999-07-02", ["Observation.code"]],
    // The lower number was not measured, so there is nothing to have.
    [
      "r4-Observation-blood-pressure-dar",
      null,
      "2012-09-17",
      ["Observation.status", "Observation"],
    ],
  ])("reads the published %s, and asks only what it has to", (name, reading, day, reviews) => {
    const back = fromFhirMeasurement(example(name));
    expect(back).toMatchObject({ reading, measuredOn: day, notes: null });
    expect(reviewsOf(back)).toEqual(reviews);
  });

  it("asks about a second code of a number that has other words, or none", () => {
    const [upper, lower] = toFhirMeasurement(PRESSURE, fx.ref).component ?? [];
    const withCode = (coding: object) =>
      reviewsOf(
        changed(PRESSURE, {
          component: [
            { ...upper, code: { coding: [...(upper?.code.coding ?? []), coding] } },
            lower,
          ] as Observation["component"] & object,
        }),
      );
    const snomed = { system: "http://snomed.info/sct", code: "271649006" };
    expect(withCode({ ...snomed, display: "Systolic blood pressure" })).toEqual([]);
    const asks = ["Observation.component[0].code.coding[1]"];
    expect(withCode(snomed)).toEqual(asks);
    expect(withCode({ ...snomed, display: "Diastolic blood pressure" })).toEqual(asks);
    expect(withCode({ ...snomed, display: "Systolic blood pressure of the mother" })).toEqual(asks);
  });

  it("keeps the day of a time, as it was there", () => {
    const back = changed(RATE, { effectiveDateTime: "2026-02-03T23:30:00-08:00" });
    expect(back.measuredOn).toBe("2026-02-03");
    expect(back.losses).toEqual([{ path: "Observation.effectiveDateTime", kind: "changed" }]);
  });

  it.each(["2026-02", "2026", undefined])("has no day in %s", (effectiveDateTime) => {
    const { effectiveDateTime: _, ...resource } = toFhirMeasurement(RATE, fx.ref);
    const back = fromFhirMeasurement({
      ...resource,
      ...(effectiveDateTime && { effectiveDateTime }),
    });
    expect(back.measuredOn).toBeNull();
    expect(back.losses).toContainEqual({ path: "Observation.effectiveDateTime", kind: "missing" });
  });

  it.each([
    ["another unit", fx.weightOfDay, quantity(11, "[stone_av]")],
    ["a unit of nobody", fx.weightOfDay, quantity(70, "kg", { system: undefined })],
    ["less than", fx.weightOfDay, quantity(70, "kg", { comparator: "<" })],
    ["more than anyone weighs", fx.weightOfDay, quantity(7000, "kg")],
    ["no value", RATE, { valueQuantity: undefined }],
    ["one of two numbers", PRESSURE, { component: [] }],
  ])("reads nothing from %s, and asks", (_, measurement, change) => {
    const back = changed(measurement, change as Partial<Observation>);
    expect(back.reading).toBeNull();
    expect(reviewsOf(back)).toContain("Observation");
  });

  it("asks about a blood pressure with the numbers the wrong way round", () => {
    const { component = [] } = toFhirMeasurement(PRESSURE, fx.ref);
    const [high, low] = component;
    const turned = [
      { ...high, valueQuantity: low?.valueQuantity },
      { ...low, valueQuantity: high?.valueQuantity },
    ] as Observation["component"] & object;
    expect(changed(PRESSURE, { component: turned }).reading).toBeNull();
    // In another order, each still has its own code.
    expect(changed(PRESSURE, { component: component.toReversed() })).toMatchObject({
      reading: PRESSURE.reading,
      losses: [],
    });
  });

  it("asks whether a heart rate was at rest", () => {
    const code = { coding: [{ system: LOINC, code: "8867-4", display: "Heart rate" }] };
    const back = changed(RATE, { code });
    expect(back.reading).toEqual(RATE.reading);
    expect(reviewsOf(back)).toEqual(["Observation.code"]);
  });

  it.each([
    ["interpretation", { interpretation: [{ text: "High" }] }],
    ["referenceRange", { referenceRange: [{ text: "below 120" }] }],
    ["bodySite", { bodySite: { text: "Left ankle" } }],
    ["code", { code: { coding: [{ system: LOINC, code: "85354-9" }], text: "Mother's" } }],
    ["status", { status: "cancelled" }],
    ["meta", { meta: { security: [{ code: "R" }] } }],
  ])("asks about its %s, which we don't keep", (field, change) => {
    const back = changed(PRESSURE, change as Partial<Observation>);
    expect(back.reading).toEqual(PRESSURE.reading);
    expect(reviewsOf(back).join()).toContain(`Observation.${field}`);
  });

  it("says that one was entered in error, and that a note is too long", () => {
    expect(changed(RATE, { status: "entered-in-error" }).losses).toContainEqual({
      path: "Observation.status",
      kind: "entered_in_error",
    });
    const back = changed(RATE, { note: [{ text: "x".repeat(2001) }] });
    expect(back.notes).toBeNull();
    expect(reviewsOf(back)).toEqual(["Observation.note"]);
  });

  it("does not take another observation for one of ours", () => {
    const code = { coding: [{ system: LOINC, code: "8302-2" }] };
    const back = changed(fx.weightOfDay, { code });
    expect(back.reading).toBeNull();
    expect(back.losses).toContainEqual({ path: "Observation", kind: "missing" });
    expect(() => fromFhirMeasurement({ resourceType: "Patient" } as never)).toThrow(TypeError);
  });
});
