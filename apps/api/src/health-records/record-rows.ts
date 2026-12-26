// Database rows as the records of @familia/domain, which is what the API returns.
//
// `fhirOriginal`, the imported FHIR resource, is never read here, so it cannot
// reach a response or a log.

import { Prisma } from "@prisma/client";

import { fromStoredDate } from "./stored-date";

import type { Condition, Medication, RecordSource, SensitivityTier } from "@familia/domain";

function selectAll<T extends object>(columns: T): { [K in keyof T]: true } {
  return Object.fromEntries(Object.keys(columns).map((name) => [name, true])) as {
    [K in keyof T]: true;
  };
}

const { fhirOriginal: _condition, ...conditionColumns } = Prisma.ConditionScalarFieldEnum;
const { fhirOriginal: _medication, ...medicationColumns } = Prisma.MedicationScalarFieldEnum;

export const CONDITION_SELECT = selectAll(conditionColumns);
export const MEDICATION_SELECT = selectAll(medicationColumns);

type ConditionRow = Prisma.ConditionGetPayload<{ select: typeof CONDITION_SELECT }>;
type MedicationRow = Prisma.MedicationGetPayload<{ select: typeof MEDICATION_SELECT }>;

type SharedRow = Pick<
  ConditionRow,
  "source" | "sensitivity" | "sourceUpdatedAt" | "createdAt" | "updatedAt"
>;

// The database holds these as text; only the API and the importer write them.
function sharedFields(row: SharedRow) {
  return {
    source: row.source as RecordSource,
    sensitivity: row.sensitivity as SensitivityTier,
    sourceUpdatedAt: row.sourceUpdatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCondition(row: ConditionRow): Condition {
  const { onsetDate, onsetDatePrecision, resolvedDate, resolvedDatePrecision, ...rest } = row;
  return {
    ...rest,
    ...sharedFields(row),
    status: row.status as Condition["status"],
    verificationStatus: row.verificationStatus as Condition["verificationStatus"],
    severity: row.severity as Condition["severity"],
    onset: fromStoredDate(onsetDate, onsetDatePrecision),
    resolved: fromStoredDate(resolvedDate, resolvedDatePrecision),
  };
}

export function toMedication(row: MedicationRow): Medication {
  const { startDatePrecision, stopDatePrecision, ...rest } = row;
  return {
    ...rest,
    ...sharedFields(row),
    status: row.status as Medication["status"],
    startDate: fromStoredDate(row.startDate, startDatePrecision),
    stopDate: fromStoredDate(row.stopDate, stopDatePrecision),
  };
}
