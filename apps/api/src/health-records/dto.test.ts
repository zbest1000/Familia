import { describe, expect, it } from "vitest";

import { NewConditionDto, NewMedicationDto, UpdateConditionDto, UpdateMedicationDto } from "./dto";

// Zod 4 fills in `.default()` values inside `.partial()` objects. If an update
// schema carried the "active" default, editing the notes of a stopped
// medication would silently mark it as active again.
describe("update schemas", () => {
  it.each([
    ["medication", UpdateMedicationDto],
    ["condition", UpdateConditionDto],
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
  it("default the status to active", () => {
    expect(NewMedicationDto.parse({ name: "Testamol" }).status).toBe("active");
    expect(NewConditionDto.parse({ name: "Testitis" }).status).toBe("active");
  });
});
