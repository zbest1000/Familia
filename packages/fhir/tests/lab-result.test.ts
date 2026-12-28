import { ucumOf } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  fromFhirLabReport,
  fromFhirLabResult,
  isLabObservation,
  toFhirHealthAnswers,
  toFhirLabReports,
  toFhirLabResult,
  withReport,
} from "../src/index.js";

import * as fx from "./fixtures.js";
import { expectValidR4 } from "./schema.js";

import type { DiagnosticReport, Observation } from "fhir/r4";

/** As a lab could send it. */
const potassium: Observation = {
  resourceType: "Observation",
  id: "k",
  status: "final",
  category: [
    {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/observation-category",
          code: "laboratory",
          display: "Laboratory",
        },
      ],
    },
  ],
  code: {
    coding: [
      { system: "urn:oid:1.2.3", code: "K1", display: "K+" },
      { system: "http://loinc.org", code: "2823-3", display: "Potassium" },
    ],
    text: "Potassium",
  },
  subject: { reference: "Patient/7" },
  effectiveDateTime: "2025-03-04T09:30:00-05:00",
  valueQuantity: {
    value: 4.1,
    unit: "mmol/L",
    system: "http://unitsofmeasure.org",
    code: "mmol/L",
  },
  referenceRange: [{ low: { value: 3.5, unit: "mmol/L" }, high: { value: 5, unit: "mmol/L" } }],
};
const read = (changes: Partial<Observation>) => fromFhirLabResult({ ...potassium, ...changes });
const without = (key: keyof Observation) =>
  Object.fromEntries(Object.entries(potassium).filter(([name]) => name !== key)) as Observation;
const reviews = ({ losses }: ReturnType<typeof fromFhirLabResult>) =>
  losses.filter(({ kind }) => kind === "needs_review").map(({ path }) => path);

describe("a result from a lab", () => {
  it("keeps the LOINC code, the value with its unit, and the lab's range in words", () => {
    const result = read({});
    expect(result).toMatchObject({
      name: "Potassium",
      codeSystem: "http://loinc.org",
      code: "2823-3",
      value: "4.1",
      unit: "mmol/L",
      unitCode: "mmol/L",
      referenceRange: "3.5 to 5 mmol/L",
      flag: null,
      takenOn: { value: "2025-03-04", precision: "day" },
      subjectReference: "Patient/7",
    });
    expect(reviews(result)).toEqual([]);
    // The lab's own code is not kept, and it says so.
    expect(result.losses.map(({ path }) => path)).toContain("Observation.code.coding[0]");
  });

  it("repeats the flag that it came with, and makes none", () => {
    // Far outside the range, and without a flag.
    expect(read({ valueQuantity: { value: 9 } }).flag).toBeNull();
    const high = { coding: [{ code: "H", display: "High" }] };
    expect(read({ interpretation: [high] }).flag).toBe("High");
  });

  it.each([
    [{ low: { value: 60, unit: "mL/min" } }, "60 mL/min or more"],
    [{ high: { value: 5 } }, "5 or less"],
    [{ text: "Below 5" }, "Below 5"],
    [{ text: "3 to 5", low: { value: 3 }, high: { value: 5 } }, "3 to 5"],
  ])("reads the range %j", (range, words) => {
    expect(read({ referenceRange: [range] }).referenceRange).toBe(words);
  });

  it("asks when a range is only for some people", () => {
    const range = { text: "3 to 5", appliesTo: [{ text: "Women" }] };
    expect(reviews(read({ referenceRange: [range] }))).not.toEqual([]);
  });

  it.each([
    [{ valueString: "No growth" }, "No growth"],
    [{ valueInteger: 3 }, "3"],
    [{ valueCodeableConcept: { text: "Negative" } }, "Negative"],
    [{ valueRatio: { numerator: { value: 1 }, denominator: { value: 80 } } }, "1:80"],
  ])("reads the value %j", (value, text) => {
    const result = fromFhirLabResult({ ...without("valueQuantity"), ...value });
    expect(result).toMatchObject({ value: text, unit: null, unitCode: null });
    expect(reviews(result)).toEqual([]);
  });

  it("asks about a value that it can't write down", () => {
    const range = { low: { value: 1 }, high: { value: 2 } };
    const result = fromFhirLabResult({ ...without("valueQuantity"), valueRange: range });
    expect(result.value).toBeNull();
    expect(reviews(result)).not.toEqual([]);
    const parts = [{ code: { text: "Systolic" }, valueInteger: 120 }];
    expect(reviews(read({ component: parts }))).not.toEqual([]);
  });

  it("keeps less than, and says so if the value is missing", () => {
    expect(read({ valueQuantity: { value: 0.5, comparator: "<" } }).value).toBe("<0.5");
    expect(fromFhirLabResult(without("valueQuantity")).losses).toContainEqual({
      path: "Observation.value",
      kind: "missing",
    });
  });
});

describe("what we write", () => {
  it("has a number with its unit code, and keeps how it was written", () => {
    const resource = toFhirLabResult(fx.labResult, fx.ref);
    expectValidR4(resource);
    expect(resource.valueQuantity).toMatchObject({ value: 180.5, unit: "mg/dl", code: "mg/dL" });
    expect(resource.valueQuantity?.extension).toHaveLength(1);
    expect(resource.interpretation).toEqual([{ text: "*" }]);
    expect(resource.meta?.profile?.[0]).toContain("us-core-observation-lab");
  });

  it("has words and no number where a typed one can be read in two ways", () => {
    const typed = { ...fx.labResult, value: "250.000", unit: "/uL", unitCode: null };
    const resource = toFhirLabResult(typed, fx.ref);
    expectValidR4(resource);
    expect(resource.valueQuantity).toBeUndefined();
    expect(resource.valueString).toBe("250.000 /uL");
    expect(fromFhirLabResult(resource)).toMatchObject({ value: "250.000", unit: "/uL" });
    // One that a lab sent is a decimal, and stays a number.
    const sent = { ...typed, value: "12.345", source: "fhir_import" as const };
    expect(toFhirLabResult(sent, fx.ref).valueQuantity?.value).toBe(12.345);
    const read = fromFhirLabResult({
      ...resource,
      valueString: undefined,
      _valueString: undefined,
      valueQuantity: { value: 12.345 },
    });
    expect(read.value).toBe("12.345");
    expect(reviews(read)).toEqual([]);
  });

  it("never says grams for a count in G/L", () => {
    const count = { ...fx.labResult, value: "6.5", unit: "G/L", unitCode: ucumOf("G/L") };
    const { valueQuantity } = toFhirLabResult(count, fx.ref);
    expect(valueQuantity).toEqual({ value: 6.5, unit: "G/L" });
  });

  it("is told from the health answers", () => {
    expect(isLabObservation(toFhirLabResult(fx.labResult, fx.ref))).toBe(true);
    const answers = {
      smoking: { state: "answered", value: { status: "never" }, at: fx.ANSWERED_AT },
    };
    const [smoking] = toFhirHealthAnswers(answers as never, fx.ref);
    expect(isLabObservation(smoking as Observation)).toBe(false);
  });
});

describe("reports", () => {
  const id = (n: number) => `10000000-0000-4000-8000-00000000010${n}`;
  const { labResult } = fx;

  it("holds what the lab's report has under one name, and nothing without one", () => {
    const records = [
      labResult,
      { ...labResult, id: id(1), name: "HDL", status: "preliminary" as const },
      { ...labResult, id: id(2), takenOn: { value: "2024-03-04", precision: "day" as const } },
      { ...labResult, id: id(3), panel: null },
    ];
    const reports = toFhirLabReports(records, fx.ref);
    reports.forEach(expectValidR4);
    expect(reports.map(({ result, status }) => [status, result?.length])).toEqual([
      ["partial", 2],
      ["final", 1],
    ]);
    // The same report has the same ID the next time.
    expect(toFhirLabReports(records, fx.ref).map((r) => r.id)).toEqual(reports.map((r) => r.id));
    expect(new Set(reports.map((r) => r.id)).size).toBe(2);
  });

  it("is as sensitive as what is in it", () => {
    const hidden = { ...labResult, id: id(1), sensitivity: "highly_sensitive" as const };
    const [report] = toFhirLabReports([labResult, hidden], fx.ref);
    expect(fromFhirLabReport(report as DiagnosticReport).sensitivity).toBe("highly_sensitive");
  });

  it("gives its results the panel, and the day and the lab only if they have none", () => {
    const report = fromFhirLabReport({
      resourceType: "DiagnosticReport",
      status: "final",
      code: { coding: [{ system: "http://loinc.org", code: "51990-0", display: "BMP" }] },
      subject: { reference: "Patient/7" },
      effectiveDateTime: "2025-03-05",
      performer: [{ display: "Example Lab" }],
      result: [{ reference: "Observation/k" }],
      conclusion: "See your doctor",
    });
    expect(report.results).toEqual(["Observation/k"]);
    expect(report.losses).toContainEqual({
      path: "DiagnosticReport.conclusion",
      kind: "needs_review",
    });
    expect(withReport(read({}), report)).toMatchObject({
      ...{ panel: "BMP", panelCode: "51990-0", performedBy: "Example Lab" },
      takenOn: { value: "2025-03-04" },
    });
  });
});
