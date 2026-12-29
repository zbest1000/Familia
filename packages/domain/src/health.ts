import {
  Iso8601,
  isUncheckedSource,
  PartialDate,
  RecordSource,
  SensitivityTier,
  Uuid,
} from "./common.js";
import { z } from "./zod.js";

// Slim shapes for the most-used health record categories.
// Full schemas live in apps/api/prisma/schema.prisma.

// Where an imported record came from. Empty for records typed in the app.
const importedFrom = {
  sourceSystem: z.string().nullable().optional(),
  sourceRecordId: z.string().nullable().optional(),
  sourceUpdatedAt: Iso8601.nullable().optional(),
  // The FHIR resource exactly as received. Never returned by list endpoints.
  fhirOriginal: z.record(z.string(), z.unknown()).nullable().optional(),
};

const standardCode = {
  // A URI, for example "http://snomed.info/sct".
  codeSystem: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
};

/** What a doctor has ruled out, or a source has withdrawn, is not something the person has. */
export function isDenied({ verificationStatus }: { verificationStatus: string }): boolean {
  return verificationStatus === "refuted" || verificationStatus === "entered_in_error";
}

/**
 * What counts as something that the person has or takes now, wherever that matters: in the
 * lists of the app and the doctor's summary, and for "I have none", which can't stand beside
 * it. A paused medicine and a condition in remission count: a doctor has to know of them. So
 * does a status that nobody stated. Whoever shows one of these says so beside it.
 *
 * The database decides by the same rule, in app.is_against_none().
 */
export function isCurrent(record: {
  status: string;
  verificationStatus?: string | undefined;
}): boolean {
  const { status, verificationStatus = "" } = record;
  const counts = ["active", "unknown", "paused", "in_remission"].includes(status);
  return counts && !isDenied({ verificationStatus });
}

export type RecordMark =
  | "fromClinician"
  | "notChecked"
  | "reportedByPatient"
  | "unconfirmed"
  | "provisional"
  | "differential"
  | "confirmationNotStated"
  | "statusNotStated";

/**
 * Whether it began as something that a doctor wrote through a visit share. We don't know who wrote
 * it, so nothing makes it verified: not that its person accepted it, and no status that it has.
 */
export const isFromClinician = ({ source }: { source: string }): boolean =>
  source === "clinician_reported";

/** What a reader must know about a record before relying on it. */
export function recordMarks(record: {
  source: string;
  status: string;
  /** Medicines and visits have none. */
  verificationStatus?: string | undefined;
}): RecordMark[] {
  const isStatusStated = record.status !== "unknown";
  return [...confirmationMarks(record), ...(isStatusStated ? [] : ["statusNotStated" as const])];
}

/** The same for a measurement, which has no status. One that they typed in needs no mark. */
export const measurementMarks = (measurement: { source: string }): RecordMark[] =>
  isFromClinician(measurement) ? ["fromClinician"] : [];

function confirmationMarks({
  source,
  verificationStatus,
}: Parameters<typeof recordMarks>[0]): RecordMark[] {
  if (isUncheckedSource(source)) return ["notChecked"];
  if (isFromClinician({ source })) return ["fromClinician"];
  if (verificationStatus === "confirmed") return [];
  if (source === "manual") return ["reportedByPatient"];
  switch (verificationStatus) {
    case undefined:
      return [];
    case "unconfirmed":
    case "provisional":
    case "differential":
      return [verificationStatus];
    default:
      return ["confirmationNotStated"];
  }
}

export const Condition = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  name: z.string(),
  codeSystem: z.string().nullable(),
  code: z.string().nullable(),
  status: z.enum(["active", "inactive", "resolved", "in_remission", "unknown"]),
  // "unconfirmed" is what a user reports; "unknown" is an import that did not say.
  verificationStatus: z
    .enum([
      "unconfirmed",
      "provisional",
      "differential",
      "confirmed",
      "refuted",
      "entered_in_error",
      "unknown",
    ])
    .default("unconfirmed"),
  onset: PartialDate,
  resolved: PartialDate,
  severity: z.enum(["mild", "moderate", "severe", "unknown"]).nullable(),
  source: RecordSource,
  sensitivity: SensitivityTier.default("standard"),
  notes: z.string().nullable(),
  ...importedFrom,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type Condition = z.infer<typeof Condition>;

export const Medication = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  name: z.string(),
  genericName: z.string().nullable(),
  ...standardCode,
  doseValue: z.number().nullable(),
  doseUnit: z.string().nullable(),
  doseText: z.string().nullable(),
  route: z.string().nullable(),
  frequencyText: z.string().nullable(),
  // "completed" ended as planned; "stopped" ended early, for good.
  status: z.enum(["active", "paused", "completed", "stopped", "unknown"]),
  startDate: PartialDate,
  stopDate: PartialDate,
  prescriber: z.string().nullable(),
  pharmacy: z.string().nullable(),
  reason: z.string().nullable(),
  source: RecordSource,
  sensitivity: SensitivityTier.default("standard"),
  notes: z.string().nullable(),
  ...importedFrom,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type Medication = z.infer<typeof Medication>;

export const Allergy = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  allergen: z.string(),
  ...standardCode,
  status: z.enum(["active", "inactive", "resolved", "unknown"]).default("active"),
  verificationStatus: z
    .enum(["unconfirmed", "confirmed", "refuted", "entered_in_error", "unknown"])
    .default("unconfirmed"),
  allergyType: z.enum(["drug", "food", "environment", "other"]),
  reaction: z.string().nullable(),
  // "unknown" is "not sure". Null is "not said".
  severity: z.enum(["mild", "moderate", "severe", "anaphylaxis", "unknown"]).nullable(),
  firstObserved: PartialDate,
  source: RecordSource,
  sensitivity: SensitivityTier.default("standard"),
  notes: z.string().nullable(),
  ...importedFrom,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type Allergy = z.infer<typeof Allergy>;

export const Immunization = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  name: z.string(),
  ...standardCode,
  status: z.enum(["completed", "not_done", "entered_in_error", "unknown"]).default("completed"),
  administeredAt: PartialDate,
  lotNumber: z.string().nullable(),
  notes: z.string().nullable(),
  source: RecordSource,
  sensitivity: SensitivityTier.default("standard"),
  ...importedFrom,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type Immunization = z.infer<typeof Immunization>;

// How much of a stored visit time is known.
// - time: the full timestamp with its offset, stored as given.
// - year, month, day: midnight UTC on the first day of that year, month or day,
//   so "2019-03" is 2019-03-01T00:00:00.000Z. Take the date as the user wrote
//   it; never convert a local midnight to UTC, which can change the day.
// The filled-in parts must not be shown or exported.
export const VisitTimePrecision = z.enum(["year", "month", "day", "time"]);
export type VisitTimePrecision = z.infer<typeof VisitTimePrecision>;

export const Encounter = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  type: z.enum([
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
  ]),
  ...standardCode,
  status: z
    .enum([
      "planned",
      "arrived",
      "triaged",
      "in_progress",
      "on_leave",
      "finished",
      "cancelled",
      "entered_in_error",
      "unknown",
    ])
    .default("finished"),
  setting: z.enum(["clinic", "emergency", "hospital", "virtual", "unknown"]).default("unknown"),
  providerName: z.string().nullable(),
  facilityName: z.string().nullable(),
  location: z.string().nullable().optional(),
  startTime: Iso8601.nullable(),
  startTimePrecision: VisitTimePrecision.default("time"),
  endTime: Iso8601.nullable(),
  endTimePrecision: VisitTimePrecision.default("time"),
  reason: z.string().nullable(),
  notes: z.string().nullable(),
  source: RecordSource,
  sensitivity: SensitivityTier.default("standard"),
  ...importedFrom,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type Encounter = z.infer<typeof Encounter>;

export const CheckIn = z.object({
  id: Uuid,
  userId: Uuid,
  profileId: Uuid,
  // How often they do it, if they said so. No screen asks.
  cadence: z.enum(["daily", "weekly", "monthly"]).nullable(),
  scoredAt: Iso8601,
  physical: z.int().min(1).max(10).nullable(),
  mental: z.int().min(1).max(10).nullable(),
  energy: z.int().min(1).max(10).nullable(),
  // 0 is "no pain", an answer. Null is "not answered".
  pain: z.int().min(0).max(10).nullable(),
  symptoms: z.array(z.string()),
  freeText: z.string().nullable(),
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type CheckIn = z.infer<typeof CheckIn>;
