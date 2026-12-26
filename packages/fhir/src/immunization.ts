import { fromPartialDate, fromTimestamp, toPartialDate } from "./dates.js";
import { reviewWords } from "./doubt.js";
import {
  assertResourceType,
  clean,
  cleanText,
  fromCode,
  fromCodedConcept,
  fromMeta,
  fromNotes,
  patientReference,
  toCode,
  toCodedConcept,
  toMeta,
  toNotes,
  unknownValue,
} from "./elements.js";
import { REBUILD_REF, findLosses } from "./losses.js";
import { isUserReported } from "./record.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { Immunization } from "@familia/domain";
import type { Immunization as FhirImmunization } from "fhir/r4";

export type ImmunizationInput = RecordInput<Immunization>;

const STATUS_CODE: Record<Immunization["status"], FhirImmunization["status"] | undefined> = {
  completed: "completed",
  not_done: "not-done",
  entered_in_error: "entered-in-error",
  unknown: undefined,
};

const STATUS_FROM_CODE: Record<string, Immunization["status"]> = {
  completed: "completed",
  "not-done": "not_done",
  "entered-in-error": "entered_in_error",
};

const DATE_UNKNOWN = "unknown";

export function toFhirImmunization(record: Immunization, ref: PatientRef): FhirImmunization {
  return clean({
    ...build(record, ref),
    id: record.id,
    recorded: fromTimestamp(record.createdAt),
    // False: the details did not come from whoever gave the vaccine.
    primarySource: isUserReported(record.source) ? false : undefined,
  });
}

function build(input: ImmunizationInput, ref: PatientRef): FhirImmunization {
  const status = toCode(STATUS_CODE, input.status, "Immunization.status");
  const administeredAt = fromPartialDate(input.administeredAt);
  return clean({
    resourceType: "Immunization",
    meta: toMeta(input.sensitivity, ref.region, status ? "us-core-immunization" : undefined),
    // FHIR requires a status and has no code for "unknown", so say it is absent.
    // The published type does not allow for that.
    status: status as FhirImmunization["status"],
    _status: status ? undefined : unknownValue(),
    vaccineCode: toCodedConcept(input),
    patient: patientReference(ref),
    occurrenceDateTime: administeredAt,
    occurrenceString: administeredAt ? undefined : DATE_UNKNOWN,
    lotNumber: cleanText(input.lotNumber),
    note: toNotes(input.notes),
  });
}

export function fromFhirImmunization(resource: FhirImmunization): Imported<ImmunizationInput> {
  assertResourceType(resource, "Immunization");
  const input: ImmunizationInput = {
    ...fromCodedConcept(resource.vaccineCode),
    status: fromCode(STATUS_FROM_CODE, resource.status) ?? "unknown",
    administeredAt: toPartialDate(resource.occurrenceDateTime),
    lotNumber: cleanText(resource.lotNumber) ?? null,
    sensitivity: fromMeta(resource.meta),
    notes: fromNotes(resource.note),
  };

  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF), {
    vaccineCode: [input.name],
    note: resource.note?.map((n) => n.text),
  });
  reviewWords(losses, "Immunization.vaccineCode", resource.vaccineCode, input.name);
  if (!input.name) losses.push({ path: "Immunization.vaccineCode", kind: "missing" });
  if (input.status === "entered_in_error") {
    losses.push({ path: "Immunization.status", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.patient?.reference ?? null, losses };
}
