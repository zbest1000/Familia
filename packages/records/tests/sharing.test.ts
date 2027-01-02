import { type SharedContents, type SharedRecords } from "@familia/domain";
import { describe, expect, it, vi } from "vitest";

import {
  cardInWords,
  inOneList,
  kindsInWords,
  known,
  notesInWords,
  plain,
  recordsInWords,
  symptomInWords,
} from "../src/index";

const DATES = { locale: "en-US", moment: (time: string) => `at ${time}` };
const inWords = (kind: string, ...records: object[]) =>
  recordsInWords({ kind, records, more: false } as unknown as SharedContents, DATES);
const BARE = { notes: null, marks: [], status: "active" };
const DOSE = { doseText: null, doseValue: null, doseUnit: null, route: null, frequency: null };

describe("what someone shares", () => {
  it("is one list, also on a phone, whose JavaScript has no Intl.ListFormat", () => {
    const names = ["Ben", "Mia", "Theo", "Lina"];
    const inBrowser = new Intl.ListFormat("en-GB", { type: "conjunction" });
    const phone = vi.spyOn(Intl, "ListFormat").mockImplementation(() => {
      throw new TypeError("not on a phone");
    });
    const said = [0, 1, 2, 3, 4].map((count) => inOneList(names.slice(0, count)));
    phone.mockRestore();
    expect(said).toEqual([
      "",
      "Ben",
      "Ben and Mia",
      "Ben, Mia and Theo",
      "Ben, Mia, Theo and Lina",
    ]);
    // As it was before, and as the website's own lists are.
    expect(said).toEqual([0, 1, 2, 3, 4].map((count) => inBrowser.format(names.slice(0, count))));
  });

  it("names the kinds, and says of which there are only single records", () => {
    expect(kindsInWords({ kinds: ["allergies", "visits"], someOf: ["lab_results"] })).toBe(
      "Allergies, Visits and Lab results (only those you chose one by one)",
    );
  });

  it("says whether notes go along, and with which if it is only some", () => {
    const sharing = { from: "family", kinds: ["allergies", "visits"], someOf: [] } as const;
    const notes = (...notesOf: ("allergies" | "visits")[]) =>
      notesInWords({ ...sharing, kinds: [...sharing.kinds], someOf: [], notesOf });
    expect(notes()).toBe("Without your notes.");
    expect(notes("allergies", "visits")).toBe("Your notes too.");
    expect(notes("visits")).toBe("Your notes only with: Visits.");
  });
});

describe("what the other person reads", () => {
  it("has as much of a date as is known", () => {
    expect(known("en-US", "2019")).toBe("2019");
    expect(known("en-US", "2019-06")).toBe("June 2019");
    expect(known("en-US", null)).toBeNull();
  });

  it("has each kind, and nothing of what is not known", () => {
    expect(
      inWords("conditions", { ...BARE, name: "Asthma", severity: "unknown", since: null }),
    ).toEqual([{ name: "Asthma", details: [], marks: [] }]);
    const medication = { ...BARE, ...DOSE, name: "Aspirin", status: "paused", reason: "Headache" };
    expect(
      inWords("medications", {
        ...medication,
        doseText: "10 mg",
        since: "2020",
        notes: "Mornings",
      }),
    ).toEqual([
      {
        name: "Aspirin",
        details: ["10 mg", "paused", "Since 2020", "Reason: Headache", "Note: Mornings"],
        marks: [],
      },
    ]);
    expect(inWords("vaccines", { ...BARE, name: "Flu", date: "2024-10" })[0]?.details).toEqual([
      "October 2024",
    ]);
    const sugar = {
      ...BARE,
      name: "Glucose",
      value: "5.1",
      unit: "mmol/L",
      flag: "H",
      panel: null,
    };
    const details = inWords("lab_results", { ...sugar, referenceRange: "4-6", date: null })[0];
    expect(details?.details[0]).toBe("5.1 mmol/L");
    expect(details?.details).toHaveLength(3);
  });

  it("puts what matters most first, and who added it last", () => {
    const marks = ["reportedByPatient", "unconfirmed"];
    const aspirin = { ...BARE, ...DOSE, name: "Aspirin", marks, since: null, reason: null };
    expect(inWords("medications", { ...aspirin, doseText: "10 mg", frequency: "Daily" })).toEqual([
      { name: "Aspirin", details: ["10 mg", "Daily"], marks: ["added by them", "unconfirmed"] },
    ]);
    const latex = { ...BARE, name: "Latex", marks, reaction: "Rash" };
    // Severe stands beside the name, as in someone's own list. What is not severe doesn't stand out.
    expect(
      inWords("allergies", { ...latex, severity: "severe" }, { ...latex, severity: "mild" }),
    ).toEqual([
      {
        ...{ name: "Latex", tag: "Severe", details: ["Reaction: Rash"] },
        marks: ["added by them", "unconfirmed"],
      },
      {
        ...{ name: "Latex", details: ["Reaction: Rash", "Mild"] },
        marks: ["added by them", "unconfirmed"],
      },
    ]);
  });

  it("has a measurement and a check-in as the person's own pages say them", () => {
    const pressure = { ...BARE, kind: "blood_pressure", value: 121, secondValue: 79, unit: "mmHg" };
    expect(inWords("measurements", { ...pressure, date: "2026-03-04" })[0]?.name).toMatch(
      /121.*79 mmHg/,
    );
    const answers = { physical: 7, mental: null, energy: null, pain: 0 };
    const [one] = inWords("check_ins", {
      ...{ ...answers, at: "2026-03-04", notes: null },
      symptoms: ["low mood", "Hiccups"],
    });
    expect(one?.name).toBe("at 2026-03-04");
    // 0 is an answer, and no answer is left out.
    expect(one?.details).toHaveLength(3);
    expect(one?.details[2]).toContain("Hiccups");
    expect(symptomInWords("Hiccups")).toBe("Hiccups");
  });

  it("has only the parts of the emergency card that have something in them", () => {
    const card = {
      ...{ allergies: [], conditions: [], bloodType: "O+" },
      medications: [{ ...BARE, ...DOSE, name: "Aspirin" }],
      contacts: [{ name: "Grace", relation: "Aunt", phone: "555 0100" }],
    } as unknown as SharedRecords["emergency_card"];
    expect(cardInWords(card).map(({ items }) => items)).toEqual([
      [{ name: "Aspirin", details: [], marks: [] }],
      [{ name: "O+", details: [], marks: [] }],
      [{ name: "Grace", details: ["Aunt", "555 0100"], marks: [] }],
    ]);
    expect(inWords("emergency_card", card)).toEqual([]);
  });

  it("has a number as it was typed", () => {
    expect([plain(70), plain(70.5), plain(70.123)]).toEqual(["70", "70.5", "70.12"]);
  });
});
