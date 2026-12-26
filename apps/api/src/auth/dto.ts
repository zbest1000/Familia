// Request DTOs validated with zod.

import {
  EmailAddress,
  isBirthDate,
  SecondStepCode,
  SignInCode,
  TEXT_LIMITS,
} from "@familia/domain";
import { z } from "zod";

import { visibleText } from "../common/visible-text";

export const StartChallengeDto = z.object({
  email: EmailAddress,
});
export type StartChallengeDto = z.infer<typeof StartChallengeDto>;

/** The date where it is latest: for some people it is tomorrow already. */
const latestToday = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);

/** Checked before the code is used, so that a mistake here does not cost it. */
export const VerifySignupDto = z.object({
  challengeId: z.uuid(),
  code: SignInCode,
  firstName: visibleText(TEXT_LIMITS.personName),
  lastName: visibleText(TEXT_LIMITS.personName).optional(),
  dateOfBirth: z
    .string()
    .refine((date) => isBirthDate(date, latestToday()), "not a possible date of birth")
    .optional(),
  timezone: z.string().optional(),
});
export type VerifySignupDto = z.infer<typeof VerifySignupDto>;

export const VerifySigninDto = z.object({
  challengeId: z.uuid(),
  code: SignInCode,
});
export type VerifySigninDto = z.infer<typeof VerifySigninDto>;

export const SecondStepDto = z.object({
  challengeId: z.uuid(),
  code: SecondStepCode,
});
export type SecondStepDto = z.infer<typeof SecondStepDto>;

export const ConfirmTotpDto = z.object({
  setupId: z.uuid(),
  code: SecondStepCode,
});
export type ConfirmTotpDto = z.infer<typeof ConfirmTotpDto>;

export const UseRecoveryCodesDto = z.object({ setId: z.uuid() });

/** Any text: a link that was cut off gets the same answer as one that has ended. */
export const UndoSecondStepDto = z.object({ token: z.string() });

/** `totp` also takes a recovery code. */
export const FreshAuthDto = z.discriminatedUnion("method", [
  z.object({ method: z.literal("totp"), code: SecondStepCode }),
  z.object({ method: z.literal("email"), challengeId: z.uuid(), code: SignInCode }),
]);
export type FreshAuthDto = z.infer<typeof FreshAuthDto>;

export const RefreshDto = z.object({
  refreshToken: z.string().min(20),
});
export type RefreshDto = z.infer<typeof RefreshDto>;
