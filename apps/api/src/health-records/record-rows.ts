// Database rows as the records of @familia/domain, which is what the API returns.
//
// `fhirOriginal`, the imported FHIR resource, is never read here, so it cannot
// reach a response or a log. `originalValues` is read only for one record at a
// time, and only `withOriginals` returns it. `sensitivityChosen` is only for
// scripts/mark-sensitive.ts, and `draftId` only for `saveNew`.

import { Prisma } from "@prisma/client";

import { fromStoredDate, fromStoredTime } from "./stored-date";

import type {
  Allergy,
  Condition,
  Encounter,
  Immunization,
  LabResult,
  Medication,
  RecordSource,
  SensitivityTier,
} from "@familia/domain";

/** What the API returns for a record: in a list, and after adding or changing it. */
export type Listed<T> = T & {
  /** The person changed it, and it did not come from them. */
  changedByUser: boolean;
};

function selectAll<T extends object>(columns: T): { [K in keyof T]: true } {
  return Object.fromEntries(Object.keys(columns).map((name) => [name, true])) as {
    [K in keyof T]: true;
  };
}

const {
  fhirOriginal: _condition,
  originalValues: _conditionValues,
  sensitivityChosen: _conditionChosen,
  draftId: _conditionDraft,
  ...conditionColumns
} = Prisma.ConditionScalarFieldEnum;
const {
  fhirOriginal: _medication,
  originalValues: _medicationValues,
  sensitivityChosen: _medicationChosen,
  draftId: _medicationDraft,
  ...medicationColumns
} = Prisma.MedicationScalarFieldEnum;
const {
  fhirOriginal: _allergy,
  originalValues: _allergyValues,
  sensitivityChosen: _allergyChosen,
  draftId: _allergyDraft,
  ...allergyColumns
} = Prisma.AllergyScalarFieldEnum;
const {
  fhirOriginal: _immunization,
  originalValues: _immunizationValues,
  sensitivityChosen: _immunizationChosen,
  draftId: _immunizationDraft,
  ...immunizationColumns
} = Prisma.ImmunizationScalarFieldEnum;
const {
  fhirOriginal: _encounter,
  originalValues: _encounterValues,
  sensitivityChosen: _encounterChosen,
  draftId: _encounterDraft,
  ...encounterColumns
} = Prisma.EncounterScalarFieldEnum;
const {
  fhirOriginal: _labResult,
  originalValues: _labResultValues,
  sensitivityChosen: _labResultChosen,
  draftId: _labResultDraft,
  ...labResultColumns
} = Prisma.LabResultScalarFieldEnum;

export const CONDITION_SELECT = selectAll(conditionColumns);
export const MEDICATION_SELECT = selectAll(medicationColumns);
export const ALLERGY_SELECT = selectAll(allergyColumns);
export const IMMUNIZATION_SELECT = selectAll(immunizationColumns);
export const ENCOUNTER_SELECT = selectAll(encounterColumns);
export const LAB_RESULT_SELECT = selectAll(labResultColumns);

/** To add to one of the above, for a record that is opened or changed. */
export const ORIGINALS = { originalValues: true } as const;

type ConditionRow = Prisma.ConditionGetPayload<{ select: typeof CONDITION_SELECT }>;
type MedicationRow = Prisma.MedicationGetPayload<{ select: typeof MEDICATION_SELECT }>;
type AllergyRow = Prisma.AllergyGetPayload<{ select: typeof ALLERGY_SELECT }>;
type ImmunizationRow = Prisma.ImmunizationGetPayload<{ select: typeof IMMUNIZATION_SELECT }>;
type EncounterRow = Prisma.EncounterGetPayload<{ select: typeof ENCOUNTER_SELECT }>;
type LabResultRow = Prisma.LabResultGetPayload<{ select: typeof LAB_RESULT_SELECT }>;

type SharedRow = Pick<
  ConditionRow,
  "source" | "sensitivity" | "sourceUpdatedAt" | "createdAt" | "updatedAt" | "changedByUserAt"
>;

/**
 * A row without the columns that the API doesn't return. The database holds the source and
 * the sensitivity as text; only the API and the importer write them.
 */
function sharedFields<R extends SharedRow>(row: R) {
  const { changedByUserAt, originalValues: _, ...rest } = row as R & { originalValues?: unknown };
  return {
    ...rest,
    source: row.source as RecordSource,
    sensitivity: row.sensitivity as SensitivityTier,
    sourceUpdatedAt: row.sourceUpdatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    changedByUser: changedByUserAt !== null,
  };
}

/** For the page of one record: with what its changed fields said first, or null. */
export const withOriginals = <T extends object>(
  record: T,
  { originalValues }: { originalValues: Prisma.JsonValue },
) => ({ ...record, originalValues });

/**
 * For a list: the sensitive ones after all others, in the order in which they were added.
 * Elsewhere, their place among the names or dates of the others would say what they hide.
 */
export function sensitiveLast<
  T extends { id: string; createdAt: string; sensitivity: SensitivityTier },
>(records: T[]): T[] {
  const isHidden = ({ sensitivity }: T) => sensitivity !== "standard";
  // By ID if several came at once, and never as they were before.
  const key = ({ createdAt, id }: T) => `${createdAt} ${id}`;
  const hidden = records.filter(isHidden).sort((a, b) => (key(a) < key(b) ? -1 : 1));
  return [...records.filter((record) => !isHidden(record)), ...hidden];
}

export function toCondition(row: ConditionRow): Listed<Condition> {
  const { onsetDate, onsetDatePrecision, resolvedDate, resolvedDatePrecision, ...rest } =
    sharedFields(row);
  return {
    ...rest,
    status: row.status as Condition["status"],
    verificationStatus: row.verificationStatus as Condition["verificationStatus"],
    severity: row.severity as Condition["severity"],
    onset: fromStoredDate(onsetDate, onsetDatePrecision),
    resolved: fromStoredDate(resolvedDate, resolvedDatePrecision),
  };
}

export function toMedication(row: MedicationRow): Listed<Medication> {
  const { startDatePrecision, stopDatePrecision, ...rest } = sharedFields(row);
  return {
    ...rest,
    status: row.status as Medication["status"],
    startDate: fromStoredDate(row.startDate, startDatePrecision),
    stopDate: fromStoredDate(row.stopDate, stopDatePrecision),
  };
}

export function toAllergy(row: AllergyRow): Listed<Allergy> {
  const { firstObservedPrecision, ...rest } = sharedFields(row);
  return {
    ...rest,
    allergyType: row.allergyType as Allergy["allergyType"],
    status: row.status as Allergy["status"],
    verificationStatus: row.verificationStatus as Allergy["verificationStatus"],
    severity: row.severity as Allergy["severity"],
    firstObserved: fromStoredDate(row.firstObserved, firstObservedPrecision),
  };
}

export function toImmunization(row: ImmunizationRow): Listed<Immunization> {
  const { administeredAtPrecision, ...rest } = sharedFields(row);
  return {
    ...rest,
    status: row.status as Immunization["status"],
    administeredAt: fromStoredDate(row.administeredAt, administeredAtPrecision),
  };
}

export function toEncounter(row: EncounterRow): Listed<Encounter> {
  const { startOffsetMinutes, endOffsetMinutes, ...rest } = sharedFields(row);
  return {
    ...rest,
    type: row.type as Encounter["type"],
    status: row.status as Encounter["status"],
    setting: row.setting as Encounter["setting"],
    startTime: fromStoredTime(row.startTime, startOffsetMinutes),
    startTimePrecision: row.startTimePrecision as Encounter["startTimePrecision"],
    endTime: fromStoredTime(row.endTime, endOffsetMinutes),
    endTimePrecision: row.endTimePrecision as Encounter["endTimePrecision"],
  };
}

export function toLabResult(row: LabResultRow): Listed<LabResult> {
  const { takenOnPrecision, ...rest } = sharedFields(row);
  return {
    ...rest,
    status: row.status as LabResult["status"],
    takenOn: fromStoredDate(row.takenOn, takenOnPrecision),
  };
}
