import { PartialDate, TEXT_LIMITS } from "@familia/domain";
import { z } from "zod";

import { visibleText } from "../common/visible-text";

// How much of a date is known, or null when it is not known. Older clients send
// a plain "YYYY-MM-DD", "YYYY-MM" or "YYYY", which says as much by its length.
const DateInput = z
  .preprocess((input) => (typeof input === "string" ? readPlainDate(input) : input), PartialDate)
  .optional();

function readPlainDate(value: string) {
  const precision = value.length === 4 ? "year" : value.length === 7 ? "month" : "day";
  return { value, precision };
}

const standardCode = {
  // A URI, for example "http://snomed.info/sct".
  codeSystem: z.string().max(255).optional(),
  code: z.string().max(40).optional(),
};

// The "active" default belongs to creation only. Zod applies defaults inside
// `.partial()` too, so an update schema carrying it would reset the status.
const MedicationFields = z.object({
  name: visibleText(TEXT_LIMITS.medicationName),
  genericName: z.string().max(200).optional(),
  ...standardCode,
  doseValue: z.number().nonnegative().optional(),
  doseUnit: z.string().max(20).optional(),
  doseText: z.string().max(TEXT_LIMITS.dose).optional(),
  route: z.string().max(40).optional(),
  frequencyText: z.string().max(TEXT_LIMITS.frequency).optional(),
  status: z.enum(["active", "paused", "completed", "stopped", "unknown"]),
  startDate: DateInput,
  stopDate: DateInput,
  prescriber: z.string().max(120).optional(),
  pharmacy: z.string().max(120).optional(),
  reason: z.string().max(TEXT_LIMITS.medicationReason).optional(),
  notes: z.string().max(2000).optional(),
});
export const NewMedicationDto = MedicationFields.extend({
  status: MedicationFields.shape.status.default("active"),
});
export type NewMedicationDto = z.infer<typeof NewMedicationDto>;

export const UpdateMedicationDto = MedicationFields.partial();
export type UpdateMedicationDto = z.infer<typeof UpdateMedicationDto>;

const ConditionFields = z.object({
  name: visibleText(TEXT_LIMITS.conditionName),
  ...standardCode,
  status: z.enum(["active", "inactive", "resolved", "in_remission", "unknown"]),
  onset: DateInput,
  resolved: DateInput,
  // What older clients call the two dates above.
  onsetDate: DateInput,
  resolvedDate: DateInput,
  severity: z.enum(["mild", "moderate", "severe", "unknown"]).optional(),
  notes: z.string().max(2000).optional(),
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

export const NewConditionDto = ConditionFields.extend({
  status: ConditionFields.shape.status.default("active"),
}).transform(renameOldDates);
export type NewConditionDto = z.infer<typeof NewConditionDto>;

export const UpdateConditionDto = ConditionFields.partial().transform(renameOldDates);
export type UpdateConditionDto = z.infer<typeof UpdateConditionDto>;
