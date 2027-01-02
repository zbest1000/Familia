import { type DoctorNoteContent, type DoctorShareItem, DoctorShareSection } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  doctorSectionInWords,
  isShownToDoctor,
  itemKey,
  itemKindInWords,
  noteRowsOf,
  noteTextsOf,
} from "../src/index";

const read = (content: DoctorNoteContent) =>
  noteRowsOf(content, "en-GB").map(({ label, value }) => `${label}: ${value}`);

describe("what a doctor wrote", () => {
  it("has only the rows that were filled in", () => {
    expect(
      read({
        ...{ kind: "medication", name: "Ramipril", doseText: "5 mg", frequencyText: null },
        ...{ reason: null, notes: null },
      }),
    ).toEqual(["doctor.note.name: Ramipril", "field.dose: 5 mg"]);
    expect(read({ kind: "note", text: "Drink more." })).toEqual(["doctor.note.note: Drink more."]);
  });

  it("says a choice and a value in words", () => {
    const allergy = { kind: "allergy", allergen: "Latex", allergyType: "environment" } as const;
    expect(read({ ...allergy, severity: "unknown", reaction: null, notes: null }).at(-1)).toBe(
      "field.severity: Not sure",
    );
    expect(
      read({
        ...{ kind: "measurement", reading: { kind: "heart_rate", perMinute: 61 } },
        ...{ measuredOn: "2026-12-30", notes: null },
      }),
    ).toEqual([expect.stringContaining("61 beats a minute"), "doctor.note.when: 30 December 2026"]);
  });

  it("gives the word list for sensitive things every text", () => {
    const texts = noteTextsOf({ kind: "condition", name: "HIV", notes: "since 2020" });
    expect(texts).toEqual(expect.arrayContaining(["HIV", "since 2020"]));
  });
});

describe("what a doctor is shown", () => {
  const item = { kind: "labResult", id: "l1", section: "labResults", name: "HIV test" } as const;
  const one: DoctorShareItem = { ...item, details: [], notes: "" };
  it("has a sensitive item only if it was chosen, and its part too", () => {
    const key = itemKey(one);
    expect(isShownToDoctor(one, ["labResults"], [key])).toBe(true);
    expect(isShownToDoctor(one, ["labResults"], [])).toBe(false);
    expect(isShownToDoctor(one, ["visits"], [key])).toBe(false);
    expect(isShownToDoctor({ ...one, section: null }, [], [key])).toBe(true);
  });
  it("has words for every part and for what an item is", () => {
    for (const section of DoctorShareSection.options) {
      expect(doctorSectionInWords(section)).toMatch(/^[A-Z]/);
    }
    expect(itemKindInWords("labResult")).toBe("Lab result");
    expect(itemKindInWords("condition")).toBe("Condition");
  });
});
