import {
  isCalendarDay,
  PregnancyBasis,
  PregnancyEndReason,
  PregnancyFeeling,
  PregnancyMovement,
  PregnancyPain,
  TEXT_LIMITS,
} from "@familia/domain";
import { z } from "zod";

const Day = z.string().refine(isCalendarDay, "not a day");

export const PregnancyDatesDto = z.object({ basis: PregnancyBasis, date: Day });
export type PregnancyDatesDto = z.infer<typeof PregnancyDatesDto>;

export const UpdatePregnancyDto = z.object({
  dates: PregnancyDatesDto.optional(),
  showOnHome: z.boolean().optional(),
  /** Null goes on with one that ended. */
  end: z.object({ reason: PregnancyEndReason.nullable() }).nullable().optional(),
});
export type UpdatePregnancyDto = z.infer<typeof UpdatePregnancyDto>;

export const SaveCheckInDto = z
  .object({
    day: Day,
    feeling: PregnancyFeeling.nullable(),
    // In one order, so that the same ones are the same answers.
    pains: z
      .array(PregnancyPain)
      .max(PregnancyPain.options.length)
      .transform((pains) => PregnancyPain.options.filter((pain) => pains.includes(pain))),
    pain: z.int().min(0).max(10).nullable(),
    movement: PregnancyMovement.nullable(),
    note: z
      .string()
      .trim()
      .max(TEXT_LIMITS.checkInNote)
      .nullable()
      .transform((note) => note || null),
    tellDoctor: z.boolean(),
    ifUpdatedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine(
    ({ feeling, pains, pain, movement, note }) =>
      [feeling, pain, movement, note].some((answer) => answer !== null) || pains.length > 0,
    "a check-in needs an answer or a note",
  );
export type SaveCheckInDto = z.infer<typeof SaveCheckInDto>;

export const MarkCheckInDto = z.object({ tellDoctor: z.boolean() });
