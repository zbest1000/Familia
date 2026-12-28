import { CycleAnswers, isEmptyCycleDay, Iso8601 } from "@familia/domain";
import { z } from "zod";

/** The day may have begun already somewhere on earth, up to 14 hours ahead of UTC. */
const newestDay = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);

/**
 * All that is said about one day. It takes the place of what was saved for it, so
 * `ifUpdatedAt` says which version that was, or null for a day without an entry.
 */
export const SaveCycleDayDto = CycleAnswers.extend({
  date: z.iso
    .date()
    .refine((date) => date >= "1900-01-01", "too long ago")
    .refine((date) => date <= newestDay(), "still to come"),
  ifUpdatedAt: Iso8601.nullable(),
}).refine((day) => !isEmptyCycleDay(day), "a day needs an answer");
export type SaveCycleDayDto = z.infer<typeof SaveCycleDayDto>;

/** Without defaults: what is left out stays as it is. */
export const ChangeCycleSettingsDto = z.strictObject({
  on: z.boolean().optional(),
  showOnHome: z.boolean().optional(),
});
export type ChangeCycleSettingsDto = z.infer<typeof ChangeCycleSettingsDto>;
