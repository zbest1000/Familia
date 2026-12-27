import { describe, expect, it } from "vitest";

import { looksSensitive, sensitiveWords } from "../src/index.js";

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
    "H.I.V.",
    "seen for h.i.v",
    "HIV2",
    "VIH-2",
    "HIV+",
    "Sertraline50mg",
    "SSRI",
    "an SSRI's side effects",
    "ISRS",
    "Antidepressants",
    "anti-depressant",
    "Antidépresseurs",
    "Séropositif",
    "séropositive",
    "Seropositivo",
    "Opioids",
    "opioid",
    "Alcohol misuse",
    "Eating disorders",
    "Pregnancies",
    "Vasectomies",
    "Anorexias",
    "IUDs",
    "hi\u00adv",
    "de\u200bpres\u200dsion",
    "\ufeffHIV",
    "Alcoholic",
    "STD test",
    "síndrome de ovario poliquístico",
    // A kind of visit
    "therapy",
    "Therapy ",
    "mental_health",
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
    "Std dose",
    "std. dose of 5 mg",
    "First aids",
    "First aid course",
    "SOP",
    "Followed the S.O.P.",
    "Alcoholic hand gel",
    "alcoholic hand rub",
    "Physical therapy",
    "e.g. a cold",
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

it("names the words that it found, each once", () => {
  expect(sensitiveWords("HIV test", "hiv, Depression", null)).toEqual(["hiv", "depression"]);
  expect(sensitiveWords("Therapy")).toEqual(["therapy"]);
  expect(sensitiveWords("Hearing aids", "")).toEqual([]);
});
