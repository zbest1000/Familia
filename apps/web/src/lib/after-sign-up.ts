// The way of a new account after the page that made it, in this one place.

import { withNext } from "@/lib/safe-next";
import { CONFIRM_PAGE } from "@/lib/teen/pages";

/**
 * The first page after there is an account. The family step leads on to the health questions.
 * A teen waits for whoever made the account to confirm theirs, so that comes before it all.
 */
export const afterAccount = (next: string, familyEnabled: boolean): string => {
  if (next === CONFIRM_PAGE) return next;
  return familyEnabled ? withNext("/setup/family", next) : toHealthQuestions(next);
};

/** Where the family step leads in the end. What /join is for is done on that step. */
export const afterFamily = (next: string): string => (/^\/join\b/.test(next) ? "/home" : next);

/** The health questions, which lead on to `next`. Only new accounts come here by themselves. */
export const toHealthQuestions = (next: string): string =>
  withNext("/setup/health/1", isSetup(next) ? "/home" : next);

/** Someone who signed up instead of signing in again would come round in a circle. */
export const isSetup = (next: string): boolean => /^\/setup(\/|$)/.test(next);
