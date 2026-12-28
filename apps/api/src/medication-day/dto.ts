import { DoseDay, DoseSchedule, DoseState, DoseTime, RefillInput, Uuid } from "@familia/domain";
import { z } from "zod";

import { isTimeZone } from "../account/rules";

// From the browser and not from the person, so one that is not known here is left out.
export const BrowserZone = z.string().max(100).refine(isTimeZone).optional().catch(undefined);

const timeZone = BrowserZone;

export const DayQuery = z.object({ timeZone });
export const HistoryQuery = z.object({ timeZone, until: DoseDay.optional() });

export const MarkDto = z.union([
  z.strictObject({ medicationId: Uuid, dueAt: DoseTime, state: DoseState, timeZone }),
  /** One that was taken as needed, now. The same `draftId` again adds no other. */
  z.strictObject({ medicationId: Uuid, draftId: Uuid, timeZone }),
]);
export type MarkDto = z.infer<typeof MarkDto>;

/** Null: it has no dose times any more. */
export const DoseTimesDto = z.strictObject({
  medicationId: Uuid,
  schedule: DoseSchedule.nullable(),
  timeZone,
});
export type DoseTimesDto = z.infer<typeof DoseTimesDto>;

export const RefillDto = z.strictObject({
  medicationId: Uuid,
  refill: RefillInput.nullable(),
  timeZone,
});
export type RefillDto = z.infer<typeof RefillDto>;
