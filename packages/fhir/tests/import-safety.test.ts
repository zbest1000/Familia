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

import type {
  AllergyIntolerance,
  CodeableConcept,
  Condition,
  Dosage,
  Encounter,
  MedicationRequest,
} from "fhir/r4";

const { ref } = fx;
const medication = toFhirMedication(fx.medication, ref);
const importDosages = (dosage: Dosage[]) => fromFhirMedication({ ...medication, dosage });

describe("repeated list items", () => {
  const tenMg: Dosage = { doseAndRate: [{ doseQuantity: { value: 10, unit: "mg" } }] };
  const dosageLosses = (dosage: Dosage[]) =>
    importDosages(dosage).losses.filter((l) => l.path.includes(".dosage"));

  it("reports the second of two identical dosages", () => {
    expect(dosageLosses([tenMg, tenMg])).toEqual([
      { path: "MedicationStatement.dosage[1]", kind: "needs_review" },
    ]);
  });

  it("reports a second dosage that is part of the first", () => {
    expect(dosageLosses([{ ...tenMg, route: { text: "by mouth" } }, tenMg])).toEqual([
      { path: "MedicationStatement.dosage[1]", kind: "needs_review" },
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
      kind: "needs_review",
    });
  });

  it("asks for a review of a second dose inside one dosage", () => {
    const doses = [10, 20].map((value) => ({ doseQuantity: { value, unit: "mg" } }));
    expect(dosageLosses([{ doseAndRate: doses }])).toEqual([
      { path: "MedicationStatement.dosage[0].doseAndRate[1]", kind: "needs_review" },
    ]);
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

  it.each(["not-taken", "intended"] as const)("flags the status %s", (status) => {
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

  it.each([
    ["proposal", "needs_review"],
    ["plan", "needs_review"],
    ["original-order", "changed"],
  ] as const)("reports the prescription intent %s as %s", (intent, kind) => {
    const [request, ...others] = medication.contained ?? [];
    const contained = [{ ...(request as MedicationRequest), intent }, ...others];
    expect(fromFhirMedication({ ...medication, contained }).losses).toContainEqual({
      path: "MedicationStatement.contained[0].intent",
      kind,
    });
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

describe("statuses in ordinary records", () => {
  const CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical";
  const reviewsOf = (imported: { losses: Array<{ path: string; kind: string }> }) =>
    imported.losses.filter((l) => l.kind === "needs_review").map((l) => l.path);

  // The shape of condition-duodenal-ulcer in US Core 6.1.0.
  const ulcer: Condition = {
    resourceType: "Condition",
    clinicalStatus: {
      coding: [{ system: CLINICAL, code: "active", display: "Active" }],
      text: "Active",
    },
    verificationStatus: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/condition-ver-status",
          code: "confirmed",
          display: "Confirmed",
        },
      ],
      text: "Confirmed",
    },
    code: {
      coding: [
        {
          system: "http://snomed.info/sct",
          version: "http://snomed.info/sct/731000124108",
          code: "51868009",
          display: "Ulcer of duodenum (disorder)",
        },
      ],
      text: "Active Duodenal Ulcer",
    },
    subject: { reference: "Patient/example" },
  };

  // The shape of allergyintolerance-example in FHIR R4.
  const cashew: AllergyIntolerance = {
    resourceType: "AllergyIntolerance",
    clinicalStatus: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical",
          code: "active",
          display: "Active",
        },
      ],
    },
    verificationStatus: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification",
          code: "confirmed",
          display: "Confirmed",
        },
      ],
    },
    type: "allergy",
    category: ["food"],
    criticality: "high",
    code: {
      coding: [{ system: "http://snomed.info/sct", code: "227493005", display: "Cashew nuts" }],
    },
    patient: { reference: "Patient/example" },
    onsetDateTime: "2004",
    reaction: [{ manifestation: [{ text: "Urticaria" }], onset: "2004", severity: "moderate" }],
  };

  it("need no review in the published US Core condition", () => {
    expect(reviewsOf(fromFhirCondition(ulcer))).toEqual([]);
  });

  it("need no review in the published R4 allergy", () => {
    expect(reviewsOf(fromFhirAllergy(cashew))).toEqual([]);
  });

  const withStatus = (clinicalStatus: CodeableConcept) =>
    reviewsOf(fromFhirCondition({ ...ulcer, clinicalStatus }));
  const active = { system: CLINICAL, code: "active" };

  it("need no review for a version, or for text that repeats the code", () => {
    expect(withStatus({ coding: [{ ...active, version: "4.0.1" }], text: "ACTIVE" })).toEqual([]);
  });

  it("need a review for words in another language, which nothing here can read", () => {
    const coding = [{ ...active, display: "Aktiv" }];
    expect(withStatus({ coding, text: "Aktiv" })).toEqual([
      "Condition.clinicalStatus.coding[0].display",
      "Condition.clinicalStatus.text",
    ]);
  });

  it("need a review when the text says something else", () => {
    const coding = [{ ...active, display: "Active" }];
    expect(withStatus({ coding, text: "Active, but ruled out by Dr. Example" })).toEqual([
      "Condition.clinicalStatus.text",
    ]);
  });

  it("need a review when the code changed, even if the text repeats it", () => {
    const coding = [{ system: CLINICAL, code: "relapse", display: "Relapse" }];
    expect(withStatus({ coding, text: "Relapse" })).toContain(
      "Condition.clinicalStatus.coding[0].code",
    );
  });

  it("need a review for a second code that disagrees", () => {
    const coding = [active, { system: CLINICAL, code: "resolved" }];
    expect(withStatus({ coding })).toEqual(["Condition.clinicalStatus.coding[1]"]);
  });

  it("need no review when they belong to a part of a visit", () => {
    const visit: Encounter = {
      ...toFhirEncounter(fx.encounter, ref),
      location: [{ location: { display: "Room 4" }, status: "completed" }],
      statusHistory: [{ status: "arrived", period: { start: "2025-03-04" } }],
    };
    const imported = fromFhirEncounter(visit);
    expect(reviewsOf(imported)).toEqual([]);
    expect(imported.losses).toEqual([
      { path: "Encounter.location[0].status", kind: "dropped" },
      { path: "Encounter.statusHistory", kind: "dropped" },
    ]);
  });
});

describe("a status whose words name another status", () => {
  // Codes and displays as published in FHIR R4.
  const listed = (names: Array<[string, string]>, system: string) => ({ names, system });
  const verification = [
    ["unconfirmed", "Unconfirmed"],
    ["confirmed", "Confirmed"],
    ["refuted", "Refuted"],
    ["entered-in-error", "Entered in Error"],
  ] as Array<[string, string]>;
  const importers = {
    Condition: (field: string, value: CodeableConcept) =>
      fromFhirCondition({ ...toFhirCondition(fx.condition, ref), [field]: value }),
    AllergyIntolerance: (field: string, value: CodeableConcept) =>
      fromFhirAllergy({ ...toFhirAllergy(fx.allergy, ref), [field]: value }),
  };
  const elements = [
    {
      type: "Condition",
      field: "clinicalStatus",
      // Recurrence and relapse are not kept, so they are always reviewed.
      kept: ["active", "inactive", "remission", "resolved"],
      ...listed(
        [
          ["active", "Active"],
          ["recurrence", "Recurrence"],
          ["relapse", "Relapse"],
          ["inactive", "Inactive"],
          ["remission", "Remission"],
          ["resolved", "Resolved"],
        ],
        "http://terminology.hl7.org/CodeSystem/condition-clinical",
      ),
    },
    {
      type: "Condition",
      field: "verificationStatus",
      kept: ["unconfirmed", "provisional", "differential", "confirmed", "refuted"],
      ...listed(
        [...verification, ["provisional", "Provisional"], ["differential", "Differential"]],
        "http://terminology.hl7.org/CodeSystem/condition-ver-status",
      ),
    },
    {
      type: "AllergyIntolerance",
      field: "clinicalStatus",
      kept: ["active", "inactive", "resolved"],
      ...listed(
        [
          ["active", "Active"],
          ["inactive", "Inactive"],
          ["resolved", "Resolved"],
        ],
        "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical",
      ),
    },
    {
      type: "AllergyIntolerance",
      field: "verificationStatus",
      kept: ["unconfirmed", "confirmed", "refuted"],
      ...listed(
        verification,
        "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification",
      ),
    },
  ] as const;

  const reviews = (type: keyof typeof importers, field: string, value: CodeableConcept) =>
    importers[type](field, value)
      .losses.filter((l) => l.kind === "needs_review" && l.path.startsWith(`${type}.${field}`))
      .map((l) => l.path.slice(`${type}.${field}.`.length));

  const pairs = elements.flatMap(({ type, field, system, names }) =>
    names.flatMap(([code]) =>
      names
        .filter(([other]) => other !== code)
        .map(([other, display]) => ({ type, field, system, code, other, display })),
    ),
  );

  it("covers every pair", () => {
    expect(pairs).toHaveLength(6 * 5 + 6 * 5 + 3 * 2 + 4 * 3);
  });

  it.each(pairs)(
    "$type $field $code beside the words $display needs a review",
    ({ type, field, system, code, other, display }) => {
      for (const words of [display, other, display.toUpperCase(), `Now ${display}`]) {
        const wrong = { system, code, display: words };
        const right = { system, code };
        expect(reviews(type, field, { coding: [wrong] })).not.toEqual([]);
        expect(reviews(type, field, { coding: [wrong], text: words })).not.toEqual([]);
        expect(reviews(type, field, { coding: [wrong], text: code })).not.toEqual([]);
        expect(reviews(type, field, { coding: [right], text: words })).not.toEqual([]);
      }
    },
  );

  const same = elements.flatMap(({ type, field, system, names, kept }) =>
    names
      .filter(([code]) => (kept as readonly string[]).includes(code))
      .map(([code, display]) => ({ type, field, system, code, display })),
  );
  it.each(same)(
    "$type $field $code needs none beside its own words",
    ({ type, field, system, code, display }) => {
      for (const words of [display, code, display.toUpperCase()]) {
        const coding = [{ system, code, display: words }];
        expect(reviews(type, field, { coding })).toEqual([]);
        expect(reviews(type, field, { coding, text: words })).toEqual([]);
        expect(reviews(type, field, { coding, text: display })).toEqual([]);
      }
    },
  );
});

describe("dose limits and warnings", () => {
  const dose: Dosage = {
    text: "1 tablet",
    doseAndRate: [{ doseQuantity: { value: 1, unit: "tablet" } }],
  };
  const four = { value: 4, unit: "tablet" };
  const limits: Array<[string, Dosage]> = [
    ["maxDosePerPeriod", { ...dose, maxDosePerPeriod: { numerator: four } }],
    ["maxDosePerAdministration", { ...dose, maxDosePerAdministration: four }],
    ["maxDosePerLifetime", { ...dose, maxDosePerLifetime: four }],
    ["additionalInstruction", { ...dose, additionalInstruction: [{ text: "Not with alcohol" }] }],
    ["patientInstruction", { ...dose, patientInstruction: "Stop if dizzy" }],
    ...(
      [
        ["rateQuantity", { rateQuantity: four }],
        ["rateRatio", { rateRatio: { numerator: four } }],
        ["rateRange", { rateRange: { high: four } }],
      ] as const
    ).map(([key, rate]): [string, Dosage] => [
      `doseAndRate[0].${key}`,
      { ...dose, doseAndRate: [{ ...dose.doseAndRate?.[0], ...rate }] },
    ]),
  ];

  it.each(limits)("asks for a review when %s is dropped", (path, dosage) => {
    const reviews = importDosages([dosage]).losses.filter((l) => l.kind === "needs_review");
    expect(reviews.map((l) => l.path)).toEqual([
      expect.stringContaining(`MedicationStatement.dosage[0].${path}`),
    ]);
  });

  it("asks for a review when only a dose range is given", () => {
    const { losses } = importDosages([{ text: "x", doseAndRate: [{ doseRange: { high: four } }] }]);
    expect(losses.map((l) => l.kind)).toContain("needs_review");
  });

  const prescription: MedicationRequest = {
    resourceType: "MedicationRequest",
    id: "rx",
    status: "active",
    intent: "order",
    subject: { reference: `Patient/${fx.PATIENT_ID}` },
    requester: { display: "Dr. Example" },
    dosageInstruction: [{ text: "Two tablets" }],
  };
  const statement = (basedOn: string, dosage?: Dosage[]) => {
    const { dosage: _dosage, contained: _contained, derivedFrom: _from, ...rest } = medication;
    return fromFhirMedication({
      ...rest,
      contained: [prescription],
      basedOn: [{ reference: basedOn }],
      ...(dosage && { dosage }),
    }).losses;
  };
  const instruction = {
    path: "MedicationStatement.contained[0].dosageInstruction",
    kind: "needs_review",
  };

  it("asks for a review when only the prescription has the dose", () => {
    expect(statement("#rx")).toContainEqual(instruction);
    expect(statement("#rx", [])).toContainEqual(instruction);
    // Also when nothing points to the prescription, so none of it was read.
    expect(statement("ServiceRequest/9")).toContainEqual(instruction);
  });

  it("does not when the statement has the same dose", () => {
    const same = [{ text: "Two tablets" }];
    expect(statement("#rx", same)).toContainEqual({ ...instruction, kind: "dropped" });
    expect(statement("#rx", [dose])).toContainEqual(instruction);
  });
});
