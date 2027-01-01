import { t } from "@familia/copy";
import { describe, expect, it } from "vitest";

import {
  documentSwitch,
  fileOf,
  kindOf,
  marksOf,
  marksOfMeasurement,
  nameOf,
  NO_DOCUMENT,
  rowsOf,
  type SavedRecord,
  summaryOf,
  testValue,
} from "../src/index";

import type { StoredDocument } from "@familia/sdk";

const record = (some: object): SavedRecord =>
  ({
    ...{ id: "1", source: "manual", status: "active", sensitivity: "standard" },
    ...{ createdAt: "2026-01-02T10:00:00.000Z", updatedAt: "2026-01-02T10:00:00.000Z" },
    ...{ changedByUser: false },
    ...some,
  }) as SavedRecord;

describe("a record in words", () => {
  const ibuprofen = record({
    ...{ name: "Ibuprofen", doseValue: 200, doseUnit: "mg", frequencyText: "Twice a day" },
    startDate: { value: "2024-03", precision: "month" },
  });

  it("has its name, the most useful of the rest, and all that is known", () => {
    expect(nameOf("medications", ibuprofen)).toBe("Ibuprofen");
    expect(summaryOf("medications", ibuprofen, "en-GB")).toEqual(["200 mg", "Twice a day"]);
    expect(rowsOf("medications", ibuprofen, "en-GB").map(({ value }) => value)).toEqual([
      "Yes",
      "200 mg",
      "Twice a day",
      "March 2024",
    ]);
  });

  it("says what a source had said before the person changed it", () => {
    const changed = record({ ...ibuprofen, originalValues: { frequencyText: null } });
    const row = rowsOf("medications", changed, "en-GB").find(
      ({ value }) => value === "Twice a day",
    );
    expect(row?.original).toBeNull();
  });

  it("marks what is not certain", () => {
    expect(marksOf("medications", record({ status: "paused" }))).toEqual([
      "paused",
      "added by you",
    ]);
    expect(marksOf("vaccines", record({ status: "entered_in_error" }))).toEqual([
      "entered by mistake",
    ]);
  });

  it.each([
    ["conditions", "active"],
    ["medications", "active"],
    ["allergies", "active"],
    ["vaccines", "completed"],
    ["visits", "finished"],
    ["results", "final"],
  ] as const)(
    "says of %s that a clinician wrote it and that it is not verified",
    (kind, status) => {
      const written = record({ status, source: "clinician_reported", changedByUser: true });
      const said = ["written by a clinician, not verified", "changed by you"];
      expect(marksOf(kind, written)).toEqual(said);
      // Its own page says so where it says where the record is from.
      expect(marksOf(kind, written, { onItsPage: true })).toEqual(["changed by you"]);
      expect(t("en", "record.source.clinician_reported")).toBe(
        "Written by a clinician, not verified",
      );
    },
  );

  it("says the same of a measurement, and nothing of one that they typed in", () => {
    const of = (source: string, changedByUser = false) =>
      marksOfMeasurement({ source, changedByUser });
    expect(of("clinician_reported")).toEqual(["written by a clinician, not verified"]);
    expect(of("clinician_reported", true)).toHaveLength(2);
    expect(of("manual", true)).toEqual([]);
  });
});

describe("a document in words", () => {
  const stored = (some: object) => some as StoredDocument;

  it("says what file it is, and its kind only if they told us", () => {
    const pdf = stored({ sizeBytes: 1.2 * 1024 * 1024, contentType: "application/pdf" });
    expect(fileOf(pdf)).toBe("1.2 MB PDF");
    expect(fileOf(stored({ sizeBytes: 3, contentType: "image/png" }))).toBe("less than 1 KB image");
    expect(kindOf(stored({ kind: "generic_medical" }))).toBeNull();
    expect(kindOf(stored({ kind: "dental" }))).toBe("Dental");
  });

  it("one about mental health is always sensitive, and others by their title or file name", () => {
    expect(documentSwitch({ ...NO_DOCUMENT, kind: "mental_health" }).isFixed).toBe(true);
    expect(documentSwitch({ ...NO_DOCUMENT, file: { name: "HIV test.pdf" } }).suggested).toBe(true);
    // The title takes the place of the name.
    const titled = { ...NO_DOCUMENT, file: { name: "HIV test.pdf" }, title: "Blood" };
    expect(documentSwitch(titled).on).toBe(false);
  });
});

it("a result has its unit only if there is a number in it", () => {
  const unit = "mIU/L";
  expect(testValue({ value: "5.10", unit })).toBe("5.10 mIU/L");
  expect(testValue({ value: "About 5", unit })).toBe("About 5 mIU/L");
  expect(testValue({ value: "Not enough blood", unit })).toBe("Not enough blood");
  expect(testValue({ value: " ", unit })).toBeNull();
});
