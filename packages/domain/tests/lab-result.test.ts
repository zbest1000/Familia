import { describe, expect, it } from "vitest";

import { LabResult, labScaleOf, quantityOf, trendOf, ucumOf } from "../src/index.js";

describe("quantityOf", () => {
  it.each([
    ["6.7", { number: 6.7 }],
    [" 140 ", { number: 140 }],
    ["6,7", { number: 6.7 }],
    ["0,125", { number: 0.125 }],
    ["-2.1", { number: -2.1 }],
    ["−2.1", { number: -2.1 }],
    ["<0.5", { number: 0.5, comparator: "<" }],
    ["≥ 90", { number: 90, comparator: ">=" }],
  ])("reads %s", (value, expected) => expect(quantityOf(value)).toEqual(expected));

  it.each([
    ...["1,234", "12,345", "1.234,5", "6. 7", "3·4", "2+", "1:80", "160-189", "6.7 %", "1e3", "٣"],
    ...["Negative", "", " ", "<", "< <5", "5.", ".5", "+5", "12345678901234567"],
    null,
  ])("sees no plain number in %s", (value) => expect(quantityOf(value)).toBeNull());
});

it("knows the usual units, however they are written, and guesses no others", () => {
  expect(["mg/dl", "MG/DL", " mg/dL ", "µg/L", "μg/L", "mcg/L"].map(ucumOf)).toEqual([
    ...["mg/dL", "mg/dL", "mg/dL", "ug/L", "ug/L", "ug/L"],
  ]);
  expect(["x10E3/uL", "10*3/µL", "×10^9/L", "mIU/L"].map(ucumOf)).toEqual([
    ...["10*3/uL", "10*3/uL", "10*9/L", "m[IU]/L"],
  ]);
  expect(["mg", "mg/dL calc", "toString", "", null].map(ucumOf)).toEqual(Array(5).fill(null));
});

describe("trendOf", () => {
  let made = 0;
  const result = (value: string | null, day: string | null, more: Partial<LabResult> = {}) => {
    made += 1;
    const id = `00000000-0000-4000-8000-${String(made).padStart(12, "0")}`;
    const now = "2026-01-01T00:00:00.000Z";
    const unit = more.unit === undefined ? "mg/dL" : more.unit;
    return LabResult.parse({
      ...{ id, userId: id, profileId: id, name: "Glucose", codeSystem: null, code: null },
      ...{ status: "final", value, referenceRange: null, flag: null, performedBy: null },
      ...{ panel: null, panelCodeSystem: null, panelCode: null, notes: null, source: "manual" },
      takenOn: day && { value: day, precision: day.length === 10 ? "day" : "year" },
      ...{ createdAt: now, updatedAt: now, ...more, unit, unitCode: ucumOf(unit) },
    });
  };
  const numbers = (of: LabResult, all: LabResult[]) =>
    trendOf(of, all)?.points.map(({ number }) => number) ?? null;

  it("has the numbers of the same test in the same unit, the oldest first", () => {
    const [a, b] = [
      result("100", "2025-03-01"),
      result("90,5", "2024-03-01", { name: " glucose " }),
    ];
    const others = [
      result("5.1", "2023-03-01", { unit: "mmol/L" }),
      result("<5", "2023-04-01"),
      result("80", "2022"),
      result("Negative", "2021-01-01"),
    ];
    const wrong = [
      result("1", "2020-01-01", { name: "Glucose, urine" }),
      result("2", "2020-01-01", { status: "entered_in_error" }),
      result("3", "2020-01-01", { status: "cancelled" }),
      result("4", "2020-01-01", { source: "ocr_extracted_pending" }),
    ];
    const trend = trendOf(a, [a, b, ...others, ...wrong]);
    expect(trend?.points.map(({ number }) => number)).toEqual([90.5, 100]);
    expect(trend?.unit).toBe("mg/dL");
    // The table has what can't be drawn too.
    expect(trend?.results.map(({ value }) => value)).toEqual([
      ...["100", "90,5", "<5", "5.1", "80", "Negative"],
    ]);
  });

  it("is nothing with fewer than two", () => {
    const one = result("100", "2025-03-01");
    expect(trendOf(one, [one])).toBeNull();
    expect(trendOf(one, [one, result("5", "2024-01-01", { unit: "mmol/L" })])).toBeNull();
    expect(trendOf(one, [])).toBeNull();
  });

  it("goes by the code if both have one, and by the name if not", () => {
    const loinc = (code: string) => ({ codeSystem: "http://loinc.org", code });
    const a = result("1", "2025-01-01", loinc("2345-7"));
    const same = result("2", "2025-01-02", { ...loinc("2345-7"), name: "Glucose, serum" });
    const other = result("3", "2025-01-03", loinc("1558-6"));
    const typed = result("4", "2025-01-04");
    expect(numbers(a, [a, same, other, typed])).toEqual([1, 2, 4]);
  });

  it("shows a sensitive one only on the page of a sensitive one", () => {
    const [a, b] = [result("1", "2025-01-01"), result("2", "2025-01-02")];
    const hidden = result("3", "2025-01-03", { sensitivity: "sensitive" });
    expect(numbers(a, [a, b, hidden])).toEqual([1, 2]);
    expect(numbers(hidden, [a, b, hidden])).toEqual([1, 2, 3]);
  });
});

describe("labScaleOf", () => {
  it.each([
    [[180.5, 200], [160, 180, 200, 220], 0],
    [[4.1, 4.2], [3.5, 4, 4.5, 5], 1],
    [[0, 0], [0, 0.5], 1],
    [[-3, 2], [-4, -2, 0, 2], 0],
    [[0.01, 0.02], [0.01, 0.015, 0.02], 3],
  ])("draws lines for %j", (numbers, ticks, digits) => {
    expect(labScaleOf(numbers)).toEqual({ ticks, digits });
  });

  it.each([[[1e-12, 3e-12]], [[999999999999999, 1]], [[5, 5]], [[-0.7, -0.7]], [[0, 1e9]]])(
    "has %j between its lines, which are few and all as far apart",
    (numbers) => {
      const { ticks } = labScaleOf(numbers);
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.length).toBeLessThan(8);
      expect(ticks[0]).toBeLessThanOrEqual(Math.min(...numbers));
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...numbers));
      const [first = 0, second = 0] = ticks;
      ticks.forEach((tick, i) => expect(tick).toBeCloseTo(first + i * (second - first), 14));
    },
  );
});
