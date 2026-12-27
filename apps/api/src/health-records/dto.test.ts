import { describe, expect, it } from "vitest";

import {
  NewAllergyDto,
  NewConditionDto,
  NewImmunizationDto,
  NewMedicationDto,
  NewVisitDto,
  UpdateAllergyDto,
  UpdateConditionDto,
  UpdateImmunizationDto,
  UpdateMedicationDto,
  UpdateVisitDto,
} from "./dto";

// Zod 4 fills in `.default()` values inside `.partial()` objects. If an update
// schema carried the "active" default, editing the notes of a stopped
// medication would silently mark it as active again.
describe("update schemas", () => {
  it.each([
    ["medication", UpdateMedicationDto],
    ["condition", UpdateConditionDto],
    ["allergy", UpdateAllergyDto],
    ["vaccine", UpdateImmunizationDto],
    ["visit", UpdateVisitDto],
  ])("leave a %s field that was not sent out of the change", (_name, schema) => {
    expect(schema.parse({ notes: "Synthetic note" })).toEqual({ notes: "Synthetic note" });
    expect(schema.parse({})).toEqual({});
  });

  it("still accept a new status", () => {
    expect(UpdateMedicationDto.parse({ status: "completed" })).toEqual({ status: "completed" });
    expect(UpdateConditionDto.parse({ status: "resolved" })).toEqual({ status: "resolved" });
  });
});

describe("create schemas", () => {
  // Nobody else can say it.
  it.each([
    ["medication", NewMedicationDto, { name: "Testamol" }],
    ["condition", NewConditionDto, { name: "Testitis" }],
    ["allergy", NewAllergyDto, { allergen: "Testin", allergyType: "food" }],
    ["vaccine", NewImmunizationDto, { name: "Testvax" }],
    ["visit", NewVisitDto, { type: "other" }],
  ])("need the status of a %s", (_name, schema, record) => {
    expect(schema.safeParse(record).success).toBe(false);
    expect(schema.parse({ ...record, status: "unknown" })).toEqual({
      ...record,
      status: "unknown",
    });
  });
});
