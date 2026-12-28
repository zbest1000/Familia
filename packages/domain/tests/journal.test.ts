import { describe, expect, it } from "vitest";

import { countDays, daysBefore, summarizeCheckIns } from "../src/index.js";

type One = Parameters<typeof summarizeCheckIns>[0][number];
const on = (scoredAt: string, said: Partial<One> = {}): One => ({
  ...{ scoredAt, pain: null, mental: null, energy: null, physical: null },
  ...{ symptoms: [], freeText: null },
  ...said,
});
const utcDay = (moment: string) => moment.slice(0, 10);

describe("summarizeCheckIns", () => {
  it("counts days and quotes the lowest and the highest answer", () => {
    const found = summarizeCheckIns(
      [
        on("2026-12-01T08:00:00.000Z", { pain: 7, energy: 4 }),
        // Twice on one day is one day, and both answers count.
        on("2026-12-02T08:00:00.000Z", { pain: 2 }),
        on("2026-12-02T20:00:00.000Z", { pain: 5, freeText: "Slept badly" }),
        on("2026-12-03T08:00:00.000Z", { mental: 6 }),
      ],
      utcDay,
    );
    expect(found).toEqual({
      checkInDays: 3,
      noteDays: 1,
      questions: [
        { question: "pain", days: 2, lowest: 2, highest: 7 },
        { question: "mental", days: 1, lowest: 6, highest: 6 },
        { question: "energy", days: 1, lowest: 4, highest: 4 },
      ],
      symptoms: [],
    });
  });

  it("takes 0 for an answer, and no answer for none", () => {
    const { questions, checkInDays } = summarizeCheckIns(
      [on("2026-12-01T08:00:00.000Z", { pain: 0 }), on("2026-12-02T08:00:00.000Z")],
      utcDay,
    );
    expect(checkInDays).toBe(2);
    expect(questions).toEqual([{ question: "pain", days: 1, lowest: 0, highest: 0 }]);
  });

  it("counts the days of each symptom, the most first", () => {
    const { symptoms } = summarizeCheckIns(
      [
        on("2026-12-01T08:00:00.000Z", { symptoms: ["nausea", "headache"] }),
        on("2026-12-01T18:00:00.000Z", { symptoms: ["headache"] }),
        on("2026-12-02T08:00:00.000Z", { symptoms: ["headache", "anxious"] }),
      ],
      utcDay,
    );
    expect(symptoms).toEqual([
      { name: "headache", days: 2 },
      { name: "anxious", days: 1 },
      { name: "nausea", days: 1 },
    ]);
  });

  it("goes by the day where the person is", () => {
    const both = [on("2026-12-01T23:30:00.000Z"), on("2026-12-02T00:30:00.000Z")];
    expect(summarizeCheckIns(both, utcDay).checkInDays).toBe(2);
    expect(summarizeCheckIns(both, () => "2026-12-01").checkInDays).toBe(1);
  });

  it("says nothing about nothing, or about spaces", () => {
    const empty = { checkInDays: 0, noteDays: 0, questions: [], symptoms: [] };
    expect(summarizeCheckIns([], utcDay)).toEqual(empty);
    const spaces = [on("2026-12-01T08:00:00.000Z", { freeText: "  " })];
    expect(summarizeCheckIns(spaces, utcDay).noteDays).toBe(0);
  });
});

describe("days", () => {
  it("are counted with the first and the last, also where the clocks change", () => {
    expect(countDays("2026-12-28", "2026-12-28")).toBe(1);
    expect(countDays("2026-12-15", "2026-12-28")).toBe(14);
    expect(countDays("2026-03-01", "2026-03-31")).toBe(31);
    expect(countDays("2024-02-28", "2024-03-01")).toBe(3);
    expect(countDays("2026-12-28", "2026-12-27")).toBe(0);
  });

  it("go back over months and years", () => {
    expect(daysBefore("2027-01-05", 13)).toBe("2026-12-23");
    expect(daysBefore("2026-12-28", 0)).toBe("2026-12-28");
  });
});
