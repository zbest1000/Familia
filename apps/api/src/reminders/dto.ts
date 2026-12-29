import {
  AutomaticReminderKind,
  MOST_ONCE_PLAN_DAYS,
  MOST_PLAN_DAYS,
  ReminderInput,
  ReminderSwitches,
  Uuid,
} from "@familia/domain";
import { z } from "zod";

import { isTimeZone } from "../account/rules";
import { BrowserZone } from "../medication-day/dto";

const timeZone = BrowserZone;

export const RemindersQuery = z.object({ timeZone });
export const PlanQuery = z.object({
  timeZone,
  days: z.coerce.number().int().min(1).max(MOST_PLAN_DAYS).default(7),
  /** For checkups and visits, which come once. As many as `days` if it isn't there. */
  onceDays: z.coerce.number().int().min(1).max(MOST_ONCE_PLAN_DAYS).optional(),
});

/** `timeZone` counts only for the first reminder. After that, only a change of the settings does. */
export const NewReminderDto = z.strictObject({
  draftId: Uuid,
  timeZone,
  reminder: ReminderInput,
});
export type NewReminderDto = z.infer<typeof NewReminderDto>;

const saysSomething = (switches: object) => Object.values(switches).some((v) => v !== undefined);

/** All of a reminder, or only its switches. */
export const ReminderChangeDto = z.union([
  ReminderInput,
  ReminderSwitches.refine(saysSomething, "nothing to change"),
]);
export type ReminderChangeDto = z.infer<typeof ReminderChangeDto>;

export const AutomaticReminderDto = ReminderSwitches.extend({
  kind: AutomaticReminderKind,
  timeZone,
});
export type AutomaticReminderDto = z.infer<typeof AutomaticReminderDto>;

export const ReminderSettingsDto = z
  .strictObject({
    timeZone: z.string().max(100).refine(isTimeZone).optional(),
    /** Turns email off for all of them. It can only be turned on for each. */
    emails: z.literal(false).optional(),
  })
  .refine(saysSomething, "nothing to change");
export type ReminderSettingsDto = z.infer<typeof ReminderSettingsDto>;
