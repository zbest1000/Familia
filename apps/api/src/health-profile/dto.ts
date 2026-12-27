import {
  AnswerKey,
  FamilyHistoryInput,
  HEALTH_SCREENS,
  HealthAnswersInput,
  Uuid,
} from "@familia/domain";
import { z } from "zod";

/** Only what this page or tab changes, so that two of them don't undo each other. */
export const ChangeHealthProfileDto = z
  .strictObject({
    answers: HealthAnswersInput.optional(),
    /** Back to "not answered". */
    clear: z.array(AnswerKey).max(AnswerKey.options.length).optional(),
    /** A screen that was shown. */
    seen: z.int().min(1).max(HEALTH_SCREENS).optional(),
    dismissPrompt: z.literal(true).optional(),
  })
  .refine(
    ({ answers = {}, clear = [] }) => !clear.some((key) => Object.hasOwn(answers, key)),
    "an answer can't be both saved and cleared",
  );
export type ChangeHealthProfileDto = z.infer<typeof ChangeHealthProfileDto>;

export const NewFamilyHistoryDto = FamilyHistoryInput.extend({
  /** Without it, sending the same entry again saves another one. */
  draftId: Uuid.optional(),
});
export type NewFamilyHistoryDto = z.infer<typeof NewFamilyHistoryDto>;

/** Without defaults: what is left out stays as it is. */
export const ChangeFamilyHistoryDto = z.strictObject({
  relative: FamilyHistoryInput.shape.relative.optional(),
  condition: FamilyHistoryInput.shape.condition.optional(),
  ageAtDiagnosis: FamilyHistoryInput.shape.ageAtDiagnosis.removeDefault().optional(),
});
export type ChangeFamilyHistoryDto = z.infer<typeof ChangeFamilyHistoryDto>;
