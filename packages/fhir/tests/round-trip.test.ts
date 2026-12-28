import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  fromFhirAllergy,
  fromFhirCheckIn,
  fromFhirCondition,
  fromFhirEncounter,
  fromFhirImmunization,
  fromFhirLabReport,
  fromFhirLabResult,
  fromFhirMedication,
  fromFhirPatient,
  toFhirAllergy,
  toFhirCheckIn,
  toFhirCondition,
  toFhirEncounter,
  toFhirImmunization,
  toFhirLabReports,
  toFhirLabResult,
  toFhirMedication,
  toFhirPatient,
  withReport,
} from "../src/index.js";

import * as fx from "./fixtures.js";
import { expectValidR4 } from "./schema.js";

import type { PatientInput } from "../src/index.js";
import type {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  Immunization,
  LabResult,
  Medication,
  PartialDate,
} from "@familia/domain";

const { entered, ref, recordOf } = fx;

// ─── Random records ───────────────────────────────────────────────────────

// Text FHIR can carry as typed. What happens to the rest is in mapping.test.ts.
const isPlain = (s: string) => /^[ \r\n\t\S]+$/.test(s) && !/(?![\r\n\t])\p{Cc}/u.test(s);
const text = fc
  .oneof(
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 30 }),
    fc.constantFrom(fx.TRICKY_NAME, "unknown", "Other", "a, b, c", "10 mg", "daily"),
  )
  .filter((s) => isPlain(s) && s.trim() !== "");
const maybeText = fc.option(text);
const maybeCode = fc.oneof(
  fc.record({
    codeSystem: fc.constantFrom("http://snomed.info/sct", "urn:oid:1.2.3", "ICD-10", null),
    code: fc.constantFrom("I10", "44054006", "a b"),
  }),
  fc.record({ codeSystem: fc.constantFrom("ICD-10", null), code: fc.constant(null) }),
);

const day = fc
  .date({ min: new Date("1900-01-01"), max: new Date("2100-12-31"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));
const partialDate: fc.Arbitrary<PartialDate> = fc.option(
  fc.oneof(
    day.map((d) => ({ value: d.slice(0, 4), precision: "year" as const })),
    day.map((d) => ({ value: d.slice(0, 7), precision: "month" as const })),
    day.map((d) => ({ value: d, precision: "day" as const })),
  ),
);
const visitTime = fc.oneof(
  fc.constant({ value: null, precision: "time" as const }),
  fc
    .date({ min: new Date("1900-01-01"), max: new Date("2100-12-31"), noInvalidDate: true })
    .map((d) => ({ value: d.toISOString(), precision: "time" as const })),
  day.map((d) => ({ value: `${d.slice(0, 4)}-01-01T00:00:00.000Z`, precision: "year" as const })),
  day.map((d) => ({
    value: `${d.slice(0, 7)}-01T00:00:00.000Z`,
    precision: "month" as const,
  })),
  day.map((d) => ({ value: `${d}T00:00:00.000Z`, precision: "day" as const })),
);
const sensitivity = fc.constantFrom(
  "standard" as const,
  "sensitive" as const,
  "highly_sensitive" as const,
);

const conditions: fc.Arbitrary<Condition> = fc
  .record({
    name: text,
    // An entered-in-error record cannot carry a status; see mapping.test.ts.
    status: fc.constantFrom(
      ...(["active", "inactive", "resolved", "in_remission", "unknown"] as const),
    ),
    verificationStatus: fc.constantFrom(
      ...([
        "unconfirmed",
        "provisional",
        "differential",
        "confirmed",
        "refuted",
        "unknown",
      ] as const),
    ),
    onset: partialDate,
    resolved: partialDate,
    severity: fc.option(fc.constantFrom(...(["mild", "moderate", "severe", "unknown"] as const))),
    sensitivity,
    notes: maybeText,
  })
  .chain((c) => maybeCode.map((code) => ({ ...fx.condition, ...c, ...code })));

const medications: fc.Arbitrary<Medication> = fc
  .record({
    name: text,
    genericName: maybeText,
    doseValue: fc.option(fc.double({ min: 0, max: 1e6, noNaN: true }).map((n) => n + 0)),
    doseUnit: maybeText,
    doseText: maybeText,
    route: maybeText,
    frequencyText: maybeText,
    status: fc.constantFrom(...(["active", "paused", "completed", "stopped", "unknown"] as const)),
    startDate: partialDate,
    stopDate: partialDate,
    prescriber: maybeText,
    pharmacy: maybeText,
    reason: maybeText,
    sensitivity,
    notes: maybeText,
  })
  .chain((m) => maybeCode.map((code) => ({ ...fx.medication, ...m, ...code })));

const allergies: fc.Arbitrary<Allergy> = fc
  .record({
    allergen: text,
    allergyType: fc.constantFrom(...(["drug", "food", "environment", "other"] as const)),
    status: fc.constantFrom(...(["active", "inactive", "resolved", "unknown"] as const)),
    verificationStatus: fc.constantFrom(
      ...(["unconfirmed", "confirmed", "refuted", "unknown"] as const),
    ),
    reaction: maybeText,
    severity: fc.option(
      fc.constantFrom(...(["mild", "moderate", "severe", "anaphylaxis", "unknown"] as const)),
    ),
    firstObserved: partialDate,
    sensitivity,
    notes: maybeText,
  })
  .chain((a) => maybeCode.map((code) => ({ ...fx.allergy, ...a, ...code })));

const immunizations: fc.Arbitrary<Immunization> = fc
  .record({
    name: text,
    status: fc.constantFrom(...(["completed", "not_done", "entered_in_error", "unknown"] as const)),
    administeredAt: partialDate,
    lotNumber: maybeText,
    sensitivity,
    notes: maybeText,
  })
  .chain((i) => maybeCode.map((code) => ({ ...fx.immunization, ...i, ...code })));

const labResults: fc.Arbitrary<LabResult> = fc
  .record({
    name: text,
    status: fc.constantFrom(
      ...(["registered", "preliminary", "final", "amended", "corrected", "cancelled"] as const),
      ...(["entered_in_error", "unknown"] as const),
    ),
    value: fc.option(
      fc.oneof(
        fc.constantFrom("6.70", "6,7", "<0.5", "≤ 3", "1,234", "-0", "007", "1:80", "0.0000001"),
        fc.double({ noNaN: true, noDefaultInfinity: true }).map(String),
        text,
      ),
    ),
    referenceRange: maybeText,
    flag: maybeText,
    takenOn: partialDate,
    performedBy: maybeText,
    sensitivity,
    notes: maybeText,
  })
  .chain((r) => maybeCode.map((code) => ({ ...fx.labResult, ...r, ...code })))
  // A unit without a value says nothing.
  .map((r) => (r.value === null ? { ...r, unit: null, unitCode: null } : r));

const encounters: fc.Arbitrary<Encounter> = fc
  .record({
    type: fc.constantFrom(
      ...([
        "primary_care",
        "specialist",
        "urgent_care",
        "emergency",
        "telehealth",
        "hospital_admission",
        "dental",
        "vision",
        "psychiatric",
        "therapy",
        "other",
      ] as const),
    ),
    status: fc.constantFrom(
      ...([
        "planned",
        "arrived",
        "triaged",
        "in_progress",
        "on_leave",
        "finished",
        "cancelled",
        "entered_in_error",
        "unknown",
      ] as const),
    ),
    setting: fc.constantFrom(
      ...(["clinic", "emergency", "hospital", "virtual", "unknown"] as const),
    ),
    providerName: maybeText,
    facilityName: maybeText,
    location: maybeText,
    start: visitTime,
    end: visitTime,
    reason: maybeText,
    sensitivity,
    notes: maybeText,
  })
  .chain(({ start, end, ...e }) =>
    maybeCode.map((code) => ({
      ...fx.encounter,
      ...e,
      ...code,
      startTime: start.value,
      startTimePrecision: start.precision,
      endTime: end.value,
      endTimePrecision: end.precision,
    })),
  );

const score = fc.option(fc.integer({ min: 1, max: 10 }));
const checkIns: fc.Arbitrary<CheckIn> = fc
  .record({
    cadence: fc.option(fc.constantFrom(...(["daily", "weekly", "monthly"] as const))),
    physical: score,
    mental: score,
    energy: score,
    pain: fc.option(fc.integer({ min: 0, max: 10 })),
    symptoms: fc.array(text, { maxLength: 4 }),
    freeText: maybeText,
  })
  .map((c) => ({ ...fx.checkIn, ...c }));

const patients: fc.Arbitrary<PatientInput> = fc
  .record({
    firstName: maybeText,
    lastName: maybeText,
    displayName: maybeText,
    dateOfBirth: fc.option(day),
    sexAtBirth: fc.option(
      fc.constantFrom(...(["female", "male", "intersex", "unknown", "prefer_not_to_say"] as const)),
    ),
    // Not answered, declined, or their own words.
    gender: fc.oneof(
      fc.constant({ genderIdentity: null, genderDeclined: false }),
      fc.constant({ genderIdentity: null, genderDeclined: true }),
      text.map((genderIdentity) => ({ genderIdentity, genderDeclined: false })),
    ),
    email: maybeText,
    phone: maybeText,
    primaryLanguage: fc.option(fc.constantFrom("en", "es-MX", "zh-Hant")),
    deceasedAt: fc.option(fc.oneof(day, fc.constantFrom("2019", "2020-05-06T07:08:09Z"))),
  })
  .map(({ gender, ...rest }) => ({ ...rest, ...gender }));

// ─── Round trips ──────────────────────────────────────────────────────────

function check<T>(records: fc.Arbitrary<T>, verify: (record: T) => void): void {
  fc.assert(fc.property(records, verify), { numRuns: 300 });
}

describe("everything the user entered survives export and import", () => {
  it("condition", () => {
    check(conditions, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirCondition(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirCondition(resource))).toEqual(entered(record));
      }
    });
  });

  it("medication", () => {
    check(medications, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirMedication(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirMedication(resource))).toEqual(entered(record));
      }
    });
  });

  it("allergy", () => {
    check(allergies, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirAllergy(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirAllergy(resource))).toEqual(entered(record));
      }
    });
  });

  it("immunization", () => {
    check(immunizations, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirImmunization(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirImmunization(resource))).toEqual(entered(record));
      }
    });
  });

  it("lab result, with its report", () => {
    check(labResults, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirLabResult(record, target);
        const [report, ...others] = toFhirLabReports([record], target);
        if (!report) throw new Error("no report");
        expect(others).toEqual([]);
        expectValidR4(resource);
        expectValidR4(report);
        const { losses, subjectReference: _, ...said } = fromFhirLabReport(report);
        expect(losses.filter(({ kind }) => kind !== "entered_in_error")).toEqual([]);
        const back = withReport(recordOf(fromFhirLabResult(resource)), said);
        expect(back).toEqual(entered(record));
      }
    });
  });

  it("encounter", () => {
    check(encounters, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirEncounter(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirEncounter(resource))).toEqual(entered(record));
      }
    });
  });

  it("check-in", () => {
    check(checkIns, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirCheckIn(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirCheckIn(resource))).toEqual(entered(record));
      }
    });
  });

  it("patient", () => {
    check(patients, (record) => {
      for (const target of [ref, fx.abroad]) {
        const resource = toFhirPatient(record, target);
        expectValidR4(resource);
        expect(recordOf(fromFhirPatient(resource))).toEqual(record);
      }
    });
  });
});

describe("our own export reports only app-set details as lost", () => {
  const paths = (losses: Array<{ path: string }>) => losses.map((l) => l.path);

  it.each([
    [
      "condition",
      () => fromFhirCondition(toFhirCondition(fx.condition, ref)),
      ["Condition.recordedDate"],
    ],
    [
      "medication",
      () => fromFhirMedication(toFhirMedication(fx.medication, ref)),
      ["MedicationStatement.contained[0].reportedBoolean", "MedicationStatement.informationSource"],
    ],
    [
      "allergy",
      () => fromFhirAllergy(toFhirAllergy(fx.allergy, ref)),
      ["AllergyIntolerance.recordedDate"],
    ],
    [
      "immunization",
      () => fromFhirImmunization(toFhirImmunization(fx.immunization, ref)),
      ["Immunization.recorded", "Immunization.primarySource"],
    ],
    ["encounter", () => fromFhirEncounter(toFhirEncounter(fx.encounter, ref)), []],
    ["check-in", () => fromFhirCheckIn(toFhirCheckIn(fx.checkIn, ref)), []],
    ["patient", () => fromFhirPatient(toFhirPatient(fx.patient, ref)), []],
  ])("%s", (_name, roundTrip, expected) => {
    expect(paths(roundTrip().losses)).toEqual(expected);
  });
});
