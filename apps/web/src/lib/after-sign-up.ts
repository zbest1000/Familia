// The way of a new account after the page that made it, in this one place.

import { withNext } from "@/lib/safe-next";

/**
 * The first page after there is an account. The family step comes here, before the health
 * questions: `familyEnabled ? withNext("/setup/family", next) : toHealthQuestions(next)`.
 */
export const afterAccount = (next: string): string => toHealthQuestions(next);

/** The health questions, which lead on to `next`. Only new accounts come here by themselves. */
export const toHealthQuestions = (next: string): string =>
  withNext("/setup/health/1", isSetup(next) ? "/home" : next);

/** Someone who signed up instead of signing in again would come round in a circle. */
export const isSetup = (next: string): boolean => /^\/setup(\/|$)/.test(next);
