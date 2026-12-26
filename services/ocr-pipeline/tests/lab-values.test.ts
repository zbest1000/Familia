// A lab value is stored only as the document states it. A missing one can be read in
// the text; a wrong one can hurt somebody.

import { describe, expect, it } from "vitest";

import { extractAnalytes } from "../src/lab-values";

/** Each value as "name value unit flag", with "-" for what the document does not say. */
const found = (text: string) =>
  extractAnalytes(text).map((x) => `${x.name} ${x.value} ${x.unit ?? "-"} ${x.flag ?? "-"}`);

describe("the examples of the review", () => {
  it.each([
    ["Glucose 10.2 mmol/L", ["Glucose 10.2 mmol/L -"]],
    ["Total Cholesterol 12.1 mmol/L", ["Cholesterol (total) 12.1 mmol/L -"]],
    ["Vitamin D 1000 IU daily", []],
    [
      "LDL Cholesterol 130 mg/dL Total Cholesterol 210 mg/dL",
      ["Cholesterol (total) 210 mg/dL -", "LDL 130 mg/dL -"],
    ],
    ["LDL Cholesterol 130\nTotal Cholesterol 210", ["Cholesterol (total) 210 - -", "LDL 130 - -"]],
    ["Fasting Glucose reference 70-99 value 140", []],
    ["TSH <0.01", []],
    ["Cholesterol 1050", ["Cholesterol (total) 1050 - -"]],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));
});

describe("units", () => {
  it.each([
    ["LDL 3,4 mmol/L", ["LDL 3,4 mmol/L -"]],
    ["HbA1c: 6.7 %.", ["HbA1c 6.7 % -"]],
    ["HbA1c 48 mmol/mol", ["HbA1c 48 mmol/mol -"]],
    ["HbA1c 6.5 % (48 mmol/mol)", ["HbA1c 6.5 % -"]],
    ["TSH 2.1 µIU/mL", ["TSH 2.1 µIU/mL -"]],
    ["TSH 2.1 mIU/L", ["TSH 2.1 mIU/L -"]],
    ["LDL (mg/dL): 130", ["LDL 130 mg/dL -"]],
    ["LDL (mg/dL) 3.4 mmol/L", []],
    ["Vitamin D, 25-OH 32 ng/mL", ["Vitamin D, 25-OH 32 ng/mL -"]],
    ["25-OH Vitamin D: 80 nmol/L", ["Vitamin D, 25-OH 80 nmol/L -"]],
    ["Vitamin D 2000 units", []],
    ["Vitamin D 50 mcg", []],
    ["Vitamin D 5000", []],
    ["Glucose 10 g", []],
    ["Glucose 5 % infusion", []],
    ["LDL particle number 1200 nmol/L", []],
    ["Pulse 98 %", []],
    ["Heart rate 72 bpm", ["Heart rate 72 bpm -"]],
    ["24 hr 72", []],
    ["BP 120/80 mmHg", ["Blood pressure 120/80 mmHg -"]],
    ["BP 12/05/2026", []],
    ["BP 12/05", []],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));
});

describe("numbers", () => {
  it.each([
    ["LDL 1,050 mg/dL", []], // a thousand, or one and a bit
    ["LDL 10.2.3 mg/dL", []],
    ["LDL 10 .2 mmol/L", []], // as some PDFs split it
    ["LDL 13 0 mg/dL", []],
    ["LDL 130-150 mg/dL", []],
    ["LDL 130 - 150 mg/dL", []],
    ["LDL -130 mg/dL", []],
    ["LDL 12345678 mg/dL", []],
    ["LDL 130b mg/dL", []],
    ["LDL <5 mg/dL", []],
    ["LDL > 200 mg/dL", []],
    ["LDL ≤ 70 mg/dL", []],
    ["LDL ~130 mg/dL", []],
    ["LDL 130.", ["LDL 130 - -"]],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));

  it("reads a decimal comma as a number", () => {
    expect(extractAnalytes("Glucose 5,6 mmol/L")[0]?.numericValue).toBe(5.6);
  });
});

describe("one value for one test", () => {
  it.each([
    ["LDL 130 mg/dL HDL 45 mg/dL", ["LDL 130 mg/dL -", "HDL 45 mg/dL -"]],
    ["LDL 130, HDL 45", ["LDL 130 - -", "HDL 45 - -"]],
    ["Cholesterol, HDL 45 mg/dL", ["HDL 45 mg/dL -"]],
    ["Non-HDL Cholesterol 150 mg/dL", []],
    ["VLDL Cholesterol 20 mg/dL", []],
    ["Cholesterol/HDL ratio 4.5", []],
    ["LDL/HDL 2.1", []],
    ["LDL HDL\n130 45", []],
    ["Estimated average glucose 140 mg/dL", []],
    ["Urine glucose 100 mg/dL", []],
    ["1,25-dihydroxy vitamin D 45 ng/mL", []],
    // This year's and last year's, in an order that we do not know.
    ["LDL 130 mg/dL 140 mg/dL", []],
    ["LDL 130 140", []],
    ["LDL 130 mg/dL\nLDL 140 mg/dL", []],
    ["LDL 130 mg/dL\nLDL 130 mg/dL", ["LDL 130 mg/dL -"]],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));
});

describe("goals and rules are no results", () => {
  it.each([
    ["Goal LDL 100 mg/dL", []],
    ["Goal: LDL 100 mg/dL", []],
    ["LDL goal 100 mg/dL", []],
    ["LDL (target) 100 mg/dL", []],
    ["LDL 100 mg/dL or less", []],
    ["If glucose 70 mg/dL", []],
    ["If your LDL is 190 mg/dL, call us", []],
    ["Goals: HDL 60 mg/dL, LDL 100 mg/dL", []],
    ["Mother: HDL 40 mg/dL, LDL 190 mg/dL", []],
    ["LDL 130 mg/dL (goal 100)", []],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));
});

describe("high and low, only from the document's own range", () => {
  it.each([
    ["LDL 130 mg/dL 0-99", ["LDL 130 mg/dL high"]],
    ["LDL 130 H 0-99 mg/dL", ["LDL 130 mg/dL high"]],
    ["Glucose 5.6 mmol/L (3.9 - 5.5)", ["Glucose 5.6 mmol/L high"]],
    ["Glucose 5,2 mmol/L Ref. range: 3,9-5,5 mmol/L", ["Glucose 5,2 mmol/L normal"]],
    ["HDL 35 mg/dL >40", ["HDL 35 mg/dL low"]],
    ["LDL 90 mg/dL (<100)", ["LDL 90 mg/dL normal"]],
    // No unit, no range, a range in another unit, or a mark that says something else.
    ["LDL 130 0-99", ["LDL 130 - -"]],
    ["LDL 190 mg/dL", ["LDL 190 mg/dL -"]],
    ["LDL 190 mg/dL H", ["LDL 190 mg/dL -"]],
    ["Glucose 5.6 mmol/L 70-99 mg/dL", ["Glucose 5.6 mmol/L -"]],
    ["LDL 90 L mg/dL 0-99", ["LDL 90 mg/dL -"]],
    ["LDL 130 mg/dL 12-05-2026", ["LDL 130 mg/dL -"]],
    ["LDL 130 mg/dL 12/05/2026", ["LDL 130 mg/dL -"]],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));
});

describe("what is easily misunderstood", () => {
  it.each([
    ["LDL was 160 mg/dL, now 130 mg/dL", []],
    ["LDL 160 mg/dL, now 130 mg/dL", []],
    ["LDL 130 mg/dL 01/02/2026 150 mg/dL", []],
    ["LDL HDL 130 mg/dL", []],
    ["LDL and HDL 130 mg/dL", []],
    ["LDL 130 mmol/L mg/dL", []],
    ["LDL | 130 | mg", []],
    ["LDL | 130 | mg/dL | 0-99 | H", ["LDL 130 mg/dL high"]],
    ["LDL 130 * mg/dL", ["LDL 130 mg/dL -"]],
    // The range is that of a group, not of what is normal.
    ["LDL 130 mg/dL 130-159 borderline high", ["LDL 130 mg/dL -"]],
    ["LDL 90 mg/dL 0-99 100-129", []],
    ["LDL 90 mg/dL 99-0", ["LDL 90 mg/dL -"]],
    ["LDL 3.4 mmol/L 0-99 mg / dL", ["LDL 3.4 mmol/L -"]],
    ["HbA1c 48 mmol/mol 4.0-5.6 %", ["HbA1c 48 mmol/mol -"]],
    ["HbA1c 6.7% 4.0-5.6", ["HbA1c 6.7 % high"]],
    ["TSH 0.45 mIU/L 0.45-4.5", ["TSH 0.45 mIU/L normal"]],
  ])("%j", (text, values) => expect(found(text)).toEqual(values));
});

it("is quick with a text made to be slow", () => {
  for (const part of [" ", "LDL ", "LDL x 5 ", "|", "LDL(", ". ", "- "]) {
    const text = `LDL 130 mg/dL ${part.repeat(50_000 / part.length)}`;
    const start = Date.now();
    extractAnalytes(text);
    expect(Date.now() - start, JSON.stringify(part)).toBeLessThan(2_000);
  }
});
