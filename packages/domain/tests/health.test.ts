import { describe, expect, it } from "vitest";

import {
  Allergy,
  Condition,
  Immunization,
  Medication,
  PartialDate,
  RECORD_LAYER,
  SensitivityTier,
  isCurrent,
  isDenied,
  isPartialDateValue,
  isSensitive,
  measurementMarks,
  recordMarks,
} from "../src/index.js";

describe("PartialDate", () => {
  it.each([
    { value: "2019", precision: "year" },
    { value: "2019-06", precision: "month" },
    { value: "2020-02-29", precision: "day" },
    null,
  ])("accepts %o", (date) => {
    expect(PartialDate.parse(date)).toEqual(date);
  });

  it.each([
    { value: "2019", precision: "day" },
    { value: "2019-06-14", precision: "year" },
    { value: "2019-13", precision: "month" },
    { value: "2019-02-29", precision: "day" },
    { value: "0000", precision: "year" },
    { value: "0000-01-01", precision: "day" },
    { value: "2019-04-31", precision: "day" },
    { value: "2019-00", precision: "month" },
    { value: "2019-6", precision: "month" },
    { value: "2019-06-14T00:00:00Z", precision: "day" },
    { value: "2019\n", precision: "year" },
    { value: "-2019", precision: "year" },
    // JavaScript reads this as the year 12019.
    { value: "+012019-06", precision: "day" },
    { value: "٢٠١٩", precision: "year" },
    { value: "around 2019", precision: "year" },
    { value: "", precision: "year" },
  ])("rejects %o", (date) => {
    expect(PartialDate.safeParse(date).success).toBe(false);
  });

  it.each(["year", "month", "day"] as const)(
    "rejects an over-long %s by its length",
    (precision) => {
      const value = `2019-06-14${"0".repeat(1_000_000)}`;
      expect(isPartialDateValue(value, precision)).toBe(false);
      const { error } = PartialDate.safeParse({ value, precision });
      expect(error?.issues.map((issue) => issue.code)).toContain("too_big");
    },
  );
});

describe("record defaults", () => {
  const stored = {
    id: "10000000-0000-4000-8000-000000000001",
    userId: "10000000-0000-4000-8000-000000000002",
    profileId: "10000000-0000-4000-8000-000000000003",
    source: "manual",
    notes: null,
    createdAt: "2026-02-03T04:05:06.789Z",
    updatedAt: "2026-02-03T04:05:06.789Z",
  };

  it("treats a record without the new fields as reported by the user", () => {
    const allergy = Allergy.parse({
      ...stored,
      allergen: "Peanuts",
      allergyType: "food",
      reaction: null,
      severity: "unknown",
      firstObserved: null,
    });
    expect(allergy).toMatchObject({
      status: "active",
      verificationStatus: "unconfirmed",
      sensitivity: "standard",
    });

    const vaccine = { ...stored, name: "Flu shot", administeredAt: null, lotNumber: null };
    expect(Immunization.parse(vaccine).status).toBe("completed");
  });
});

describe("RECORD_LAYER", () => {
  it("puts only check-ins, wearable samples and dose marks in the daily journal", () => {
    const journal = Object.entries(RECORD_LAYER).filter(([, layer]) => layer === "daily_journal");
    expect(journal.map(([model]) => model)).toEqual(["CheckIn", "WearableSample", "DoseMark"]);
  });
});

it("counts everything as sensitive that is not marked as standard", () => {
  expect(SensitivityTier.options.filter((sensitivity) => isSensitive({ sensitivity }))).toEqual([
    "sensitive",
    "highly_sensitive",
  ]);
});

it("treats only a refuted or withdrawn record as denied", () => {
  const { options } = Condition.shape.verificationStatus.removeDefault();
  const denied = options.filter((verificationStatus) => isDenied({ verificationStatus }));
  expect(denied).toEqual(["refuted", "entered_in_error"]);
});

it("counts as current what is not over, also if it is paused or does not say", () => {
  const ofConditions = Condition.shape.status.options.filter((status) => isCurrent({ status }));
  expect(ofConditions).toEqual(["active", "in_remission", "unknown"]);
  const ofMedicines = Medication.shape.status.options.filter((status) => isCurrent({ status }));
  expect(ofMedicines).toEqual(["active", "paused", "unknown"]);
  expect(isCurrent({ status: "in_remission", verificationStatus: "entered_in_error" })).toBe(false);
  expect(isCurrent({ status: "active", verificationStatus: "refuted" })).toBe(false);
  expect(isCurrent({ status: "active", verificationStatus: "unconfirmed" })).toBe(true);
});

it.each([
  ["manual", "active", "unconfirmed", ["reportedByPatient"]],
  ["manual", "unknown", undefined, ["reportedByPatient", "statusNotStated"]],
  ["manual", "active", "confirmed", []],
  ["fhir_import", "active", "unconfirmed", ["unconfirmed"]],
  ["fhir_import", "active", "provisional", ["provisional"]],
  ["fhir_import", "active", "differential", ["differential"]],
  ["fhir_import", "active", "unknown", ["confirmationNotStated"]],
  ["fhir_import", "active", "confirmed", []],
  ["fhir_import", "unknown", undefined, ["statusNotStated"]],
  ["ocr_extracted_pending", "active", "unconfirmed", ["notChecked"]],
  ["ocr_extracted_pending", "active", undefined, ["notChecked"]],
  ["fhir_import_pending", "active", "confirmed", ["notChecked"]],
  ["ocr_extracted_reviewed", "active", undefined, []],
  // Nobody knows who wrote it, so it is never without the mark, whatever its status says.
  ["clinician_reported", "active", undefined, ["fromClinician"]],
  ["clinician_reported", "active", "unconfirmed", ["fromClinician"]],
  ["clinician_reported", "active", "confirmed", ["fromClinician"]],
  ["clinician_reported", "unknown", "unconfirmed", ["fromClinician", "statusNotStated"]],
] as const)("marks a record from %s, %s and %s", (source, status, verificationStatus, marks) => {
  expect(recordMarks({ source, status, verificationStatus })).toEqual(marks);
});

it("marks a measurement only if a clinician wrote it", () => {
  expect(measurementMarks({ source: "clinician_reported" })).toEqual(["fromClinician"]);
  for (const source of ["manual", "apple_health", "google_health_connect"]) {
    expect(measurementMarks({ source }), source).toEqual([]);
  }
});
