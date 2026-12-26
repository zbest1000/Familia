import { buildPeriod, fromPartialDate, periodEnd, toPartialDate } from "./dates.js";
import { disagree, reviewWords } from "./doubt.js";
import {
  assertResourceType,
  clean,
  cleanText,
  conceptText,
  fromCode,
  fromCodedConcept,
  fromMeta,
  fromNotes,
  inPlainWords,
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
  MedicationDispense,
  MedicationRequest,
  MedicationStatement,
  Reference,
} from "fhir/r4";

export type MedicationInput = RecordInput<Medication>;

const STATUS_CODE: Record<Medication["status"], MedicationStatement["status"]> = {
  active: "active",
  paused: "on-hold",
  completed: "completed",
  stopped: "stopped",
  unknown: "unknown",
};

// Planned and not taken have no equivalent here yet, so they
// become unknown and are reported as changed.
const STATUS_FROM_CODE: Record<string, Medication["status"]> = {
  active: "active",
  "on-hold": "paused",
  completed: "completed",
  stopped: "stopped",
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
  reviewNames(losses, resource, input.name);
  reviewPrescribedDoses(losses, resource);
  if (!input.name) losses.push({ path: "MedicationStatement.medication", kind: "missing" });
  if (resource.status === "entered-in-error") {
    losses.push({ path: "MedicationStatement.status", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.subject?.reference ?? null, losses };
}

function reviewNames(losses: MappingLoss[], resource: MedicationStatement, name: string): void {
  const type = "MedicationStatement";
  const review = (path: string, concept: CodeableConcept | undefined) =>
    reviewWords(losses, `${type}.${path}`, concept, name);
  const reviewDisplay = (path: string, reference: Reference | undefined) => {
    const display = cleanText(reference?.display);
    if (display && disagree(display, name)) {
      reportLoss(losses, `${type}.${path}.display`, "needs_review");
    }
  };

  review("medicationCodeableConcept", resource.medicationCodeableConcept);
  reviewDisplay("medicationReference", resource.medicationReference);
  const named = findContained(resource, [resource.medicationReference], "Medication");
  resource.contained?.forEach((r, i) => {
    if (r === named) review(`contained[${i}].code`, named.code);
    const order = r as MedicationRequest | MedicationDispense;
    review(`contained[${i}].medicationCodeableConcept`, order.medicationCodeableConcept);
    reviewDisplay(`contained[${i}].medicationReference`, order.medicationReference);
  });
  resource.reasonCode?.forEach((reason, i) =>
    reviewWords(losses, `${type}.reasonCode[${i}]`, reason),
  );
}

/**
 * Our record keeps the statement's dose and route. If a prescription inside says
 * anything else, or is the only one to say it, a person has to decide.
 */
function reviewPrescribedDoses(losses: MappingLoss[], resource: MedicationStatement): void {
  const dosages = resource.dosage ?? [];
  resource.contained?.forEach((r, i) => {
    const { dosageInstruction: instructions } = r as MedicationRequest | MedicationDispense;
    if (!instructions) return;
    const path = `MedicationStatement.contained[${i}].dosageInstruction`;
    if (instructions.some(hasDose) && !isSameDose(dosages, instructions)) {
      reportLoss(losses, path, "needs_review");
      dosages.forEach((d, j) => {
        if (!hasDose(d)) reportLoss(losses, `MedicationStatement.dosage[${j}]`, "needs_review");
      });
    }
    instructions.forEach(({ route }, j) => {
      if (!isSameRoute(dosages[0]?.route, route)) {
        reportLoss(losses, `${path}[${j}].route`, "needs_review");
      }
    });
  });
}

/** A text counts, because the user sees it. */
function hasDose({ text, doseAndRate }: Dosage): boolean {
  if (cleanText(text)) return true;
  return (doseAndRate ?? []).some(
    ({ doseQuantity, doseRange, rateQuantity, rateRange, rateRatio }) =>
      doseQuantity?.value !== undefined ||
      [doseRange, rateQuantity, rateRange, rateRatio].some((amount) => amount !== undefined),
  );
}

// Strict on purpose: when in doubt, the doses differ and a person is asked.
// Ranges and rates always need a review, so they are not compared.
function isSameDose(ours: Dosage[], theirs: Dosage[]): boolean {
  return (
    ours.length === theirs.length &&
    ours.every((dosage, i) => {
      const other = theirs.at(i);
      const amounts = amountsIn(other);
      const text = comparableText(other);
      return (
        (amounts === "" || amounts === amountsIn(dosage)) &&
        (text === "" || text === comparableText(dosage) || restatesAmount(text, dosage))
      );
    })
  );
}

function amountsIn(dosage: Dosage | undefined): string {
  const amounts = (dosage?.doseAndRate ?? []).flatMap(({ doseQuantity: q }) =>
    q ? [[q.value, q.comparator, q.unit ?? q.code, q.system, q.code]] : [],
  );
  return amounts.length > 0 ? JSON.stringify(amounts) : "";
}

// Punctuation stays: "1-2 tablets" is not "1/2 tablets".
function comparableText(dosage: Dosage | undefined): string {
  return (cleanText(dosage?.text) ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whether the text says the coded amount and nothing else: "10 mg" or "Take 10mg." */
function restatesAmount(text: string, dosage: Dosage): boolean {
  const amounts = dosage.doseAndRate ?? [];
  const quantity = amounts[0]?.doseQuantity;
  if (amounts.length !== 1 || quantity?.value === undefined || quantity.comparator) return false;
  const said = text
    .replace(/^take /, "")
    .replace(/\.$/, "")
    .replaceAll(" ", "");
  return [quantity.unit, quantity.code].some(
    (unit) => unit && said === `${quantity.value}${unit}`.toLowerCase().replaceAll(" ", ""),
  );
}

/** A prescription that gives no route says nothing against ours. */
function isSameRoute(ours: CodeableConcept | undefined, theirs: CodeableConcept | undefined) {
  if (!theirs) return true;
  const pairs = (ours?.coding ?? []).flatMap((a) =>
    (theirs.coding ?? []).filter((b) => a.code && a.system === b.system).map((b) => [a, b]),
  );
  // Codes from the same list decide. Otherwise the words must be the same.
  if (pairs.length > 0) return pairs.some(([a, b]) => a?.code === b?.code);
  return inPlainWords(conceptText(ours) ?? "") === inPlainWords(conceptText(theirs) ?? "");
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
