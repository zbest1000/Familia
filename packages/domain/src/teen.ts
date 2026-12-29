// The rules for people from 13 to 17: who may have an account, what they need for it, what is
// off for them, and what the grown-up who confirmed them can see. All of it is decided here.
//
// None of it has been checked by a lawyer. Each value that needs one says so, and until
// `TEEN_RULES_ARE_REVIEWED` is true, nobody under 18 can sign up outside the test version.
// The database has the ages too: app.age_group(). teen-accounts.test.ts in the API compares them.

import { type CountryCode } from "./country.js";
import { todayIn } from "./days.js";
import { type RelationshipType } from "./family.js";
import { ageOn } from "./user.js";
import { z } from "./zod.js";

/** Set this to true only when a privacy lawyer has answered the questions below. */
export const TEEN_RULES_ARE_REVIEWED: boolean = false;

/**
 * Questions for a lawyer:
 * - From which age may someone have an account? In the US, COPPA sets 13. In Europe, GDPR
 *   article 8 lets each country choose from 13 to 16.
 * - From which age does someone need no guardian? Health and consent laws differ by country, and
 *   in some US states a teen may agree to some care alone.
 */
export const TEEN_AGES = { from: 13, adult: 18 } as const;

/** Where people from 13 to 17 can sign up. A question for a lawyer, for each other country. */
export const TEEN_COUNTRIES: readonly CountryCode[] = ["US"];

export type AgeGroup = "too_young" | "teen" | "adult";

/** On the day that it is where the person is, or in UTC if their time zone is not known. */
export function ageGroup(
  dateOfBirth: string,
  timeZone: string | null | undefined,
  now: Date = new Date(),
): AgeGroup {
  const age = ageOn(dateOfBirth, todayIn(timeZone, now));
  if (age >= TEEN_AGES.adult) return "adult";
  return age >= TEEN_AGES.from ? "teen" : "too_young";
}

/** Whether someone from 13 to 17 can sign up here, once a guardian has confirmed. */
export const teensCanSignUp = (country: string, setting: { testersOnly: boolean }): boolean =>
  (TEEN_RULES_ARE_REVIEWED || setting.testersOnly) &&
  TEEN_COUNTRIES.some((open) => open === country);

/**
 * What a teen with a confirmed guardian can use. The database also refuses what is off. What
 * is not listed here is as for everyone.
 */
const TEEN_FEATURES = {
  /** Off: the other system may show the guardian's account, or have rules of its own. */
  connect_health_system: false,
  /** The card that opens with a code, also for strangers. It can save a life. */
  emergency_code: true,
  // Both are private, from the guardian as from everyone.
  pregnancy: true,
  period_calendar: true,
} as const;
export type TeenFeature = keyof typeof TEEN_FEATURES;

// eslint-disable-next-line security/detect-object-injection -- one of a few names
export const teenMay = (feature: TeenFeature): boolean => TEEN_FEATURES[feature];

/** What the guardian is to the teen. Who counts as one is a question for a lawyer. */
export const GuardianRelationship = z.enum([
  "parent",
  "step_parent",
  "adoptive_parent",
  "foster_parent",
  "grandparent",
  "guardian",
]);
export type GuardianRelationship = z.infer<typeof GuardianRelationship>;

/** What the teen is to them, for when both are adults. */
export const RELATIONSHIP_BACK = {
  parent: "child",
  step_parent: "step_child",
  adoptive_parent: "adopted_child",
  foster_parent: "foster_child",
  grandparent: "grandchild",
  guardian: "legal_dependent",
} as const satisfies Record<GuardianRelationship, RelationshipType>;

/** Always, and without asking the teen again. Nothing else. */
export const GUARDIAN_ALWAYS_SEES = ["name", "age", "emergency_card"] as const;

/**
 * The version of what a guardian says when they confirm, which is in @familia/copy as
 * "teen.confirm.statement". Change it whenever that text changes: it is kept with the link.
 */
export const GUARDIAN_STATEMENT = "2026-12-28";

export const GuardianNoticeKind = z.enum([
  /** To the teen: someone confirmed. */
  "confirmed",
  /** To the teen: the guardian ended it, so the account is paused. */
  "ended",
  /** To the teen: the guardian can't be one any more, so the account is paused. */
  "guardian_gone",
  /** To the teen, on their 18th birthday. */
  "grown_up",
  /** To the guardian, on that day. */
  "teen_grown_up",
]);
export type GuardianNoticeKind = z.infer<typeof GuardianNoticeKind>;
