import { describe, expect, it } from "vitest";

import { fromFhirPrescription } from "../src/index.js";

import type { MappingLoss } from "../src/index.js";
import type { MedicationRequest } from "fhir/r4";

const order: MedicationRequest = {
  resourceType: "MedicationRequest",
  id: "rx-1",
  status: "active",
  intent: "order",
  medicationCodeableConcept: {
    coding: [{ system: "http://www.nlm.nih.gov/research/umls/rxnorm", code: "197361" }],
    text: "Amlodipine 5 mg tablet",
  },
  subject: { reference: "Patient/p-1" },
};
const read = (changes: Partial<MedicationRequest> = {}) =>
  fromFhirPrescription({ ...order, ...changes });
const reviews = (losses: MappingLoss[]) =>
  losses.filter(({ kind }) => kind === "needs_review").map(({ path }) => path);

describe("a prescription read as a medicine", () => {
  it("keeps the name, dose, route, reason and who prescribed it", () => {
    const { losses, ...medicine } = read({
      requester: { display: "Dr. Test" },
      reasonCode: [{ text: "High blood pressure" }],
      note: [{ text: "With water" }],
      dosageInstruction: [
        {
          text: "5 mg",
          route: { text: "by mouth" },
          doseAndRate: [{ doseQuantity: { value: 5, unit: "mg" } }],
        },
      ],
    });
    expect(medicine).toMatchObject({
      name: "Amlodipine 5 mg tablet",
      code: "197361",
      status: "active",
      doseValue: 5,
      doseUnit: "mg",
      doseText: "5 mg",
      route: "by mouth",
      prescriber: "Dr. Test",
      reason: "High blood pressure",
      notes: "With water",
      subjectReference: "Patient/p-1",
    });
    expect(reviews(losses)).toEqual([]);
  });

  it("never takes the day of the prescription for the day the person started", () => {
    const { startDate, losses } = read({ authoredOn: "2024-05-01" });
    expect(startDate).toBeNull();
    expect(losses).toContainEqual({ path: "MedicationRequest.authoredOn", kind: "dropped" });
  });

  it.each([
    ["active", "active", false],
    ["on-hold", "paused", false],
    ["completed", "completed", false],
    ["stopped", "stopped", false],
    ["cancelled", "stopped", true],
    ["draft", "unknown", true],
    ["unknown", "unknown", false],
  ] as const)("reads the status %s as %s", (status, ours, asks) => {
    const medicine = read({ status });
    expect(medicine.status).toBe(ours);
    expect(reviews(medicine.losses)).toEqual(asks ? ["MedicationRequest.status"] : []);
  });

  it("reports one that was entered by mistake", () => {
    expect(read({ status: "entered-in-error" }).losses).toContainEqual({
      path: "MedicationRequest.status",
      kind: "entered_in_error",
    });
  });

  it.each([
    ["a plan", { intent: "plan" }, "intent"],
    ["one not to take", { doNotPerform: true }, "doNotPerform"],
    ["an unknown sign", { modifierExtension: [{ url: "urn:x", valueBoolean: true }] }, "modifier"],
    [
      "when to take it",
      { dosageInstruction: [{ text: "5 mg", asNeededBoolean: true }] },
      "dosageInstruction[0]",
    ],
  ] as const)("asks about %s", (_, changes, path) => {
    const found = reviews(read(changes as unknown as Partial<MedicationRequest>).losses);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`MedicationRequest.${path}`);
  });

  it("takes the name from the medicine that it points to", () => {
    const { medicationCodeableConcept: _, ...rest } = order;
    const pointing = { ...rest, medicationReference: { reference: "Medication/m-1" } };
    expect(fromFhirPrescription(pointing).name).toBe("");
    const found = fromFhirPrescription(pointing, {
      resourceType: "Medication",
      id: "m-1",
      code: { text: "Metformin" },
    });
    expect(found.name).toBe("Metformin");
    // The resource that came in stays as it was.
    expect(pointing.medicationReference.reference).toBe("Medication/m-1");
  });

  it("refuses anything else", () => {
    const wrong = { ...order, resourceType: "Condition" } as unknown as MedicationRequest;
    expect(() => fromFhirPrescription(wrong)).toThrow(TypeError);
  });
});
