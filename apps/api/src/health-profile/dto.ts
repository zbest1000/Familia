import {
  AnswerKey,
  FamilyHistoryInput,
  HEALTH_SCREENS,
  HealthAnswersInput,
  NoneStatement,
  Uuid,
} from "@familia/domain";
import { z } from "zod";

/** Only what this page or tab changes, so that two of them don't undo each other. */
export const ChangeHealthProfileDto = z
  .strictObject({
    answers: HealthAnswersInput.optional(),
    /** Back to "not answered". */
    clear: z.array(AnswerKey).max(AnswerKey.options.length).optional(),
    /**
     * `at` of the answers that the page knows, or null where it knows of none. If one is
     * another by now, nothing is saved. For sex at birth, which has no date, it is the answer
     * itself, as "female" or "unknown".
     */
    since: z.partialRecord(AnswerKey, z.string().max(40).nullable()).optional(),
    /** A screen that was shown. */
    seen: z.int().min(1).max(HEALTH_SCREENS).optional(),
    dismissPrompt: z.literal(true).optional(),
    /** Which of `endedAnswers` the person has been told about. */
    endedSeen: z.array(NoneStatement).max(NoneStatement.options.length).optional(),
  })
  .refine(
    ({ answers = {}, clear = [] }) => !clear.some((key) => Object.hasOwn(answers, key)),
    "an answer can't be both saved and cleared",
  );
export type ChangeHealthProfileDto = z.infer<typeof ChangeHealthProfileDto>;

export const NewFamilyHistoryDto = FamilyHistoryInput.extend({
  /** Sent again with the same one, it changes nothing. Without it, there is another entry. */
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
