import { describe, expect, it } from "vitest";

import { looksSensitive } from "../src/index.js";

describe("looksSensitive", () => {
  it.each([
    "Sertraline 50 mg",
    "HIV",
    "hiv-1 infection",
    "Dépression",
    "De\u0301pression",
    "AIDS",
    "VIH",
    "Embarazo",
    "Grossesse",
    "birth  control\npill",
    "Self-harm",
    "Huntington's disease",
    "Psychiatrist, Dr. Test",
    "Gender dysphoria",
    "Alcoholism",
    "BRCA1 positive",
  ])("is true for %s", (text) => {
    expect(looksSensitive(text)).toBe(true);
  });

  it.each([
    "archive",
    "shiver",
    "Asthma",
    "Ibuprofen 200 mg",
    "Hearing aids",
    "Herpes zoster",
    "Non-alcoholic fatty liver",
    "its",
    "Bowel prep",
    "",
    "   ",
  ])("is false for %j", (text) => {
    expect(looksSensitive(text)).toBe(false);
  });

  it("looks at each text on its own, and at none that is missing", () => {
    expect(looksSensitive()).toBe(false);
    expect(looksSensitive(null, undefined, "Asthma")).toBe(false);
    expect(looksSensitive("Checkup", null, "HIV")).toBe(true);
    expect(looksSensitive("birth", "control")).toBe(false);
  });

  it("still knows a word beside a name of something else", () => {
    expect(looksSensitive("Hearing aids, depression")).toBe(true);
    expect(looksSensitive("Herpes zoster and herpes")).toBe(true);
  });
});
