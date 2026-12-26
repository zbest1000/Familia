import { buildPeriod, fromPartialDate, periodEnd, toPartialDate } from "./dates.js";
import {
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
import { REBUILD_REF, findLosses, reportLoss } from "./losses.js";
import { isUserReported } from "./record.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { Medication } from "@familia/domain";
import type {
  CodeableConcept,
  Dosage,
  FhirResource,
  MedicationStatement,
  Reference,
} from "fhir/r4";

export type MedicationInput = RecordInput<Medication>;

const STATUS_CODE: Record<Medication["status"], MedicationStatement["status"]> = {
  active: "active",
  paused: "on-hold",
  completed: "completed",
  unknown: "unknown",
};

// Stopped early, planned and not taken have no equivalent here yet, so they
// become unknown and are reported as changed.
const STATUS_FROM_CODE: Record<string, Medication["status"]> = {
  active: "active",
  "on-hold": "paused",
  completed: "completed",
  unknown: "unknown",
};

export function toFhirMedication(record: Medication, ref: PatientRef): MedicationStatement {
  const isReported = isUserReported(record.source);
  return clean({
    ...build(record, ref, isReported),
    id: record.id,
    informationSource: isReported ? patientReference(ref) : undefined,
  });
}

function build(input: MedicationInput, ref: PatientRef, isReported = false): MedicationStatement {
  const subject = patientReference(ref);
  const medication = toCodedConcept(input);
  const genericName = cleanText(input.genericName);
  // A coding with only a display is the generic name of the same medicine.
  if (genericName) medication.coding = [...(medication.coding ?? []), { display: genericName }];

  // MedicationStatement has no prescriber or pharmacy. FHIR puts them on the
  // prescription and on the dispensing, carried inside this resource.
  const prescriber = cleanText(input.prescriber);
  const pharmacy = cleanText(input.pharmacy);
  const contained: FhirResource[] = [];
  if (prescriber) {
    contained.push({
      resourceType: "MedicationRequest",
      id: "prescription",
      status: "unknown",
      intent: "order",
      // The user told us about this prescription; we have not seen it.
      reportedBoolean: isReported || undefined,
      medicationCodeableConcept: toCodedConcept(input),
      subject,
      requester: { display: prescriber },
    });
  }
  if (pharmacy) {
    contained.push({
      resourceType: "MedicationDispense",
      id: "dispensing",
      status: "unknown",
      medicationCodeableConcept: toCodedConcept(input),
      subject,
      performer: [{ actor: { display: pharmacy } }],
    });
  }

  return clean<MedicationStatement>({
    resourceType: "MedicationStatement",
    meta: toMeta(input.sensitivity, ref.region),
    contained,
    basedOn: prescriber ? [{ reference: "#prescription" }] : undefined,
    status: toCode(STATUS_CODE, input.status, "Medication.status"),
    medicationCodeableConcept: medication,
    subject,
    effectivePeriod: buildPeriod(fromPartialDate(input.startDate), fromPartialDate(input.stopDate)),
    derivedFrom: pharmacy ? [{ reference: "#dispensing" }] : undefined,
    reasonCode: [textConcept(input.reason) ?? {}],
    note: toNotes(input.notes),
    dosage: [toDosage(input)],
  });
}

function toDosage(input: MedicationInput): Dosage {
  const route = cleanText(input.route);
  const frequency = cleanText(input.frequencyText);
  return {
    text: toDosageText(cleanText(input.doseText), [route, frequency]),
    timing: { code: textConcept(frequency) },
    route: textConcept(route),
    doseAndRate: [
      {
        doseQuantity: {
          value: input.doseValue ?? undefined,
          unit: cleanText(input.doseUnit),
        },
      },
    ],
  };
}

// FHIR expects the dosage text to say everything the coded parts say, so the
// route and frequency are added after the dose, and taken off again on import.
function dosageSuffix(parts: Array<string | null | undefined>): string {
  return parts
    .filter(Boolean)
    .map((part) => `, ${part}`)
    .join("");
}

function toDosageText(
  dose: string | undefined,
  parts: Array<string | undefined>,
): string | undefined {
  if (!dose) return undefined;
  const suffix = dosageSuffix(parts);
  const saysItAll = parts.every((part) => !part || dose.includes(part));
  return saysItAll && !(suffix && dose.endsWith(suffix)) ? dose : `${dose}${suffix}`;
}

function fromDosageText(text: string | undefined, parts: Array<string | null>): string | null {
  const suffix = dosageSuffix(parts);
  if (!text) return null;
  return suffix && text.endsWith(suffix) && text.length > suffix.length
    ? text.slice(0, -suffix.length)
    : text;
}

export function fromFhirMedication(resource: MedicationStatement): Imported<MedicationInput> {
  assertResourceType(resource, "MedicationStatement");
  const concept = readMedication(resource);
  const named = fromCodedConcept(concept);
  const genericName = concept?.coding?.find((c) => c.display && !c.code && !c.system)?.display;
  const dosage = resource.dosage?.[0];
  const quantity = dosage?.doseAndRate?.[0]?.doseQuantity;
  const route = conceptText(dosage?.route);
  const frequencyText = conceptText(dosage?.timing?.code);
  const reasons = resource.reasonCode?.map(conceptText) ?? [];

  const input: MedicationInput = {
    ...named,
    genericName: genericName ?? null,
    // "Less than 5 mg" is not a dose of 5 mg.
    doseValue: quantity?.comparator ? null : (quantity?.value ?? null),
    doseUnit: quantity?.unit ?? quantity?.code ?? null,
    doseText: fromDosageText(cleanText(dosage?.text), [route, frequencyText]),
    route,
    frequencyText,
    status: fromCode(STATUS_FROM_CODE, resource.status) ?? "unknown",
    startDate: toPartialDate(resource.effectivePeriod?.start),
    stopDate: toPartialDate(periodEnd(resource.effectivePeriod)),
    prescriber: readPrescriber(resource),
    pharmacy: readPharmacy(resource),
    reason: joinTexts(reasons, "; "),
    sensitivity: fromMeta(resource.meta),
    notes: fromNotes(resource.note),
  };

  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF), {
    medicationCodeableConcept: [input.name],
    medicationReference: [input.name],
    contained: [input.name],
    reasonCode: reasons,
    note: resource.note?.map((n) => n.text),
  });
  // Then the prescription is the only place that says how to take it.
  if (!resource.dosage?.length) {
    resource.contained?.forEach((r, i) => {
      if ("dosageInstruction" in r) {
        const path = `MedicationStatement.contained[${i}].dosageInstruction`;
        reportLoss(losses, path, "needs_review");
      }
    });
  }
  if (!input.name) losses.push({ path: "MedicationStatement.medication", kind: "missing" });
  if (resource.status === "entered-in-error") {
    losses.push({ path: "MedicationStatement.status", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.subject?.reference ?? null, losses };
}

function findContained<T extends FhirResource["resourceType"]>(
  resource: MedicationStatement,
  references: Array<Reference | undefined> | undefined,
  type: T,
): Extract<FhirResource, { resourceType: T }> | undefined {
  const ids = references?.map((r) => r?.reference).filter((r) => r?.startsWith("#")) ?? [];
  return resource.contained?.find(
    (r): r is Extract<FhirResource, { resourceType: T }> =>
      r.resourceType === type && ids.includes(`#${r.id}`),
  );
}

function readMedication(resource: MedicationStatement): CodeableConcept | undefined {
  if (resource.medicationCodeableConcept) return resource.medicationCodeableConcept;
  const reference = resource.medicationReference;
  return (
    findContained(resource, [reference], "Medication")?.code ?? textConcept(reference?.display)
  );
}

function readPrescriber(resource: MedicationStatement): string | null {
  const request = findContained(resource, resource.basedOn, "MedicationRequest");
  return cleanText(request?.requester?.display) ?? null;
}

function readPharmacy(resource: MedicationStatement): string | null {
  const dispense = findContained(resource, resource.derivedFrom, "MedicationDispense");
  return cleanText(dispense?.performer?.[0]?.actor.display) ?? null;
}
