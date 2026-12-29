import { describe, expect, it } from "vitest";

import {
  documentSwitch,
  fileOf,
  kindOf,
  marksOf,
  nameOf,
  NO_DOCUMENT,
  rowsOf,
  type SavedRecord,
  summaryOf,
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
