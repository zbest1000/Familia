// What is brought in from a connected system, one entry for each kind of record.

import {
  Allergy,
  Condition,
  Encounter,
  Immunization,
  LabResult,
  looksSensitive,
  Medication,
} from "@familia/domain";
import {
  type Fhir,
  fromFhirAllergy,
  fromFhirCondition,
  fromFhirEncounter,
  fromFhirHealthAnswer,
  fromFhirImmunization,
  fromFhirLabResult,
  fromFhirMedication,
  fromFhirPrescription,
  type Imported,
  isLabObservation,
  isNoKnownAllergy,
} from "@familia/fhir";

import {
  ALLERGY_SELECT,
  CONDITION_SELECT,
  ENCOUNTER_SELECT,
  IMMUNIZATION_SELECT,
  LAB_RESULT_SELECT,
  MEDICATION_SELECT,
  toAllergy,
  toCondition,
  toEncounter,
  toImmunization,
  toLabResult,
  toMedication,
} from "../health-records/record-rows";
import { offsetOf, toStoredDate } from "../health-records/stored-date";

import type { RecordKind } from "../health-records/record-changes";
import type { Prisma } from "@prisma/client";

/** What the website calls the kinds, in the order in which people are asked to check them. */
export const KIND_NAMES = [
  "allergies",
  "medications",
  "conditions",
  "vaccines",
  "visits",
  "results",
] as const;
export type KindName = (typeof KIND_NAMES)[number];

/** In the order of KIND_NAMES, so allergies are first. */
export type KindCounts = { kind: KindName; count: number }[];

/** What the last import could not bring in: kinds and numbers, and nothing that a record says. */
export type Missing = {
  unreadable: KindCounts;
  /** These, or some of them, could not be asked for. Not the same as "there are none". */
  notRead: KindName[];
  /** There are more of these than we read. */
  cutOff: KindName[];
};

/** Only these come from another system. The other kinds of record are the person's own. */
type ImportedKind = Extract<
  RecordKind,
  "allergy" | "medication" | "condition" | "immunization" | "encounter" | "labResult"
>;

type Row = Record<string, unknown> & { id: string };
type Args = {
  select?: object;
  where?: object;
  data?: unknown;
  orderBy?: object | object[];
  take?: number;
};

/** What the tables of all kinds have in common, so that one importer can fill them. */
export type RecordTable = {
  findMany(args: Args): Promise<Row[]>;
  findFirst(args: Args): Promise<Row | null>;
  count(args: Args): Promise<number>;
  createMany(args: Args & { skipDuplicates?: boolean }): Promise<{ count: number }>;
  updateMany(args: Args): Promise<{ count: number }>;
};

type Mapped = Imported<object>;

export type ImportKind = {
  /** In the database and the activity log. */
  kind: ImportedKind;
  /** The types to ask for. The second is asked for only if the first gives nothing. */
  searches: readonly [Fhir.FhirResource["resourceType"], ...Fhir.FhirResource["resourceType"][]];
  /** What to ask for besides the patient, if one type has more than what we read. */
  filter?: Record<string, string>;
  /** Of that type and yet something else, if the system ignores the filter. It is left out. */
  isOther?: (resource: Fhir.FhirResource) => boolean;
  read: (resource: Fhir.FhirResource, medication?: Fhir.Medication) => Mapped;
  /** The columns to save. Throws for a value that a record can't have. */
  toColumns: (mapped: Mapped) => Record<string, unknown> & { sensitivity: string };
  /** What names it. Without that, nobody could check it. */
  nameOf: (row: Record<string, unknown>) => string;
  select: object;
  /** A row as the API returns it. */
  toRecord: (row: never) => object;
};

// Only what a record holds, and only of the right type: the answer of another system can hold
// anything in any place. The server sets what is left out here.
const SET_HERE = {
  id: true,
  userId: true,
  profileId: true,
  source: true,
  sourceSystem: true,
  sourceRecordId: true,
  sourceUpdatedAt: true,
  fhirOriginal: true,
  createdAt: true,
  updatedAt: true,
} as const;
const ConditionFields = Condition.omit(SET_HERE);
const MedicationFields = Medication.omit(SET_HERE);
const AllergyFields = Allergy.omit(SET_HERE);
const VaccineFields = Immunization.omit(SET_HERE);
const VisitFields = Encounter.omit(SET_HERE);
const LabResultFields = LabResult.omit(SET_HERE);

/** Kept from others' eyes if its words suggest it. The person can switch it off. */
const tier = (given: string, texts: (string | null | undefined)[]) =>
  given === "standard" && looksSensitive(...texts) ? "sensitive" : given;

const timeColumns = (time: string | null, precision: string) => {
  const offset = time && precision === "time" ? offsetOf(time) : null;
  const isReal = offset !== null && Math.abs(offset) <= 840;
  return { at: time ? new Date(time) : null, offset: isReal ? offset : null };
};

export const IMPORT_KINDS: Record<KindName, ImportKind> = {
  allergies: {
    kind: "allergy",
    searches: ["AllergyIntolerance"],
    read: (resource) => fromFhirAllergy(resource as Fhir.AllergyIntolerance),
    toColumns: (mapped) => {
      const { firstObserved, ...fields } = AllergyFields.parse(mapped);
      const { date, precision } = toStoredDate(firstObserved);
      return {
        ...fields,
        firstObserved: date,
        firstObservedPrecision: precision,
        sensitivity: tier(fields.sensitivity, [fields.allergen, fields.reaction, fields.notes]),
      };
    },
    nameOf: (row) => String(row.allergen),
    select: ALLERGY_SELECT,
    toRecord: toAllergy,
  },
  medications: {
    kind: "medication",
    searches: ["MedicationRequest", "MedicationStatement"],
    read: (resource, medication) =>
      resource.resourceType === "MedicationRequest"
        ? fromFhirPrescription(resource, medication)
        : fromFhirMedication(resource as Fhir.MedicationStatement),
    toColumns: (mapped) => {
      const { startDate, stopDate, ...fields } = MedicationFields.parse(mapped);
      const [start, stop] = [toStoredDate(startDate), toStoredDate(stopDate)];
      const { name, genericName, prescriber, reason, notes } = fields;
      return {
        ...fields,
        ...{ startDate: start.date, startDatePrecision: start.precision },
        ...{ stopDate: stop.date, stopDatePrecision: stop.precision },
        sensitivity: tier(fields.sensitivity, [name, genericName, prescriber, reason, notes]),
      };
    },
    nameOf: (row) => String(row.name),
    select: MEDICATION_SELECT,
    toRecord: toMedication,
  },
  conditions: {
    kind: "condition",
    searches: ["Condition"],
    read: (resource) => fromFhirCondition(resource as Fhir.Condition),
    toColumns: (mapped) => {
      const { onset, resolved, ...fields } = ConditionFields.parse(mapped);
      const [start, end] = [toStoredDate(onset), toStoredDate(resolved)];
      return {
        ...fields,
        ...{ onsetDate: start.date, onsetDatePrecision: start.precision },
        ...{ resolvedDate: end.date, resolvedDatePrecision: end.precision },
        sensitivity: tier(fields.sensitivity, [fields.name, fields.notes]),
      };
    },
    nameOf: (row) => String(row.name),
    select: CONDITION_SELECT,
    toRecord: toCondition,
  },
  vaccines: {
    kind: "immunization",
    searches: ["Immunization"],
    read: (resource) => fromFhirImmunization(resource as Fhir.Immunization),
    toColumns: (mapped) => {
      const { administeredAt, ...fields } = VaccineFields.parse(mapped);
      const { date, precision } = toStoredDate(administeredAt);
      return {
        ...fields,
        ...{ administeredAt: date, administeredAtPrecision: precision },
        sensitivity: tier(fields.sensitivity, [fields.name, fields.notes]),
      };
    },
    nameOf: (row) => String(row.name),
    select: IMMUNIZATION_SELECT,
    toRecord: toImmunization,
  },
  visits: {
    kind: "encounter",
    searches: ["Encounter"],
    read: (resource) => fromFhirEncounter(resource as Fhir.Encounter),
    toColumns: (mapped) => {
      const { startTime, endTime, ...fields } = VisitFields.parse(mapped);
      const start = timeColumns(startTime, fields.startTimePrecision);
      const end = timeColumns(endTime, fields.endTimePrecision);
      const { type, providerName, facilityName, location, reason, notes } = fields;
      const texts = [type, providerName, facilityName, location, reason, notes];
      return {
        ...fields,
        ...{ startTime: start.at, startOffsetMinutes: start.offset },
        ...{ endTime: end.at, endOffsetMinutes: end.offset },
        sensitivity: tier(fields.sensitivity, texts),
      };
    },
    nameOf: (row) => String(row.type),
    select: ENCOUNTER_SELECT,
    toRecord: toEncounter,
  },
  results: {
    kind: "labResult",
    searches: ["Observation"],
    filter: { category: "laboratory" },
    isOther: (resource) => {
      const { category = [] } = resource as Fhir.Observation;
      const codes = category.flatMap(({ coding = [] }) => coding.map(({ code }) => code));
      return codes.length > 0 && !codes.includes("laboratory");
    },
    read: (resource) => {
      // It doesn't say what it is, so the person is told that something could not be read.
      if (!isLabObservation(resource as Fhir.Observation)) throw new Error("no category");
      return fromFhirLabResult(resource as Fhir.Observation);
    },
    toColumns: (mapped) => {
      const { takenOn, ...fields } = LabResultFields.parse(mapped);
      const { date, precision } = toStoredDate(takenOn);
      const { name, value, status, performedBy, panel, notes } = fields;
      // Nobody could check it. Only one that the lab has taken back or never did says enough.
      if (!value?.trim() && !["cancelled", "entered_in_error"].includes(status)) {
        throw new Error("no value");
      }
      return {
        ...fields,
        ...{ takenOn: date, takenOnPrecision: precision },
        sensitivity: tier(fields.sensitivity, [name, value, performedBy, panel, notes]),
      };
    },
    nameOf: (row) => String(row.name),
    select: LAB_RESULT_SELECT,
    toRecord: toLabResult,
  },
};

// eslint-disable-next-line security/detect-object-injection -- one of the names above
export const importKind = (name: KindName): ImportKind => IMPORT_KINDS[name];

/** The table of a kind. Their types differ too much for one function. */
export const tableOf = (tx: Pick<Prisma.TransactionClient, ImportedKind>, name: KindName) =>
  Reflect.get(tx, importKind(name).kind) as unknown as RecordTable;

type NoAllergies = "said" | "withdrawn" | "unsure";

/**
 * Whether it says that there are none, which is not an allergy. "unsure" if it has the code for
 * that and something else that speaks against it, such as a status or a name. Null for any other.
 */
export function noAllergiesIn(resource: Fhir.FhirResource): NoAllergies | null {
  if (resource.resourceType !== "AllergyIntolerance" || !isNoKnownAllergy(resource)) return null;
  const { losses } = fromFhirHealthAnswer(resource);
  if (losses.some(({ kind }) => kind === "entered_in_error")) return "withdrawn";
  const isContradicted = losses.some(
    ({ path, kind }) => kind === "needs_review" && AGAINST_NONE.test(path),
  );
  const { clinicalStatus, verificationStatus } = resource;
  const isValid =
    hasOnly(clinicalStatus, ["active"]) &&
    (!verificationStatus || hasOnly(verificationStatus, ["confirmed", "unconfirmed"]));
  return isValid && !isContradicted ? "said" : "unsure";
}
const AGAINST_NONE = /^\w+\.(code|reaction|text|implicitRules|modifierExtension)\b/;

/** It has a code, and no other than these, whichever list of codes it names. */
const hasOnly = (concept: Fhir.CodeableConcept | undefined, codes: string[]): boolean => {
  const given = concept?.coding ?? [];
  return given.length > 0 && given.every(({ code }) => codes.includes(code ?? ""));
};
