// Most systems list medicines as prescriptions (MedicationRequest). Our record is what the
// person takes (MedicationStatement). So a prescription is read as the statement that it is
// closest to, and what a statement can't say is reported as lost.

import { assertResourceType, cleanText } from "./elements.js";
import { reportLoss } from "./losses.js";
import { fromFhirMedication } from "./medication.js";

import type { Imported, MappingLoss } from "./losses.js";
import type { MedicationInput } from "./medication.js";
import type { FhirResource, Medication, MedicationRequest, MedicationStatement } from "fhir/r4";

// Cancelled is over for good, like stopped, but it was maybe never taken: a person must look.
const STATUS: Partial<Record<string, MedicationStatement["status"]>> = {
  active: "active",
  "on-hold": "on-hold",
  completed: "completed",
  stopped: "stopped",
  cancelled: "stopped",
  "entered-in-error": "entered-in-error",
};
const ASKS_ABOUT_STATUS = new Set(["cancelled", "draft"]);

/** Read below, or by the mapper of statements. Whose it is, and its narrative, likewise. */
const HANDLED = new Set([
  ...["resourceType", "id", "meta", "text", "language", "implicitRules", "contained"],
  ...["extension", "modifierExtension", "status", "medicationCodeableConcept"],
  ...["medicationReference", "subject", "reasonCode", "note", "dosageInstruction"],
  ...["requester", "intent", "doNotPerform"],
]);

/**
 * `medication` is what `medicationReference` points to, if the importer has read it. The day a
 * prescription was written is not used as the day the person started.
 */
export function fromFhirPrescription(
  resource: MedicationRequest,
  medication?: Medication,
): Imported<MedicationInput> {
  assertResourceType(resource, "MedicationRequest");
  const { losses, ...input } = fromFhirMedication(toStatement(resource, medication));
  const type = "MedicationRequest";
  const all: MappingLoss[] = losses.map(({ path, kind }) => ({
    path: path
      .replace(/^MedicationStatement\.dosage\b/, `${type}.dosageInstruction`)
      .replace(/^MedicationStatement\b/, type),
    kind,
  }));

  const prescriber = cleanText(resource.requester?.display) ?? null;
  if (resource.requester && !prescriber) reportLoss(all, `${type}.requester`, "dropped");
  if (ASKS_ABOUT_STATUS.has(resource.status)) reportLoss(all, `${type}.status`, "needs_review");
  // A plan or a suggestion is not something that a person takes.
  if (!String(resource.intent).endsWith("order")) reportLoss(all, `${type}.intent`, "needs_review");
  if (resource.doNotPerform) reportLoss(all, `${type}.doNotPerform`, "needs_review");
  for (const key of Object.keys(resource)) {
    if (!HANDLED.has(key)) reportLoss(all, `${type}.${key}`, "dropped");
  }
  return { ...input, prescriber, losses: all };
}

function toStatement(
  resource: MedicationRequest,
  medication: Medication | undefined,
): MedicationStatement {
  const { id, meta, text, language, implicitRules, extension, modifierExtension } = resource;
  const { medicationCodeableConcept, medicationReference, subject } = resource;
  const { reasonCode, note, dosageInstruction: dosage } = resource;
  const READ = "read-medication";
  const contained: FhirResource[] = [
    ...((resource.contained ?? []) as FhirResource[]),
    ...(medication ? [{ ...medication, id: READ }] : []),
  ];
  const statement = {
    ...{ resourceType: "MedicationStatement", id, meta, text, language, implicitRules },
    ...{ extension, modifierExtension, medicationCodeableConcept, subject, reasonCode, note },
    dosage,
    contained: contained.length > 0 ? contained : undefined,
    status: STATUS[resource.status] ?? "unknown",
    medicationReference: medication
      ? { ...medicationReference, reference: `#${READ}` }
      : medicationReference,
  };
  return Object.fromEntries(
    Object.entries(statement).filter(([, value]) => value !== undefined),
  ) as unknown as MedicationStatement;
}
