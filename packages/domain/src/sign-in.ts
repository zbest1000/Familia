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
