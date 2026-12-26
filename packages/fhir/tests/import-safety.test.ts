import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirCheckIn,
  fromFhirCondition,
  fromFhirEncounter,
  fromFhirImmunization,
  fromFhirMedication,
  fromFhirPatient,
  toFhirAllergy,
  toFhirCheckIn,
  toFhirCondition,
  toFhirEncounter,
  toFhirImmunization,
  toFhirMedication,
  toFhirPatient,
} from "../src/index.js";

import * as fx from "./fixtures.js";

import type { Dosage, MedicationRequest } from "fhir/r4";

const { ref } = fx;
const medication = toFhirMedication(fx.medication, ref);
const importDosages = (dosage: Dosage[]) => fromFhirMedication({ ...medication, dosage });

describe("repeated list items", () => {
  const tenMg: Dosage = { doseAndRate: [{ doseQuantity: { value: 10, unit: "mg" } }] };
  const dosageLosses = (dosage: Dosage[]) =>
    importDosages(dosage).losses.filter((l) => l.path.includes(".dosage"));

  it("reports the second of two identical dosages", () => {
    expect(dosageLosses([tenMg, tenMg])).toEqual([
      { path: "MedicationStatement.dosage[1]", kind: "dropped" },
    ]);
  });

  it("reports a second dosage that is part of the first", () => {
    expect(dosageLosses([{ ...tenMg, route: { text: "by mouth" } }, tenMg])).toEqual([
      { path: "MedicationStatement.dosage[1]", kind: "dropped" },
    ]);
  });

  it("does not hide a lost text because another field has the same words", () => {
    const imported = fromFhirMedication({
      ...medication,
      note: [{ text: "Once at night" }],
      dosage: [tenMg, { text: "Once at night" }],
    });
    expect(imported.losses).toContainEqual({
      path: "MedicationStatement.dosage[1]",
      kind: "dropped",
    });
  });

  it("does not report notes and reasons that were merged into one text", () => {
    const imported = fromFhirMedication({
      ...medication,
      note: [{ text: "One" }, { text: "Two" }, { text: "Two" }],
      reasonCode: [{ text: "Pain" }, { text: "Fever" }],
    });
    expect(imported).toMatchObject({ notes: "One\n\nTwo\n\nTwo", reason: "Pain; Fever" });
    const paths = imported.losses.map((l) => l.path);
    expect(paths.filter((p) => /note|reasonCode/.test(p))).toEqual([]);
  });
});

describe("text beside a data-absent-reason", () => {
  const absent = {
    system: "http://terminology.hl7.org/CodeSystem/data-absent-reason",
    code: "unknown",
    display: "Unknown",
  };

  it("keeps a described reaction whose code is unknown", () => {
    const manifestation = [{ coding: [absent], text: "Throat closed" }];
    const allergy = { ...toFhirAllergy(fx.allergy, ref), reaction: [{ manifestation }] };
    expect(fromFhirAllergy(allergy).reaction).toBe("Throat closed");
  });

  it("does not use the words of the data-absent-reason as a description", () => {
    const allergy = toFhirAllergy(fx.allergy, ref);
    const reaction = [{ manifestation: [{ coding: [absent] }] }];
    expect(fromFhirAllergy({ ...allergy, reaction }).reaction).toBeNull();
    expect(fromFhirAllergy({ ...allergy, code: { coding: [absent] } }).allergen).toBe("");
  });
});

describe("visit type", () => {
  it("does not add the text Other to a type known only by its code", () => {
    const code = { codeSystem: "http://snomed.info/sct", code: "185349003" };
    const record = { ...fx.encounter, type: "other", ...code } as const;
    const resource = toFhirEncounter(record, ref);
    expect(resource.type).toEqual([
      { coding: [{ system: "http://snomed.info/sct", code: "185349003" }] },
    ]);
    const imported = fromFhirEncounter(resource);
    expect(imported).toMatchObject({ type: "other", ...code });
    expect(imported.losses).toEqual([]);
  });
});

describe("narrative", () => {
  const div = '<div xmlns="http://www.w3.org/1999/xhtml">Also told to rest</div>';
  const condition = toFhirCondition(fx.condition, ref);

  it("is reported when it says more than the fields", () => {
    const imported = fromFhirCondition({ ...condition, text: { status: "additional", div } });
    expect(imported.losses).toContainEqual({ path: "Condition.text", kind: "needs_review" });
  });

  it("is not reported when it only repeats them", () => {
    const imported = fromFhirCondition({ ...condition, text: { status: "generated", div } });
    expect(imported.losses.map((l) => l.path)).not.toContain("Condition.text");
  });
});

describe("the prescription inside a medication", () => {
  it("is marked as reported only when the user gave it", () => {
    const requestOf = (source: typeof fx.medication.source) =>
      toFhirMedication({ ...fx.medication, source }, ref).contained?.[0] as MedicationRequest;
    expect(requestOf("manual").reportedBoolean).toBe(true);
    expect(requestOf("fhir_import")).not.toHaveProperty("reportedBoolean");
  });
});

describe("whose record it is", () => {
  const subject = { reference: "Patient/hospital-9" };

  it.each([
    ["condition", () => fromFhirCondition({ ...toFhirCondition(fx.condition, ref), subject })],
    ["medication", () => fromFhirMedication({ ...medication, subject })],
    ["allergy", () => fromFhirAllergy({ ...toFhirAllergy(fx.allergy, ref), patient: subject })],
    [
      "immunization",
      () => fromFhirImmunization({ ...toFhirImmunization(fx.immunization, ref), patient: subject }),
    ],
    ["encounter", () => fromFhirEncounter({ ...toFhirEncounter(fx.encounter, ref), subject })],
    ["check-in", () => fromFhirCheckIn({ ...toFhirCheckIn(fx.checkIn, ref), subject })],
    ["patient", () => fromFhirPatient({ ...toFhirPatient(fx.patient, ref), id: "hospital-9" })],
  ])("is returned for a %s", (_type, imported) => {
    expect(imported().subjectReference).toBe("Patient/hospital-9");
  });

  it("is null when the resource does not say", () => {
    const { subject: _subject, ...encounter } = toFhirEncounter(fx.encounter, ref);
    expect(fromFhirEncounter(encounter).subjectReference).toBeNull();
    const named = { ...encounter, subject: { display: "Zoë" } };
    expect(fromFhirEncounter(named).subjectReference).toBeNull();
  });

  it("flags a contained resource about someone else", () => {
    expect(fromFhirMedication({ ...medication, subject }).losses).toEqual(
      expect.arrayContaining([
        { path: "MedicationStatement.contained[0].subject", kind: "needs_review" },
        { path: "MedicationStatement.contained[1].subject", kind: "needs_review" },
      ]),
    );
  });
});

describe("elements that change what a record means", () => {
  const review = (path: string) => ({ path, kind: "needs_review" });
  const condition = toFhirCondition(fx.condition, ref);
  const extension = { url: "http://example.org/not-this-patient", valueBoolean: true };

  it("flags a modifier extension at any level", () => {
    expect(
      fromFhirCondition({ ...condition, modifierExtension: [extension] }).losses,
    ).toContainEqual(review("Condition.modifierExtension"));
    expect(importDosages([{ text: "x", modifierExtension: [extension] }]).losses).toContainEqual(
      review("MedicationStatement.dosage[0].modifierExtension"),
    );
  });

  it("flags rules it has not read", () => {
    const implicitRules = "http://example.org/rules";
    expect(fromFhirCondition({ ...condition, implicitRules }).losses).toContainEqual(
      review("Condition.implicitRules"),
    );
  });

  it("flags as-needed dosing and timing it could not keep", () => {
    const { losses } = importDosages([
      {
        text: "x",
        asNeededBoolean: true,
        timing: { code: { text: "daily" }, repeat: { boundsPeriod: { end: "2020" } } },
      },
    ]);
    expect(losses).toContainEqual(review("MedicationStatement.dosage[0].asNeededBoolean"));
    expect(losses).toContainEqual(review("MedicationStatement.dosage[0].timing.repeat"));
  });

  it("flags a whole dosage lost with such an element inside", () => {
    const { losses } = importDosages([{ text: "x" }, { text: "y", asNeededBoolean: true }]);
    expect(losses).toContainEqual(review("MedicationStatement.dosage[1]"));
  });

  it("flags a prescription not to take the medicine", () => {
    const [request, ...others] = medication.contained ?? [];
    const contained = [{ ...(request as MedicationRequest), doNotPerform: true }, ...others];
    expect(fromFhirMedication({ ...medication, contained }).losses).toContainEqual(
      review("MedicationStatement.contained[0].doNotPerform"),
    );
  });

  it.each(["not-taken", "stopped", "intended"] as const)("flags the status %s", (status) => {
    expect(fromFhirMedication({ ...medication, status }).losses).toContainEqual(
      review("MedicationStatement.status"),
    );
  });

  it("flags a cancelled prescription, but not one in use", () => {
    const [request, ...others] = medication.contained ?? [];
    const lossesFor = (status: MedicationRequest["status"]) => {
      const contained = [{ ...(request as MedicationRequest), status }, ...others];
      return fromFhirMedication({ ...medication, contained }).losses;
    };
    const path = "MedicationStatement.contained[0].status";
    expect(lossesFor("cancelled")).toContainEqual(review(path));
    expect(lossesFor("active")).toContainEqual({ path, kind: "changed" });
  });

  it("does not ask for a review of a flag that changes nothing", () => {
    const { losses } = importDosages([{ text: "x", asNeededBoolean: false }]);
    expect(losses).toContainEqual({
      path: "MedicationStatement.dosage[0].asNeededBoolean",
      kind: "dropped",
    });
  });

  it("flags a person recorded as dead without a date", () => {
    expect(
      fromFhirPatient({ ...toFhirPatient(fx.patient, ref), deceasedBoolean: true }).losses,
    ).toContainEqual(review("Patient.deceasedBoolean"));
  });
});
