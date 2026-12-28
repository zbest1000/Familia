import { Iso8601, isPartialDateValue, RecordSource, Uuid } from "./common.js";
import { z } from "./zod.js";

// Insurance plans, as the person copies them from their cards. Nothing here is looked up.

export const PlanType = z.enum(["medical", "dental", "vision", "pharmacy", "other"]);
export type PlanType = z.infer<typeof PlanType>;

/**
 * What the person is to whoever holds the plan, as insurers ask it: "child" if a parent holds it.
 */
export const RelationToHolder = z.enum(["self", "spouse", "child", "other"]);
export type RelationToHolder = z.infer<typeof RelationToHolder>;

/** A calendar day: "2026-01-31". */
export const PlanDay = z
  .string()
  .refine((day) => day >= "1900" && isPartialDateValue(day, "day"), "not a day that exists");

/** The most characters in each field, after trimming. As TEXT_LIMITS. */
export const PLAN_LIMITS = {
  insurer: 120,
  planName: 120,
  holderName: 120,
  memberId: 60,
  groupNumber: 60,
  rxBin: 20,
  rxPcn: 20,
  memberPhone: 60,
  providerPhone: 60,
  pharmacyPhone: 60,
  deductible: 200,
  outOfPocketMax: 200,
  copays: 400,
} as const;

const said = z.string().nullable();

export const InsurancePlan = z.object({
  id: Uuid,
  profileId: Uuid,
  type: PlanType,
  /** The one of its type that is used first. There is at most one. */
  isPrimary: z.boolean(),
  insurer: z.string(),
  planName: said,
  relationToHolder: RelationToHolder.nullable(),
  holderName: said,
  /** A national health number too. Encrypted in the database, and never in a list or a log. */
  memberId: said,
  /** One is saved, but nobody can read it any more. `memberId` is null, until it's typed again. */
  memberIdUnreadable: z.boolean(),
  groupNumber: said,
  rxBin: said,
  rxPcn: said,
  /** For members, for doctors' offices and for pharmacies. */
  memberPhone: said,
  providerPhone: said,
  pharmacyPhone: said,
  startsOn: said,
  endsOn: said,
  /** What the plan costs, in the person's own words. */
  deductible: said,
  outOfPocketMax: said,
  copays: said,
  /** Documents in the person's vault. */
  frontPhotoId: Uuid.nullable(),
  backPhotoId: Uuid.nullable(),
  source: RecordSource,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type InsurancePlan = z.infer<typeof InsurancePlan>;

/** In a list: only the end of the member ID, or "" if there is one that is too short for that. */
export type ListedPlan = Omit<InsurancePlan, "memberId"> & { memberIdEnd: string | null };

/** The kinds of picture that every browser can show. */
export const PLAN_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PLAN_SIDES = ["front", "back"] as const;
export type PlanSide = (typeof PLAN_SIDES)[number];

const SHOWN_AT_END = 4;

/**
 * What a list shows of a member ID: its last four letters and digits. Nothing of one so short
 * that this would be half of it or more.
 */
export function endOfMemberId(memberId: string | null): string | null {
  if (!memberId) return null;
  const plain = [...memberId.replace(/[^\p{L}\p{N}]/gu, "")];
  return plain.length > SHOWN_AT_END * 2 ? plain.slice(-SHOWN_AT_END).join("") : "";
}

type PlanDates = { startsOn: string | null; endsOn: string | null };

/** The last day still counts. `today` is the day where the person is. */
export function planTiming({ startsOn, endsOn }: PlanDates, today: string) {
  if (endsOn && endsOn < today) return "ended";
  return startsOn && startsOn > today ? "notStarted" : "current";
}

export const endsBeforeStart = ({ startsOn, endsOn }: PlanDates): boolean =>
  !!startsOn && !!endsOn && endsOn < startsOn;

/**
 * The number that a phone can dial, from what is printed on a card. Null if it isn't one plain
 * number, such as "1-800-HEALTH" or two numbers, also with a slash. An extension at the end is
 * left out, and so is the "(0)" after a country code, which is only for calls inside the country.
 */
export function dialable(phone: string): string | null {
  const printed = phone.trim().replace(/[\s,;]*(ext\.?|extension|x|#)\s*\d{1,6}$/i, "");
  const main = printed.startsWith("+") ? printed.replace(/\(\s*0\s*\)/, "") : printed;
  if (!/^\+?[\d\s().\-\u2010-\u2015]+$/.test(main)) return null;
  const digits = main.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 15) return null;
  return `${main.startsWith("+") ? "+" : ""}${digits}`;
}
