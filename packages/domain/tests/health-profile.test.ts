import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ImportedHealthAnswers,
  FamilyHistoryInput,
  HealthAnswers,
  HealthAnswersInput,
  MEASURE_LIMITS,
  inUnit,
  isAgainstNone,
  isCurrent,
} from "../src/index.js";

const answered = (value: unknown) => ({ state: "answered", value });
const typed = (value: number, unit: string) => ({ state: "answered", typed: { value, unit } });
const isAccepted = (answers: object) => HealthAnswersInput.safeParse(answers).success;

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00Z") }));
afterEach(() => vi.useRealTimers());

describe("what can be answered", () => {
  it.each<[string, unknown]>([
    ["sexAtBirth", "intersex"],
    ["organs", ["cervix", "prostate"]],
    ["organs", []],
    ["noAllergies", true],
    ["noMedications", true],
    ["noConditions", true],
    ["familyHistoryNone", true],
    ["smoking", { status: "never" }],
    ["smoking", { status: "current", perDay: 10, years: "unknown" }],
    [
      "smoking",
      { status: "former", perDay: "declined", stopped: { value: "2019", precision: "year" } },
    ],
    ["smoking", { status: "former", stopped: "unknown" }],
    ["hadCancer", { had: true, which: ["Skin", "Thyroid"] }],
    ["hadCancer", { had: true, which: "declined" }],
    ["hadCancer", { had: true }],
    ["hadCancer", { had: false }],
    ["riskGene", { has: true, which: { name: "BRCA1" } }],
    ["riskGene", { has: true, which: "unknown" }],
    ["riskGene", { has: true, which: { name: "unknown" } }], // typed, so it is a name
    ["riskGene", { has: false }],
  ])("%s: %j", (key, value) => {
    const input = { [key]: answered(value) };
    expect(HealthAnswersInput.parse(input)).toEqual(input);
  });

  it.each(HealthAnswersInput.keyof().options)("%s: unknown and declined, apart", (key) => {
    for (const state of ["unknown", "declined"]) {
      expect(HealthAnswersInput.parse({ [key]: { state } })).toEqual({ [key]: { state } });
      expect(isAccepted({ [key]: { state, value: true } })).toBe(false);
    }
    expect(isAccepted({ [key]: { state: "answered" } })).toBe(false);
    expect(isAccepted({ [key]: { state: "not_answered" } })).toBe(false);
    expect(isAccepted({ [key]: null })).toBe(false);
  });

  it.each<[string, unknown]>([
    ["sexAtBirth", "unknown"], // that is a state
    ["sexAtBirth", "prefer_not_to_say"],
    ["organs", ["cervix", "cervix"]],
    ["organs", ["heart"]],
    ["noAllergies", false],
    ["smoking", { status: "never", perDay: 3 }],
    ["smoking", { status: "never", years: "unknown" }],
    ["smoking", { status: "current", stopped: { value: "2019", precision: "year" } }],
    ["smoking", { status: "current", perDay: 0 }],
    ["smoking", { status: "current", perDay: 201 }],
    ["smoking", { status: "current", perDay: 1.5 }],
    ["smoking", { status: "current", years: 101 }],
    ["smoking", { status: "former", stopped: { value: "2026-07", precision: "month" } }],
    ["smoking", { status: "former", stopped: { value: "1899", precision: "year" } }],
    ["smoking", { status: "former", stopped: null }],
    ["hadCancer", { had: false, which: ["Skin"] }],
    ["hadCancer", { had: true, which: [] }],
    ["hadCancer", { had: true, which: ["\u200b"] }],
    ["hadCancer", { had: true, which: ["x".repeat(101)] }],
    ["hadCancer", { had: true, which: Array(21).fill("Skin") }],
    ["riskGene", { has: false, which: { name: "BRCA1" } }],
    ["riskGene", { has: true, which: { name: "x".repeat(201) } }],
    ["riskGene", { has: true, name: "BRCA1" }],
    ["riskGene", { has: true, which: "BRCA1" }], // only a state is a bare word
  ])("not %s: %j", (key, value) => {
    expect(isAccepted({ [key]: answered(value) })).toBe(false);
  });

  it("takes no question that we don't ask", () => {
    expect(isAccepted({ smokes: { state: "unknown" } })).toBe(false);
  });

  it("takes a date that is today somewhere", () => {
    const stopped = (value: string) =>
      isAccepted({
        smoking: answered({ status: "former", stopped: { value, precision: "day" } }),
      });
    expect(stopped("2026-06-16")).toBe(true); // it is, 14 hours ahead
    expect(stopped("2026-06-17")).toBe(false);
  });
});

describe("height and weight", () => {
  it.each(["cm", "in", "kg", "lb"] as const)("has limits in %s", (unit) => {
    const key = unit === "cm" || unit === "in" ? "heightCm" : "weightKg";
    const takes = (value: number) => isAccepted({ [key]: typed(value, unit) });
    const { min, max } = MEASURE_LIMITS[unit];
    expect([min, max, min + 0.25].map(takes)).toEqual([true, true, true]);
    expect([min - 0.01, max + 0.01, min + 0.125, NaN, Infinity].map(takes)).toEqual(
      Array(5).fill(false),
    );
  });

  it("does not take the units of the other", () => {
    expect(isAccepted({ heightCm: typed(70, "kg") })).toBe(false);
    expect(isAccepted({ weightKg: typed(70, "in") })).toBe(false);
  });

  it("allows about the same in both units", () => {
    for (const [metric, other] of [
      ["cm", "in"],
      ["kg", "lb"],
    ] as const) {
      for (const end of ["min", "max"] as const) {
        const typedValue = { value: MEASURE_LIMITS[other][end], unit: other } as never;
        const ratio = inUnit(typedValue, metric) / MEASURE_LIMITS[metric][end];
        expect(ratio).toBeGreaterThan(0.95);
        expect(ratio).toBeLessThan(1.05);
      }
    }
  });

  it("converts, and never changes what was typed", () => {
    expect(inUnit({ value: 70, unit: "in" }, "cm")).toBe(177.8);
    expect(inUnit({ value: 154.32, unit: "lb" }, "kg")).toBe(70);
    expect(inUnit({ value: 70, unit: "kg" }, "lb")).toBe(154.32);
    for (let value = 45; value < 700; value += 0.01) {
      const lb = Number(value.toFixed(2));
      if (inUnit({ value: lb, unit: "lb" }, "lb") !== lb) throw new Error(String(lb));
    }
    expect(() => inUnit({ value: 70, unit: "in" }, "kg")).toThrow(RangeError);
  });
});

describe("what is saved", () => {
  it("has a date for every answer, except the one that the account keeps", () => {
    const at = "2026-06-15T12:00:00.000Z";
    const saved = {
      sexAtBirth: { state: "declined" },
      heightCm: { ...typed(70, "in"), value: 177.8, at },
      smoking: { state: "unknown", at },
    };
    expect(HealthAnswers.parse(saved)).toEqual(saved);
    expect(HealthAnswers.safeParse({ smoking: { state: "unknown" } }).success).toBe(false);
  });
});

describe("isAgainstNone", () => {
  it("counts everything that is listed as current, and what is only paused", () => {
    for (const status of ["active", "unknown", "paused", "in_remission", "inactive", "resolved"]) {
      for (const verificationStatus of [undefined, "confirmed", "unknown", "refuted"]) {
        const record = { status, verificationStatus };
        if (isCurrent(record)) expect(isAgainstNone(record)).toBe(true);
      }
    }
    expect(isAgainstNone({ status: "paused" })).toBe(true);
    expect(isAgainstNone({ status: "in_remission" })).toBe(true);
    expect(isAgainstNone({ status: "resolved" })).toBe(false);
    expect(isAgainstNone({ status: "active", verificationStatus: "entered_in_error" })).toBe(false);
  });
});

describe("a relative's illness", () => {
  const entry = { relative: "mother", condition: "breast" };

  it("keeps an age, that nobody knows it, that they won't say, and no answer apart", () => {
    for (const ageAtDiagnosis of [48, "unknown", "declined", null]) {
      expect(FamilyHistoryInput.parse({ ...entry, ageAtDiagnosis })).toEqual({
        ...entry,
        ageAtDiagnosis,
      });
    }
    expect(FamilyHistoryInput.parse(entry).ageAtDiagnosis).toBeNull();
  });

  it.each([
    { ...entry, ageAtDiagnosis: 0 },
    { ...entry, ageAtDiagnosis: 121 },
    { ...entry, ageAtDiagnosis: 48.5 },
    { ...entry, relative: "cousin" },
    { ...entry, condition: "lung" },
    { ...entry, name: "Ada" },
  ])("refuses %j", (input) => {
    expect(FamilyHistoryInput.safeParse(input).success).toBe(false);
  });
});

it("keeps all decimals of an import, within the same limits", () => {
  const isImportable = (heightCm: object) => ImportedHealthAnswers.safeParse({ heightCm }).success;
  expect(isImportable(typed(111.506, "cm"))).toBe(true);
  expect(HealthAnswersInput.safeParse({ heightCm: typed(111.506, "cm") }).success).toBe(false);
  expect(isImportable(typed(280.001, "cm"))).toBe(false);
  const saved = (at: string) =>
    HealthAnswers.safeParse({ heightCm: { ...typed(111.506, "cm"), value: 111.506, at } }).success;
  expect(["1999-07-02", "1999-07-02T10:00:00Z", "1999-07", "1999-02-30"].map(saved)).toEqual([
    ...[true, true, false, false],
  ]);
});
