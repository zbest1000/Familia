// What people type to sign in. Shared, so that every client and the API read it
// the same way.

import { z } from "./zod.js";

/** Stored, compared and counted in this form only: one mailbox, one account. */
export const EmailAddress = z.string().trim().toLowerCase().pipe(z.email());
export type EmailAddress = z.infer<typeof EmailAddress>;

/** For long codes. Without 0, O, 1, I and L, which are easily confused. */
// eslint-disable-next-line no-secrets/no-secrets -- an alphabet, not a secret
export const SIGN_IN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Removes spaces and hyphens, and ignores case. */
export function normalizeSignInCode(typed: string): string {
  return typed.replace(/[\s\-\u2010-\u2015]/g, "").toUpperCase();
}

/**
 * An eight-digit code, or the 12-character one sent after many wrong guesses.
 * Clients must accept both, and never say which one to expect.
 */
export const SignInCode = z
  .string()
  .max(40)
  .transform(normalizeSignInCode)
  .pipe(z.string().regex(/^(?:\d{8}|[2-9A-HJKMNP-Z]{12})$/));
export type SignInCode = z.infer<typeof SignInCode>;

const DIGITS = "0123456789";
export const RECOVERY_CODE_LENGTH = 20;

const onlyHas = (alphabet: string, code: string) => [...code].every((c) => alphabet.includes(c));

export type SecondStepCodeKind = "authenticator" | "authenticatorPair" | "recovery";

/** Which code this is, or null if it is none. Expects it normalised. */
export function secondStepCodeKind(code: string): SecondStepCodeKind | null {
  if (code.length === 6 && onlyHas(DIGITS, code)) return "authenticator";
  if (code.length === 12 && onlyHas(DIGITS, code)) return "authenticatorPair";
  const isRecovery = code.length === RECOVERY_CODE_LENGTH && onlyHas(SIGN_IN_CODE_ALPHABET, code);
  return isRecovery ? "recovery" : null;
}

/**
 * For the second sign-in step: a code from an authenticator app, two in a row
 * (asked for after many wrong ones), or a recovery code.
 */
export const SecondStepCode = z
  .string()
  .max(60)
  .transform(normalizeSignInCode)
  .refine((code) => secondStepCodeKind(code) !== null);
export type SecondStepCode = z.infer<typeof SecondStepCode>;
