import { isCurrent, isUncheckedSource } from "@familia/domain";

import { toFhirAllergy } from "./allergy.js";
import { toFhirCheckIn } from "./check-in.js";
import { toFhirCondition } from "./condition.js";
import { fromTimestamp } from "./dates.js";
import { patientReference } from "./elements.js";
import { toFhirEncounter } from "./encounter.js";
import { toFhirFamilyHistory } from "./family-history.js";
import { toFhirHealthAnswers } from "./health-answers.js";
import { toFhirImmunization } from "./immunization.js";
import { toFhirLabReports, toFhirLabResult } from "./lab-result.js";
import { toFhirMeasurement } from "./measurement.js";
import { toFhirMedication } from "./medication.js";
import { toFhirPatient } from "./patient.js";

import type { Region } from "./elements.js";
import type { PatientInput } from "./patient.js";
import type {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  HealthAnswers,
  HealthProfile,
  Immunization,
  Measurement,
  LabResult,
  Medication,
} from "@familia/domain";
import type { Bundle, FhirResource } from "fhir/r4";

export type BundleInput = {
  /** The profile's id. A record of any other profile is refused. */
  patientId: string;
  /** Where the bundle is going: "us" follows US Core, "international" is plain R4. */
  region: Region;
  patient: PatientInput;
  conditions?: Condition[];
  medications?: Medication[];
  allergies?: Allergy[];
  immunizations?: Immunization[];
  encounters?: Encounter[];
  checkIns?: CheckIn[];
  measurements?: Measurement[];
  labResults?: LabResult[];
  /** As the API returns it. An answer that a record contradicts is left out. */
  healthProfile?: Pick<HealthProfile, "profileId" | "answers" | "familyHistory">;
  /** When the export was made. */
  timestamp?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Not one from a document or another system that nobody has said yet to be right. */
const isChecked = ({ source }: { source: string }) => !isUncheckedSource(source);

/**
 * The answers that can stand beside the records. "I have none" can't beside one, nor can no
 * answer to that question. Nor can "I have no conditions" beside "I have or had cancer", which
 * a doctor would count as one. A record that nobody has checked counts too, although it is not
 * exported: "no known allergies" is the more dangerous mistake.
 */
function withoutContradictions(input: BundleInput): HealthAnswers {
  const { noAllergies, noMedications, noConditions, familyHistoryNone, ...others } =
    input.healthProfile?.answers ?? {};
  const has = (records: Parameters<typeof isCurrent>[0][] = []) => records.some(isCurrent);
  const { hadCancer } = others;
  const isCancerKnown = hadCancer?.state === "answered" && hadCancer.value.had;
  // "I don't know" stands beside those that they know of: it is about the others.
  const isFamilyAnswerWrong =
    familyHistoryNone?.state === "answered" &&
    (input.healthProfile?.familyHistory ?? []).length > 0;
  return {
    ...others,
    ...(noAllergies && !has(input.allergies) && { noAllergies }),
    ...(noMedications && !has(input.medications) && { noMedications }),
    ...(noConditions && !has(input.conditions) && !isCancerKnown && { noConditions }),
    ...(familyHistoryNone && !isFamilyAnswerWrong && { familyHistoryNone }),
  };
}

export function toBundle(input: BundleInput): Bundle {
  const ref = { patientId: input.patientId, region: input.region };
  const { conditions = [], medications = [], allergies = [] } = input;
  const { immunizations = [], encounters = [], checkIns = [], healthProfile } = input;
  const { measurements = [] } = input;
  const labResults = (input.labResults ?? []).filter(isChecked);
  const familyHistory = healthProfile?.familyHistory ?? [];
  for (const record of [
    ...conditions,
    ...medications,
    ...allergies,
    ...immunizations,
    ...encounters,
    ...checkIns,
    ...measurements,
    ...(input.labResults ?? []),
    ...(healthProfile ? [healthProfile] : []),
    ...familyHistory,
  ]) {
    if (record.profileId !== input.patientId) {
      throw new Error("a record in the bundle belongs to another profile");
    }
  }

  const patientUrl = toFullUrl(input.patientId);
  const resources: FhirResource[] = [
    toFhirPatient(input.patient, ref),
    ...conditions.filter(isChecked).map((r) => toFhirCondition(r, ref)),
    ...medications.filter(isChecked).map((r) => toFhirMedication(r, ref)),
    ...allergies.filter(isChecked).map((r) => toFhirAllergy(r, ref)),
    ...immunizations.filter(isChecked).map((r) => toFhirImmunization(r, ref)),
    ...encounters.filter(isChecked).map((r) => toFhirEncounter(r, ref)),
    ...checkIns.map((r) => toFhirCheckIn(r, ref)),
    ...measurements.filter(isChecked).map((r) => toFhirMeasurement(r, ref)),
    ...toFhirHealthAnswers(withoutContradictions(input), ref),
    ...familyHistory.map((r) => toFhirFamilyHistory(r, ref)),
    ...labResults.map((r) => toFhirLabResult(r, ref)),
    ...toFhirLabReports(labResults, ref).map((report) => ({
      ...report,
      result: (report.result ?? []).map(({ reference }) => ({
        reference: toFullUrl(reference?.replace("Observation/", "")),
      })),
    })),
  ];

  // "Patient/123" resolves only against a server address. In a file, entries
  // are found by fullUrl, so references have to use that.
  const entry = resources.map((resource) => ({
    fullUrl: toFullUrl(resource.id),
    resource: replaceReference(resource, patientReference(ref).reference, patientUrl),
  }));
  if (new Set(entry.map((e) => e.fullUrl)).size !== entry.length) {
    throw new Error("two records in the bundle have the same id");
  }

  return {
    resourceType: "Bundle",
    type: "collection",
    ...(input.timestamp ? { timestamp: fromTimestamp(input.timestamp) } : {}),
    entry,
  };
}

function toFullUrl(id: string | undefined): string {
  const uuid = id?.toLowerCase() ?? "";
  if (!UUID.test(uuid)) throw new Error("record id is not a UUID");
  return `urn:uuid:${uuid}`;
}

function replaceReference<T>(value: T, from: string, to: string): T {
  if (Array.isArray(value)) return value.map((item) => replaceReference(item, from, to)) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === "reference" && item === from ? to : replaceReference(item, from, to),
    ]),
  ) as T;
}
