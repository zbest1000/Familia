import { AnswerKey, NoValue, Organ } from "@familia/domain";

import type { PatientInput } from "../src/index.js";
import type {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  FamilyHistoryEntry,
  HealthAnswers,
  Immunization,
  Measurement,
  LabResult,
  Medication,
  Reading,
} from "@familia/domain";

// Synthetic people and records only.

export const PATIENT_ID = "0b8f4c1e-5a53-4a53-9d3c-1f2e3d4c5b6a";
export const ref = { patientId: PATIENT_ID, region: "us" } as const;
export const abroad = { patientId: PATIENT_ID, region: "international" } as const;

export const TRICKY_NAME = `Ménière’s "disease" 👩🏽‍⚕️ <b>高血圧</b> & ñ`;

const owner = {
  userId: "3f0d8a52-7c1b-4e0f-8b1a-9c8d7e6f5a4b",
  profileId: PATIENT_ID,
  source: "manual",
  sensitivity: "standard",
  createdAt: "2026-02-03T04:05:06.789Z",
  updatedAt: "2026-02-03T04:05:06.789Z",
} as const;

export const condition: Condition = {
  ...owner,
  id: "10000000-0000-4000-8000-000000000001",
  name: TRICKY_NAME,
  codeSystem: "http://hl7.org/fhir/sid/icd-10-cm",
  code: "I10",
  status: "resolved",
  verificationStatus: "unconfirmed",
  onset: { value: "2019", precision: "year" },
  resolved: { value: "2021-06", precision: "month" },
  severity: "moderate",
  sensitivity: "sensitive",
  notes: "First line\nSecond line",
};

export const medication: Medication = {
  ...owner,
  id: "10000000-0000-4000-8000-000000000002",
  name: "Examplol",
  genericName: "examplolol",
  codeSystem: null,
  code: null,
  doseValue: 0.5,
  doseUnit: "tablet",
  doseText: "half a tablet",
  route: "by mouth",
  frequencyText: "twice a day",
  status: "active",
  startDate: { value: "2020-02", precision: "month" },
  stopDate: null,
  prescriber: "Dr. Example",
  pharmacy: "Example Pharmacy",
  reason: "Blood pressure",
  notes: "Take with food",
};

export const allergy: Allergy = {
  ...owner,
  id: "10000000-0000-4000-8000-000000000003",
  allergen: "Peanuts",
  codeSystem: null,
  code: null,
  allergyType: "food",
  status: "active",
  verificationStatus: "unconfirmed",
  reaction: "Hives and swelling",
  severity: "anaphylaxis",
  firstObserved: { value: "1998-07-04", precision: "day" },
  notes: null,
};

export const immunization: Immunization = {
  ...owner,
  id: "10000000-0000-4000-8000-000000000004",
  name: "Flu shot",
  codeSystem: "http://hl7.org/fhir/sid/cvx",
  code: "88",
  status: "completed",
  administeredAt: { value: "2025-10", precision: "month" },
  lotNumber: "AB-123",
  notes: "Left arm",
};

export const encounter: Encounter = {
  ...owner,
  id: "10000000-0000-4000-8000-000000000005",
  type: "specialist",
  codeSystem: null,
  code: null,
  status: "finished",
  setting: "clinic",
  providerName: "Dr. Example",
  facilityName: "Example Clinic",
  location: "Room 4",
  startTime: "2025-03-04T09:30:00-05:00",
  startTimePrecision: "time",
  endTime: "2025-03-04T10:15:00-05:00",
  endTimePrecision: "time",
  reason: "Follow-up",
  notes: "Bring the blood pressure diary",
};

export const checkIn: CheckIn = {
  id: "10000000-0000-4000-8000-000000000006",
  userId: owner.userId,
  profileId: PATIENT_ID,
  cadence: "daily",
  scoredAt: "2026-01-02T08:00:00.000Z",
  physical: 6,
  mental: 7,
  energy: null,
  pain: 2,
  symptoms: ["headache", "low mood"],
  freeText: "Slept badly",
  createdAt: owner.createdAt,
  updatedAt: owner.createdAt,
};

export const ANSWERED_AT = "2026-01-02T08:00:00.000Z";
const said = <T>(value: T) => ({ state: "answered", value, at: ANSWERED_AT }) as const;
const measured = <T>(value: number, typed: T) => ({ ...said(value), typed });

/** Every answer in every state, and every detail of it: one in each. */
export const EVERY_ANSWER: HealthAnswers[] = [
  ...AnswerKey.exclude(["sexAtBirth"]).options.flatMap((key) =>
    NoValue.options.map((state) => ({ [key]: { state, at: ANSWERED_AT } }) as HealthAnswers),
  ),
  { organs: said([]) },
  { organs: said([...Organ.options]) },
  ...Organ.options.map((organ) => ({ organs: said([organ]) })),
  { heightCm: measured(177.8, { value: 70, unit: "in" as const }) },
  { heightCm: measured(180.5, { value: 180.5, unit: "cm" as const }) },
  { weightKg: measured(69.99, { value: 154.3, unit: "lb" as const }) },
  { weightKg: measured(70.25, { value: 70.25, unit: "kg" as const }) },
  { noAllergies: said(true as const) },
  { noMedications: said(true as const) },
  { noConditions: said(true as const) },
  { familyHistoryNone: said(true as const) },
  { smoking: said({ status: "never" as const }) },
  { smoking: said({ status: "current" as const }) },
  { smoking: said({ status: "current" as const, perDay: 10, years: 20 }) },
  ...NoValue.options.map((none) => ({
    smoking: said({ status: "former" as const, perDay: none, years: none, stopped: none }),
  })),
  ...(["2019", "2019-05", "2019-05-04"] as const).map((value, i) => ({
    smoking: said({
      status: "former" as const,
      stopped: { value, precision: (["year", "month", "day"] as const)[i] ?? "day" },
    }),
  })),
  // From an import: more decimals than anyone can type, and a day without a time.
  { heightCm: { ...measured(111.506, { value: 111.506, unit: "cm" as const }), at: "1999-07-02" } },
  {
    weightKg: {
      ...measured(70.123456, { value: 70.123456, unit: "kg" as const }),
      at: "1999-07-02",
    },
  },
  { smoking: { ...said({ status: "never" as const }), at: "1999-07-02" } },
  { noAllergies: { ...said(true as const), at: "1999-07-02" } },
  { noConditions: { ...said(true as const), at: "1999-07-02" } },
  { hadCancer: said({ had: false }) },
  { hadCancer: said({ had: true }) },
  { hadCancer: said({ had: true, which: ["Skin", TRICKY_NAME] }) },
  { riskGene: said({ has: false }) },
  { riskGene: said({ has: true }) },
  { riskGene: said({ has: true, which: { name: "BRCA1" } }) },
  // A name that is also our word for a state.
  ...NoValue.options.map((name) => ({ riskGene: said({ has: true, which: { name } }) })),
  ...NoValue.options.map((name) => ({ hadCancer: said({ had: true, which: [name] }) })),
  ...NoValue.options.flatMap((which) => [
    { hadCancer: said({ had: true, which }) },
    { riskGene: said({ has: true, which }) },
  ]),
];

export const relativeIllness: FamilyHistoryEntry = {
  id: "10000000-0000-4000-8000-000000000007",
  profileId: PATIENT_ID,
  relative: "mother",
  condition: "breast",
  ageAtDiagnosis: 48,
  createdAt: owner.createdAt,
  updatedAt: owner.updatedAt,
};

export const patient: PatientInput = {
  firstName: "Zoë",
  lastName: "O’Example",
  displayName: "Zoë 🌱",
  dateOfBirth: "1984-02-29",
  sexAtBirth: "intersex",
  genderIdentity: "non_binary",
  genderDeclined: false,
  email: "zoe@example.com",
  phone: "+1 555 0100",
  primaryLanguage: "en",
  deceasedAt: null,
};

/** What the user entered: the record without the fields the app sets. */
export function entered<T extends object>(record: T): Partial<T> {
  const appFields = ["id", "userId", "profileId", "source", "createdAt", "updatedAt"];
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => !appFields.includes(key)),
  ) as Partial<T>;
}

/** The imported record without the import's own findings. */
export function recordOf<T extends { losses: unknown; subjectReference: unknown }>(imported: T) {
  const { losses: _losses, subjectReference: _subject, ...input } = imported;
  return input;
}

export const weightOfDay: Measurement = {
  id: "10000000-0000-4000-8000-000000000009",
  profileId: PATIENT_ID,
  reading: { kind: "weight", typed: { value: 154.5, unit: "lb" } },
  measuredOn: "2026-02-03",
  notes: "First line\nSecond line",
  source: "manual",
  createdAt: owner.createdAt,
  updatedAt: owner.updatedAt,
};
const READINGS: Reading[] = [
  weightOfDay.reading,
  { kind: "weight", typed: { value: 70.25, unit: "kg" } },
  { kind: "blood_pressure", systolic: 121, diastolic: 79 },
  { kind: "heart_rate", perMinute: 61 },
];
/** One of each kind and unit, with and without a note. */
export const MEASUREMENTS: Measurement[] = READINGS.flatMap((reading) => [
  { ...weightOfDay, reading },
  { ...weightOfDay, reading, notes: null },
]);
export const labResult: LabResult = {
  ...owner,
  id: "10000000-0000-4000-8000-000000000008",
  name: "Cholesterol",
  codeSystem: "http://loinc.org",
  code: "2093-3",
  status: "final",
  value: "180.50",
  unit: "mg/dl",
  unitCode: "mg/dL",
  referenceRange: "125 to 200",
  flag: "*",
  takenOn: { value: "2025-03-04", precision: "day" },
  performedBy: "Example Lab",
  panel: "Lipid panel",
  panelCodeSystem: "http://loinc.org",
  panelCode: "57698-3",
  notes: "Fasting",
};
