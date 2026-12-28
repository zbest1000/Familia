// Checkups: what a person can say about them, and what the API answers. The rules and the
// schedule are in @familia/checkups. Pages get only what the API lets them show.

import { PartialDate, isPartialDateValue } from "./common.js";
import { canBeSeen, hasHiddenCharacters } from "./limits.js";
import { z } from "./zod.js";

/** The checkups that we know a rule for. An ID stays the same for good: it is saved. */
export const CheckupRuleId = z.enum([
  "blood_pressure",
  "cervical",
  "mammogram",
  "colorectal",
  "lung",
  "prostate",
  "diabetes",
  "bone_density",
  "aortic_aneurysm",
  "eye_exam",
  "dental",
  "hiv",
  "hepatitis_c",
  "chlamydia_gonorrhea",
  "chlamydia_gonorrhea_older",
  "syphilis",
  "hiv_regular",
]);
export type CheckupRuleId = z.infer<typeof CheckupRuleId>;

/** Which test it was, where the time until the next one depends on it. */
export const CheckupTest = z.enum([
  "cytology",
  "hpv",
  "cotest",
  "fit",
  "gfobt",
  "stool_dna",
  "colonoscopy",
  "ct_colonography",
  "sigmoidoscopy",
]);
export type CheckupTest = z.infer<typeof CheckupTest>;

export const CheckupStatus = z.enum([
  "overdue",
  "due",
  "upcoming",
  "up_to_date",
  /** Only a talk with a doctor can say it. Never due by itself. */
  "discuss",
  "needs_info",
  "not_applicable",
  /** Something of the person's own, for which nobody gave a date or an interval. */
  "no_schedule",
]);
export type CheckupStatus = z.infer<typeof CheckupStatus>;

/** What a rule looks at. */
export const CheckupFact = z.enum([
  "age",
  "female_at_birth",
  "male_at_birth",
  "cervix",
  "breasts",
  "prostate",
  "ever_smoked",
  "pack_years",
  "smokes_or_stopped",
  "bmi",
  "sexually_active",
  "higher_chance",
  /** Own cancer, a gene or a relative's cancer. It never says which, because of who may look. */
  "cancer_history",
]);
export type CheckupFact = z.infer<typeof CheckupFact>;

/** Why a checkup is there or not. `ask`: the rule doesn't say it for this person. */
export type CheckupReason = {
  fact: CheckupFact;
  outcome: "yes" | "no" | "ask";
  /** The person's age or body mass index. */
  value?: number;
  /** The ages that the rule is for, both included. */
  from?: number;
  to?: number;
};

/** What we would have to know. */
export type CheckupMissing = {
  fact: CheckupFact;
  answer: "not_answered" | "unknown" | "declined";
};

export type CheckupSource = {
  organization: string;
  title: string;
  url: string;
  /** When it was published, as far as it is known: "2021-04-27" or "2025". */
  date: string;
};

/** How long until the next one, in months. Without `to`, it is never late. */
export type CheckupInterval = { from: number; to: number | null };

export type CheckupDate = {
  id: string;
  on: NonNullable<PartialDate>;
  test: CheckupTest | null;
};

export type Checkup = {
  /** A rule's ID, or that of a checkup that the person added. */
  id: string;
  rule: CheckupRuleId | null;
  /** Only of one that the person added. */
  name: string | null;
  /** Its name may be one that others should not see. */
  isSensitive: boolean;
  section: "general" | "sexual" | "own";
  status: CheckupStatus;
  /** When the next one is due, as YYYY-MM-DD. */
  next: string | null;
  /** Who says so. */
  nextFrom: "rule" | "own_interval" | "own_date" | null;
  /** What the rule says about the time between two, if it says one time for this person. */
  every: CheckupInterval | "once" | null;
  /** The newest first. */
  done: CheckupDate[];
  /** What the person's doctor told them. It goes before the rule. */
  ownIntervalMonths: number | null;
  ownNextOn: string | null;
  isHidden: boolean;
  reasons: CheckupReason[];
  missing: CheckupMissing[];
  /** The tests to choose from, where it matters. */
  tests: CheckupTest[];
  sources: CheckupSource[];
  /** Whether a doctor has reviewed the rule. If not, say so. Without a rule, it is false. */
  isReviewed: boolean;
};

export type SexualHealthCheckups = {
  isOn: boolean;
  isSexuallyActive: boolean | null;
  hasHigherChance: boolean | null;
};

/** What every route about checkups returns. */
export type Checkups = {
  /**
   * Whether there are suggestions. Without them, only what the person recorded is there:
   * because no doctor has reviewed the rules yet, or because they are for the US only.
   */
  suggestions: "shown" | "not_reviewed" | "other_country";
  /** Rules that no doctor has reviewed are among them. Say so at the top too. */
  hasUnreviewed: boolean;
  sexualHealth: SexualHealthCheckups;
  checkups: Checkup[];
};

// ─── What can be sent ─────────────────────────────────────────────────────

export const MOST_OWN_CHECKUPS = 50;
export const MOST_CHECKUP_DATES = 200;
export const MOST_INTERVAL_MONTHS = 240;
export const CHECKUP_NAME_LIMIT = 100;

const Day = z.string().refine((value) => isPartialDateValue(value, "day"), "a day");
const IntervalMonths = z.int().min(1).max(MOST_INTERVAL_MONTHS);
/** A rule, or the ID of a checkup that the person added. */
const CheckupId = z.union([CheckupRuleId, z.uuid()]);

export const NewCheckupDate = z.strictObject({
  checkup: CheckupId,
  on: PartialDate.unwrap(),
  test: CheckupTest.nullable().default(null),
  /** The day that their doctor gave them for the next one, if they did. */
  nextOn: Day.nullable().optional(),
});
export type NewCheckupDate = z.infer<typeof NewCheckupDate>;

/** What is left out stays as it is, and null empties it. */
export const CheckupChanges = z.strictObject({
  checkup: CheckupId,
  intervalMonths: IntervalMonths.nullable().optional(),
  nextOn: Day.nullable().optional(),
  isHidden: z.boolean().optional(),
});
export type CheckupChanges = z.infer<typeof CheckupChanges>;

export const NewCheckup = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(CHECKUP_NAME_LIMIT)
    .refine(canBeSeen, "write something that can be seen")
    .refine((name) => !hasHiddenCharacters(name), "no characters that nobody can see"),
  intervalMonths: IntervalMonths.nullable().default(null),
  nextOn: Day.nullable().default(null),
});
export type NewCheckup = z.infer<typeof NewCheckup>;

export const SexualHealthChanges = z.strictObject({
  isOn: z.boolean().optional(),
  isSexuallyActive: z.boolean().nullable().optional(),
  hasHigherChance: z.boolean().nullable().optional(),
});
export type SexualHealthChanges = z.infer<typeof SexualHealthChanges>;
