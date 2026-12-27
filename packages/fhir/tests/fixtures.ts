import type { PatientInput } from "../src/index.js";
import type {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  Immunization,
  Medication,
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
