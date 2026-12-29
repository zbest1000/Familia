// What a form asks for each kind of record. The same fields are on the record's own page.
// Every field is empty until the person fills it in, and what is empty is not saved.

import { TEXT_LIMITS } from "@familia/domain";

import type { CopyKey } from "@familia/copy";
import type { RecordKind } from "@familia/domain";

type Shared = {
  /** As the API calls it. */
  name: string;
  label: CopyKey;
  hint?: CopyKey;
};

export type Choice = {
  value: string;
  label: CopyKey;
  /** Only a source says it. The form shows it if the record has it already. */
  onlyIfSaved?: true;
};

export type FieldSpec = Shared &
  (
    | {
        type: "text";
        limit: number;
        /** For a text of several lines. */
        rows?: number;
        /** What to say if it is empty. Without this, it may be. */
        needed?: CopyKey;
      }
    | { type: "choice"; choices: Choice[]; unanswered?: CopyKey; needed?: CopyKey }
    // Its own type, because the API always needs one: without an answer it is "unknown".
    | { type: "status"; choices: Choice[] }
    | { type: "date" }
    // As exact as a date, and with a time if they know it.
    | { type: "time"; name: "startTime" | "endTime" }
  );

/** The last part of the names of all texts that begin with `Prefix`. */
type After<Prefix extends string, Key = CopyKey> = Key extends `${Prefix}.${infer Rest}`
  ? Rest
  : never;

/**
 * One for each of the values, which have their texts under the name of the field.
 * `string` below spares TypeScript a comparison of all texts with all texts, which it gives up on.
 */
const choices = <Prefix extends string>(prefix: Prefix, values: After<Prefix>[]): Choice[] =>
  values.map((value: string) => ({ value, label: `${prefix}.${value}` as CopyKey }));

const NOT_SURE: Choice = { value: "unknown", label: "form.notSure" };

const NOTES: FieldSpec = {
  type: "text",
  name: "notes",
  label: "field.notes",
  limit: TEXT_LIMITS.recordNote,
  rows: 3,
};

export const RECORD_FIELDS: Record<RecordKind, FieldSpec[]> = {
  conditions: [
    {
      type: "text",
      name: "name",
      label: "field.name",
      limit: TEXT_LIMITS.conditionName,
      needed: "field.name.needed",
    },
    {
      type: "status",
      name: "status",
      label: "field.conditionStatus",
      choices: [
        ...choices("field.conditionStatus", ["active", "in_remission", "inactive", "resolved"]),
        NOT_SURE,
      ],
    },
    {
      type: "choice",
      name: "severity",
      label: "field.severity",
      choices: [...choices("field.severity", ["mild", "moderate", "severe"]), NOT_SURE],
    },
    { type: "date", name: "onset", label: "field.onset" },
    { type: "date", name: "resolved", label: "field.resolved" },
    NOTES,
  ],
  medications: [
    {
      type: "text",
      name: "name",
      label: "field.name",
      limit: TEXT_LIMITS.medicationName,
      needed: "field.name.needed",
    },
    {
      type: "status",
      name: "status",
      label: "field.medicationStatus",
      choices: [
        ...choices("field.medicationStatus", ["active", "paused", "completed", "stopped"]),
        NOT_SURE,
      ],
    },
    {
      type: "text",
      name: "doseText",
      label: "field.dose",
      hint: "field.dose.hint",
      limit: TEXT_LIMITS.dose,
    },
    {
      type: "text",
      name: "frequencyText",
      label: "field.frequency",
      limit: TEXT_LIMITS.frequency,
    },
    {
      type: "text",
      name: "route",
      label: "field.route",
      hint: "field.route.hint",
      limit: TEXT_LIMITS.medicationRoute,
    },
    {
      type: "text",
      name: "reason",
      label: "field.reason",
      limit: TEXT_LIMITS.medicationReason,
    },
    { type: "date", name: "startDate", label: "field.startDate" },
    { type: "date", name: "stopDate", label: "field.stopDate" },
    {
      type: "text",
      name: "prescriber",
      label: "field.prescriber",
      limit: TEXT_LIMITS.medicationSupplier,
    },
    {
      type: "text",
      name: "pharmacy",
      label: "field.pharmacy",
      limit: TEXT_LIMITS.medicationSupplier,
    },
    NOTES,
  ],
  allergies: [
    {
      type: "text",
      name: "allergen",
      label: "field.allergen",
      limit: TEXT_LIMITS.allergen,
      needed: "field.allergen.needed",
    },
    {
      type: "choice",
      name: "allergyType",
      label: "field.allergyType",
      choices: choices("field.allergyType", ["drug", "food", "environment", "other"]),
      unanswered: "field.allergyType.choose",
      needed: "field.allergyType.needed",
    },
    {
      type: "status",
      name: "status",
      label: "field.conditionStatus",
      choices: [...choices("field.conditionStatus", ["active", "inactive", "resolved"]), NOT_SURE],
    },
    {
      type: "text",
      name: "reaction",
      label: "field.reaction",
      hint: "field.reaction.hint",
      limit: TEXT_LIMITS.reaction,
    },
    {
      type: "choice",
      name: "severity",
      label: "field.severity",
      choices: [
        ...choices("field.severity", ["mild", "moderate", "severe", "anaphylaxis"]),
        NOT_SURE,
      ],
    },
    { type: "date", name: "firstObserved", label: "field.firstObserved" },
    NOTES,
  ],
  vaccines: [
    {
      type: "text",
      name: "name",
      label: "field.name",
      limit: TEXT_LIMITS.vaccineName,
      needed: "field.name.needed",
    },
    {
      type: "status",
      name: "status",
      label: "field.vaccineStatus",
      choices: [
        ...choices("field.vaccineStatus", ["completed", "not_done"]),
        NOT_SURE,
        { value: "entered_in_error", label: "field.enteredInError", onlyIfSaved: true },
      ],
    },
    { type: "date", name: "administeredAt", label: "field.administeredAt" },
    {
      type: "text",
      name: "lotNumber",
      label: "field.lotNumber",
      hint: "field.lotNumber.hint",
      limit: TEXT_LIMITS.lotNumber,
    },
    NOTES,
  ],
  visits: [
    {
      type: "choice",
      name: "type",
      label: "field.visitType",
      choices: choices("field.visitType", [
        "primary_care",
        "specialist",
        "urgent_care",
        "emergency",
        "telehealth",
        "hospital_admission",
        "dental",
        "vision",
        "psychiatric",
        "therapy",
        "other",
      ]),
      unanswered: "field.visitType.choose",
      needed: "field.visitType.needed",
    },
    {
      type: "status",
      name: "status",
      label: "field.visitStatus",
      choices: [
        ...choices("field.visitStatus", ["finished", "planned", "in_progress", "cancelled"]),
        NOT_SURE,
        ...choices("field.visitStatus", ["arrived", "triaged", "on_leave"]).map((choice) => ({
          ...choice,
          onlyIfSaved: true as const,
        })),
        { value: "entered_in_error", label: "field.enteredInError", onlyIfSaved: true },
      ],
    },
    { type: "time", name: "startTime", label: "field.startTime" },
    { type: "time", name: "endTime", label: "field.endTime" },
    {
      type: "text",
      name: "reason",
      label: "field.visitReason",
      limit: TEXT_LIMITS.visitReason,
    },
    {
      type: "text",
      name: "providerName",
      label: "field.providerName",
      limit: TEXT_LIMITS.visitProvider,
    },
    {
      type: "text",
      name: "facilityName",
      label: "field.facilityName",
      limit: TEXT_LIMITS.visitFacility,
    },
    {
      type: "choice",
      name: "setting",
      label: "field.setting",
      choices: choices("field.setting", ["clinic", "hospital", "emergency", "virtual"]),
    },
    {
      type: "text",
      name: "location",
      label: "field.location",
      limit: TEXT_LIMITS.visitLocation,
    },
    NOTES,
  ],
  results: [
    {
      type: "text",
      name: "name",
      label: "field.testName",
      hint: "field.testName.hint",
      limit: TEXT_LIMITS.labTestName,
      needed: "field.name.needed",
    },
    {
      type: "text",
      name: "value",
      label: "field.testValue",
      hint: "field.testValue.hint",
      limit: TEXT_LIMITS.labValue,
    },
    {
      type: "text",
      name: "unit",
      label: "field.testUnit",
      hint: "field.testUnit.hint",
      limit: TEXT_LIMITS.labUnit,
    },
    {
      type: "text",
      name: "referenceRange",
      label: "field.testRange",
      hint: "field.testRange.hint",
      limit: TEXT_LIMITS.labRange,
    },
    {
      type: "text",
      name: "flag",
      label: "field.testFlag",
      hint: "field.testFlag.hint",
      limit: TEXT_LIMITS.labFlag,
    },
    { type: "date", name: "takenOn", label: "field.takenOn" },
    {
      type: "text",
      name: "performedBy",
      label: "field.performedBy",
      hint: "field.performedBy.hint",
      limit: TEXT_LIMITS.labPlace,
    },
    {
      type: "status",
      name: "status",
      label: "field.resultStatus",
      choices: [
        ...choices("field.resultStatus", [
          ...(["final", "preliminary", "registered", "corrected", "cancelled"] as const),
        ]),
        NOT_SURE,
        { value: "amended", label: "field.resultStatus.amended", onlyIfSaved: true },
        { value: "entered_in_error", label: "field.enteredInError", onlyIfSaved: true },
      ],
    },
    {
      type: "text",
      name: "panel",
      label: "field.panel",
      hint: "field.panel.hint",
      limit: TEXT_LIMITS.labPanel,
    },
    NOTES,
  ],
};
