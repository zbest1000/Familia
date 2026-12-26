import { toFhirAllergy } from "./allergy.js";
import { toFhirCheckIn } from "./check-in.js";
import { toFhirCondition } from "./condition.js";
import { fromTimestamp } from "./dates.js";
import { patientReference } from "./elements.js";
import { toFhirEncounter } from "./encounter.js";
import { toFhirImmunization } from "./immunization.js";
import { toFhirMedication } from "./medication.js";
import { toFhirPatient } from "./patient.js";

import type { Region } from "./elements.js";
import type { PatientInput } from "./patient.js";
import type {
  Allergy,
  CheckIn,
  Condition,
  Encounter,
  Immunization,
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
  /** When the export was made. */
  timestamp?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function toBundle(input: BundleInput): Bundle {
  const ref = { patientId: input.patientId, region: input.region };
  const { conditions = [], medications = [], allergies = [] } = input;
  const { immunizations = [], encounters = [], checkIns = [] } = input;
  for (const record of [
    ...conditions,
    ...medications,
    ...allergies,
    ...immunizations,
    ...encounters,
    ...checkIns,
  ]) {
    if (record.profileId !== input.patientId) {
      throw new Error("a record in the bundle belongs to another profile");
    }
  }

  const patientUrl = toFullUrl(input.patientId);
  const resources: FhirResource[] = [
    toFhirPatient(input.patient, ref),
    ...conditions.map((r) => toFhirCondition(r, ref)),
    ...medications.map((r) => toFhirMedication(r, ref)),
    ...allergies.map((r) => toFhirAllergy(r, ref)),
    ...immunizations.map((r) => toFhirImmunization(r, ref)),
    ...encounters.map((r) => toFhirEncounter(r, ref)),
    ...checkIns.map((r) => toFhirCheckIn(r, ref)),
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
