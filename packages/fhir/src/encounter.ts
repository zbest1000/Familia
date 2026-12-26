import { buildPeriod, fromVisitTime, periodEnd, toVisitTime } from "./dates.js";
import { reviewWords } from "./doubt.js";
import {
  UNKNOWN_CODING,
  assertResourceType,
  clean,
  cleanText,
  conceptText,
  fromCode,
  fromCodedConcept,
  fromMeta,
  fromNotes,
  joinTexts,
  patientReference,
  textConcept,
  toCode,
  toCodedConcept,
  toMeta,
  toNotes,
} from "./elements.js";
import { REBUILD_REF, findLosses } from "./losses.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { Encounter } from "@familia/domain";
import type { Coding, Encounter as FhirEncounter } from "fhir/r4";

export type EncounterInput = RecordInput<Encounter>;

const ACT_CODE = "http://terminology.hl7.org/CodeSystem/v3-ActCode";

// Encounter has no notes in R4. This is HL7's own extension for them.
const NOTE_EXTENSION = "http://hl7.org/fhir/StructureDefinition/note";

const STATUS_CODE: Record<Encounter["status"], FhirEncounter["status"]> = {
  planned: "planned",
  arrived: "arrived",
  triaged: "triaged",
  in_progress: "in-progress",
  on_leave: "onleave",
  finished: "finished",
  cancelled: "cancelled",
  entered_in_error: "entered-in-error",
  unknown: "unknown",
};

const STATUS_FROM_CODE: Record<string, Encounter["status"]> = {
  planned: "planned",
  arrived: "arrived",
  triaged: "triaged",
  "in-progress": "in_progress",
  onleave: "on_leave",
  finished: "finished",
  cancelled: "cancelled",
  "entered-in-error": "entered_in_error",
  unknown: "unknown",
};

const SETTING_CODING: Record<Encounter["setting"], Coding> = {
  clinic: { system: ACT_CODE, code: "AMB", display: "ambulatory" },
  emergency: { system: ACT_CODE, code: "EMER", display: "emergency" },
  hospital: { system: ACT_CODE, code: "IMP", display: "inpatient encounter" },
  virtual: { system: ACT_CODE, code: "VR", display: "virtual" },
  unknown: UNKNOWN_CODING,
};

// HL7 defines ACUTE and NONAC as the two kinds of inpatient stay.
const SETTING_FROM_CODE: Record<string, Encounter["setting"]> = {
  AMB: "clinic",
  EMER: "emergency",
  IMP: "hospital",
  ACUTE: "hospital",
  NONAC: "hospital",
  VR: "virtual",
};

const TYPE_TEXT: Record<Encounter["type"], string> = {
  primary_care: "Primary care",
  specialist: "Specialist",
  urgent_care: "Urgent care",
  emergency: "Emergency",
  telehealth: "Telehealth",
  hospital_admission: "Hospital admission",
  dental: "Dental",
  vision: "Vision",
  psychiatric: "Psychiatric",
  therapy: "Therapy",
  other: "Other",
};

const TYPE_FROM_TEXT = Object.fromEntries(
  Object.entries(TYPE_TEXT).map(([type, text]) => [text, type]),
) as Record<string, Encounter["type"]>;

export function toFhirEncounter(record: Encounter, ref: PatientRef): FhirEncounter {
  return clean({ ...build(record, ref), id: record.id });
}

function build(input: EncounterInput, ref: PatientRef): FhirEncounter {
  const provider = cleanText(input.providerName);
  const location = cleanText(input.location);
  const typeText = toCode(TYPE_TEXT, input.type, "Encounter.type");
  // "Other" would sit beside a code that says exactly what the visit was.
  const isTypeInCode = input.type === "other" && cleanText(input.code) !== undefined;

  return clean<FhirEncounter>({
    resourceType: "Encounter",
    meta: toMeta(input.sensitivity, ref.region, "us-core-encounter"),
    extension: toNotes(input.notes).map((note) => ({ url: NOTE_EXTENSION, valueAnnotation: note })),
    status: toCode(STATUS_CODE, input.status, "Encounter.status"),
    class: toCode(SETTING_CODING, input.setting, "Encounter.setting"),
    type: [toCodedConcept({ ...input, name: isTypeInCode ? "" : typeText })],
    subject: patientReference(ref),
    participant: provider ? [{ individual: { display: provider } }] : undefined,
    period: buildPeriod(
      fromVisitTime(input.startTime, input.startTimePrecision),
      fromVisitTime(input.endTime, input.endTimePrecision),
    ),
    reasonCode: [textConcept(input.reason) ?? {}],
    location: location ? [{ location: { display: location } }] : undefined,
    serviceProvider: { display: cleanText(input.facilityName) },
  });
}

export function fromFhirEncounter(resource: FhirEncounter): Imported<EncounterInput> {
  assertResourceType(resource, "Encounter");
  const { name: typeText, ...standardCode } = fromCodedConcept(resource.type?.[0]);
  const start = toVisitTime(resource.period?.start);
  const end = toVisitTime(periodEnd(resource.period));
  const notes = (resource.extension ?? [])
    .filter((e) => e.url === NOTE_EXTENSION)
    .flatMap((e) => e.valueAnnotation ?? []);
  const reasons = resource.reasonCode?.map(conceptText) ?? [];
  const setting = resource.class?.system === ACT_CODE ? resource.class.code : undefined;

  const input: EncounterInput = {
    type: fromCode(TYPE_FROM_TEXT, typeText) ?? "other",
    ...standardCode,
    status: fromCode(STATUS_FROM_CODE, resource.status) ?? "unknown",
    setting: fromCode(SETTING_FROM_CODE, setting) ?? "unknown",
    providerName: cleanText(resource.participant?.[0]?.individual?.display) ?? null,
    facilityName: cleanText(resource.serviceProvider?.display) ?? null,
    location: cleanText(resource.location?.[0]?.location.display) ?? null,
    startTime: start.value,
    startTimePrecision: start.precision,
    endTime: end.value,
    endTimePrecision: end.precision,
    reason: joinTexts(reasons, "; "),
    sensitivity: fromMeta(resource.meta),
    notes: fromNotes(notes),
  };

  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF), {
    reasonCode: reasons,
    extension: notes.map((n) => n.text),
  });
  // A type that is not in our list is kept as "other" and its code, without its words.
  const keptType = Object.hasOwn(TYPE_FROM_TEXT, typeText) ? typeText : "";
  resource.type?.forEach((type, i) => reviewWords(losses, `Encounter.type[${i}]`, type, keptType));
  resource.reasonCode?.forEach((reason, i) =>
    reviewWords(losses, `Encounter.reasonCode[${i}]`, reason),
  );
  if (!typeText && !input.code) losses.push({ path: "Encounter.type", kind: "missing" });
  if (input.status === "entered_in_error") {
    losses.push({ path: "Encounter.status", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.subject?.reference ?? null, losses };
}
