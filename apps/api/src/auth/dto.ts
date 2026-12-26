// Request DTOs validated with zod.

import { EmailAddress, SecondStepCode, SignInCode } from "@familia/domain";
import { z } from "zod";

export const StartChallengeDto = z.object({
  email: EmailAddress,
});
export type StartChallengeDto = z.infer<typeof StartChallengeDto>;

export const VerifySignupDto = z.object({
  challengeId: z.uuid(),
  code: SignInCode,
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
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
