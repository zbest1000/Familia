import {
  Allergy,
  Condition,
  Encounter,
  Immunization,
  isPartialDateValue,
  Iso8601,
  LabResult,
  Medication,
  PartialDate,
  TEXT_LIMITS,
  Uuid,
  VisitTimePrecision,
} from "@familia/domain";
import { z } from "zod";

import { visibleText } from "../common/visible-text";
import { BrowserZone } from "../medication-day/dto";

import { firstMoment, KNOWN_LENGTH, offsetOf } from "./stored-date";

// In all of these, null empties a field and a missing key leaves it as it is. A new record
// needs a status, because nobody else can say it: "unknown" is "not sure".

// How much of a date is known, or null when it is not known. Older clients send
// a plain "YYYY-MM-DD", "YYYY-MM" or "YYYY", which says as much by its length.
const DateInput = z
  .preprocess((input) => (typeof input === "string" ? readPlainDate(input) : input), PartialDate)
  .optional();

function readPlainDate(value: string) {
  const precision = value.length === 4 ? "year" : value.length === 7 ? "month" : "day";
  return { value, precision };
}

const text = (maxLength: number) => z.string().max(maxLength).nullable().optional();

const standardCode = {
  // A URI, for example "http://snomed.info/sct".
  codeSystem: text(255),
  code: text(40),
};

const ownWords = {
  notes: text(TEXT_LIMITS.recordNote),
  // To be sent only by a form that shows the switch: it is then the person's choice, also if
  // it stays as it was. "highly_sensitive" comes only from elsewhere.
  sensitivity: z.enum(["standard", "sensitive"]).optional(),
};

// Only for a new record. Without it, sending the same record again saves another one.
const draft = { draftId: Uuid.optional() };

// Only for a change: the `updatedAt` of the record that it was made from. See `assertSameVersion`.
const version = { ifUpdatedAt: Iso8601.optional() };

const MedicationFields = z.object({
  name: visibleText(TEXT_LIMITS.medicationName),
  genericName: text(200),
  ...standardCode,
  doseValue: z.number().nonnegative().nullable().optional(),
  doseUnit: text(20),
  doseText: text(TEXT_LIMITS.dose),
  route: text(TEXT_LIMITS.medicationRoute),
  frequencyText: text(TEXT_LIMITS.frequency),
  status: Medication.shape.status,
  startDate: DateInput,
  stopDate: DateInput,
  prescriber: text(TEXT_LIMITS.medicationSupplier),
  pharmacy: text(TEXT_LIMITS.medicationSupplier),
  reason: text(TEXT_LIMITS.medicationReason),
  ...ownWords,
});
export const NewMedicationDto = MedicationFields.extend(draft);
export type NewMedicationDto = z.infer<typeof NewMedicationDto>;

export const UpdateMedicationDto = MedicationFields.partial().extend({
  ...version,
  // Not saved with the record. A pause or a stop ends the dose times by the clock there.
  timeZone: BrowserZone,
});
export type UpdateMedicationDto = z.infer<typeof UpdateMedicationDto>;

const ConditionFields = z.object({
  name: visibleText(TEXT_LIMITS.conditionName),
  ...standardCode,
  status: Condition.shape.status,
  onset: DateInput,
  resolved: DateInput,
  // What older clients call the two dates above.
  onsetDate: DateInput,
  resolvedDate: DateInput,
  severity: Condition.shape.severity.optional(),
  ...ownWords,
});
type Dates = Pick<z.infer<typeof ConditionFields>, "onset" | "resolved">;
type OldDates = Pick<z.infer<typeof ConditionFields>, "onsetDate" | "resolvedDate">;

/** Moves dates sent under their old names to the current ones. */
function renameOldDates<T extends Dates & OldDates>(
  { onsetDate, resolvedDate, ...fields }: T,
  ctx: z.RefinementCtx,
): Omit<T, keyof OldDates> {
  for (const [name, date, oldName, oldDate] of [
    ["onset", fields.onset, "onsetDate", onsetDate],
    ["resolved", fields.resolved, "resolvedDate", resolvedDate],
  ] as const) {
    if (date === undefined || oldDate === undefined) continue;
    ctx.addIssue({ code: "custom", path: [oldName], message: `send ${name} only` });
  }
  return {
    ...fields,
    ...(onsetDate !== undefined && { onset: onsetDate }),
    ...(resolvedDate !== undefined && { resolved: resolvedDate }),
  };
}

export const NewConditionDto = ConditionFields.extend(draft).transform(renameOldDates);
export type NewConditionDto = z.infer<typeof NewConditionDto>;

export const UpdateConditionDto = ConditionFields.partial()
  .extend(version)
  .transform(renameOldDates);
export type UpdateConditionDto = z.infer<typeof UpdateConditionDto>;

const AllergyFields = z.object({
  allergen: visibleText(TEXT_LIMITS.allergen),
  allergyType: Allergy.shape.allergyType,
  ...standardCode,
  status: Allergy.shape.status.removeDefault(),
  reaction: text(TEXT_LIMITS.reaction),
  severity: Allergy.shape.severity.optional(),
  firstObserved: DateInput,
  ...ownWords,
});
export const NewAllergyDto = AllergyFields.extend(draft);
export type NewAllergyDto = z.infer<typeof NewAllergyDto>;

export const UpdateAllergyDto = AllergyFields.partial().extend(version);
export type UpdateAllergyDto = z.infer<typeof UpdateAllergyDto>;

const ImmunizationFields = z.object({
  name: visibleText(TEXT_LIMITS.vaccineName),
  ...standardCode,
  // The person deletes what is wrong. Only a source marks it as an error.
  status: Immunization.shape.status.removeDefault().exclude(["entered_in_error"]),
  administeredAt: DateInput,
  lotNumber: text(TEXT_LIMITS.lotNumber),
  ...ownWords,
});
export const NewImmunizationDto = ImmunizationFields.extend(draft);
export type NewImmunizationDto = z.infer<typeof NewImmunizationDto>;

export const UpdateImmunizationDto = ImmunizationFields.partial().extend(version);
export type UpdateImmunizationDto = z.infer<typeof UpdateImmunizationDto>;

const VisitFields = z.object({
  type: Encounter.shape.type,
  ...standardCode,
  status: Encounter.shape.status.removeDefault().exclude(["entered_in_error"]),
  // Null is "unknown", which is what a visit has if nobody said where it was.
  setting: Encounter.shape.setting.removeDefault().nullable().optional(),
  providerName: text(TEXT_LIMITS.visitProvider),
  facilityName: text(TEXT_LIMITS.visitFacility),
  location: text(TEXT_LIMITS.visitLocation),
  // As in Encounter of @familia/domain. A time without a precision is a full one.
  startTime: Iso8601.nullable().optional(),
  startTimePrecision: VisitTimePrecision.optional(),
  endTime: Iso8601.nullable().optional(),
  endTimePrecision: VisitTimePrecision.optional(),
  reason: text(TEXT_LIMITS.visitReason),
  ...ownWords,
});
type VisitTimes = Partial<
  Pick<
    z.infer<typeof VisitFields>,
    "startTime" | "startTimePrecision" | "endTime" | "endTimePrecision"
  >
>;

const MOST_MINUTES_AHEAD = 14 * 60; // that FHIR allows
const EARLIEST = Date.parse("0001-01-01T00:00:00.000Z");
const LATEST = Date.parse("9999-12-31T23:59:59.999Z");

/** Whether it is as exact as the precision says, and a moment that can be stored. */
function isVisitTime(time: string, precision: VisitTimePrecision): boolean {
  const moment = Date.parse(time);
  if (precision === "time") {
    const isPossible = moment >= EARLIEST && moment <= LATEST;
    return isPossible && Math.abs(offsetOf(time)) <= MOST_MINUTES_AHEAD;
  }
  // eslint-disable-next-line security/detect-object-injection -- one of the three names above
  const known = time.slice(0, KNOWN_LENGTH[precision]);
  return (
    time.endsWith("Z") &&
    isPartialDateValue(known, precision) &&
    moment === firstMoment(known).getTime()
  );
}

/** Checks each time together with its precision, which says how to read it. */
function readVisitTimes<T extends VisitTimes>(visit: T, ctx: z.RefinementCtx): T {
  const read = (field: "startTime" | "endTime") => {
    const time = visit[`${field}`];
    const precision = visit[`${field}Precision`];
    if (time === undefined) {
      if (precision !== undefined) {
        const path = [`${field}Precision`];
        ctx.addIssue({ code: "custom", path, message: `send ${field} too` });
      }
      return {};
    }
    const known = time === null ? "time" : (precision ?? "time");
    if (time !== null && !isVisitTime(time, known)) {
      ctx.addIssue({ code: "custom", path: [field], message: "does not match its precision" });
    }
    return { [`${field}Precision`]: known };
  };
  return { ...visit, ...read("startTime"), ...read("endTime") };
}

export const NewVisitDto = VisitFields.extend(draft).transform(readVisitTimes);
export type NewVisitDto = z.infer<typeof NewVisitDto>;

export const UpdateVisitDto = VisitFields.partial().extend(version).transform(readVisitTimes);
export type UpdateVisitDto = z.infer<typeof UpdateVisitDto>;

const LabResultFields = z.object({
  name: visibleText(TEXT_LIMITS.labTestName),
  ...standardCode,
  status: LabResult.shape.status.exclude(["entered_in_error"]),
  // As the report says it, also in words. Its UCUM code follows from the unit.
  value: text(TEXT_LIMITS.labValue),
  unit: text(TEXT_LIMITS.labUnit),
  referenceRange: text(TEXT_LIMITS.labRange),
  flag: text(TEXT_LIMITS.labFlag),
  takenOn: DateInput,
  performedBy: text(TEXT_LIMITS.labPlace),
  panel: text(TEXT_LIMITS.labPanel),
  panelCodeSystem: standardCode.codeSystem,
  panelCode: standardCode.code,
  ...ownWords,
});
export const NewLabResultDto = LabResultFields.extend(draft);
export type NewLabResultDto = z.infer<typeof NewLabResultDto>;

export const UpdateLabResultDto = LabResultFields.partial().extend(version);
export type UpdateLabResultDto = z.infer<typeof UpdateLabResultDto>;
