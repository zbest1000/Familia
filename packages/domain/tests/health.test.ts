import { describe, expect, it } from "vitest";

import { Allergy, Immunization, PartialDate, RECORD_LAYER } from "../src/index.js";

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
    { value: "around 2019", precision: "year" },
  ])("rejects %o", (date) => {
    expect(PartialDate.safeParse(date).success).toBe(false);
  });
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
  it("puts only check-ins and wearable samples in the daily journal", () => {
    const journal = Object.entries(RECORD_LAYER).filter(([, layer]) => layer === "daily_journal");
    expect(journal.map(([model]) => model)).toEqual(["CheckIn", "WearableSample"]);
  });
});
