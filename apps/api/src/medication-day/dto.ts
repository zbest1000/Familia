import { DoseDay, DoseSchedule, DoseState, DoseTime, RefillInput, Uuid } from "@familia/domain";
import { z } from "zod";

import { isTimeZone } from "../account/rules";

// From the browser and not from the person, so one that is not known here is left out.
export const BrowserZone = z.string().max(100).refine(isTimeZone).optional().catch(undefined);

const timeZone = BrowserZone;

export const DayQuery = z.object({ timeZone });
export const HistoryQuery = z.object({ timeZone, until: DoseDay.optional() });

export const ComingQuery = z.object({
  timeZone,
  /** Today and the days after it. Yesterday comes on top. */
  days: z.coerce.number().int().min(1).max(7).default(3),
});
export type ComingQuery = z.infer<typeof ComingQuery>;

const MOST_AT_ONE_TIME = 100;
/** Swift writes a UUID in upper case and Postgres in lower case, and here they are compared. */
const DeviceUuid = Uuid.transform((id) => id.toLowerCase());
/** All doses of one time. `id` is that of the action. */
export const LateMarkDto = z.strictObject({
  id: DeviceUuid,
  at: DoseTime,
  medicationIds: z
    .array(DeviceUuid)
    .min(1)
    .max(MOST_AT_ONE_TIME)
    .transform((ids) => [...new Set(ids)]),
  state: DoseState,
  /**
   * Where the device was. Not left out if it is not known here: the dose could then be judged by
   * another day and refused, and the action is never judged twice.
   */
  timeZone: z.string().max(100).refine(isTimeZone),
});
export type LateMarkDto = z.infer<typeof LateMarkDto>;
/** The ID of the mark, and not one of its own. */
export const LateUndoDto = z.strictObject({ id: DeviceUuid });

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
