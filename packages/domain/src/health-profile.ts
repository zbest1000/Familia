// What a person says about their health that is not a record: the questions of "Your health".
//
// Each answer is one of three things, and they are never mixed up: a value, "I don't know"
// (`unknown`) or "I'd rather not say" (`declined`). A question without an entry was not answered.

import { Iso8601, PartialDate, Uuid, isPartialDateValue } from "./common.js";
import { isDenied } from "./health.js";
import { TEXT_LIMITS, canBeSeen } from "./limits.js";
import { z } from "./zod.js";

/** An answer that gives no value, and what a detail of an answer can be instead of one. */
export const NoValue = z.enum(["unknown", "declined"]);
export type NoValue = z.infer<typeof NoValue>;

/** An answer from elsewhere can have only a day, "2019-06-14", and then stays so. */
const AnsweredAt = z.union([
  Iso8601,
  z.string().refine((at) => isPartialDateValue(at, "day"), "a time or a day"),
]);

/** `at` is when they last gave the answer. The server sets it, or takes it from an import. */
export type Answer<T> =
  | { state: "answered"; value: T; at: string }
  | { state: NoValue; at: string };

const words = (max: number) =>
  z.string().trim().min(1).max(max).refine(canBeSeen, "write something that can be seen");

/**
 * Part of an answer. Left out, it was not answered, as with the questions themselves. `T` is
 * never a bare text, which could be one of the words for giving no value.
 */
const detail = <T extends z.ZodType>(value: T) => z.union([value, NoValue]).optional();

// ─── Height and weight ────────────────────────────────────────────────────

const HEIGHT_LIMITS = { cm: { min: 50, max: 280 }, in: { min: 20, max: 110 } } as const;
const WEIGHT_LIMITS = { kg: { min: 20, max: 650 }, lb: { min: 45, max: 1430 } } as const;

/** What can be typed, in each unit. The API refuses anything else. */
export const MEASURE_LIMITS = { ...HEIGHT_LIMITS, ...WEIGHT_LIMITS };
export type MeasureUnit = keyof typeof MEASURE_LIMITS;

/** At most two decimals. `toFixed` and back is exact for the numbers that can be typed. */
const isTypable = (value: number) => Number(value.toFixed(2)) === value;

const measureIn = <U extends MeasureUnit>(unit: U) => {
  // eslint-disable-next-line security/detect-object-injection -- one of our own units
  const { min, max } = MEASURE_LIMITS[unit];
  return z.strictObject({ value: z.number().min(min).max(max), unit: z.literal(unit) });
};
const typedIn = <U extends MeasureUnit>(unit: U) =>
  measureIn(unit).refine(({ value }) => isTypable(value), {
    message: "at most two decimals",
    path: ["value"],
  });

/** As the person typed it. Feet and inches are typed as inches: 5 ft 10 in is 70. */
export const TypedHeight = z.discriminatedUnion("unit", [typedIn("cm"), typedIn("in")]);
export type TypedHeight = z.infer<typeof TypedHeight>;
export const TypedWeight = z.discriminatedUnion("unit", [typedIn("kg"), typedIn("lb")]);
export type TypedWeight = z.infer<typeof TypedWeight>;

/** Typed or measured elsewhere, with all decimals that it came with: 111.506 cm. */
const AnyHeight = z.discriminatedUnion("unit", [measureIn("cm"), measureIn("in")]);
const AnyWeight = z.discriminatedUnion("unit", [measureIn("kg"), measureIn("lb")]);

/** Centimetres for lengths and kilograms for weights. Both factors are exact by definition. */
const METRIC: Record<MeasureUnit, number> = { cm: 1, in: 2.54, kg: 1, lb: 0.45359237 };

/**
 * A height or weight in another unit of the same kind, to two decimals. In the unit that it was
 * typed in, it comes back as it was typed: always convert from there, never twice.
 */
export function inUnit(typed: TypedHeight | TypedWeight, unit: "cm" | "in" | "kg" | "lb"): number {
  if (typed.unit === unit) return typed.value;
  if (Object.hasOwn(HEIGHT_LIMITS, typed.unit) !== Object.hasOwn(HEIGHT_LIMITS, unit)) {
    throw new RangeError("a height is not a weight");
  }
  // eslint-disable-next-line security/detect-object-injection -- one of our own units
  return Number(((typed.value * METRIC[typed.unit]) / METRIC[unit]).toFixed(2));
}

// ─── The other answers ────────────────────────────────────────────────────

export const Organ = z.enum(["cervix", "uterus", "ovaries", "breasts", "prostate"]);
export type Organ = z.infer<typeof Organ>;

/** Those that they have. None is an answer too: an empty list. */
const Organs = z
  .array(Organ)
  .refine((organs) => new Set(organs).size === organs.length, "each organ only once");

const MOST_CIGARETTES = 200;
const MOST_YEARS_SMOKED = 100;

/** Not after today anywhere on earth: it is tomorrow already in places 14 hours ahead. */
function isPast({ value }: { value: string }): boolean {
  const latest = new Date(Date.now() + 14 * 3_600_000).toISOString();
  return value >= "1900" && value <= latest.slice(0, value.length);
}

export const Smoking = z
  .strictObject({
    status: z.enum(["never", "former", "current"]),
    /** Cigarettes a day. */
    perDay: detail(z.int().min(1).max(MOST_CIGARETTES)),
    years: detail(z.int().min(1).max(MOST_YEARS_SMOKED)),
    /** When they stopped. */
    stopped: detail(PartialDate.unwrap().refine(isPast, "a date that has been")),
  })
  .refine(
    ({ status, perDay, years }) =>
      status !== "never" || (perDay === undefined && years === undefined),
    "someone who never smoked has no amount",
  )
  .refine(
    ({ status, stopped }) => status === "former" || stopped === undefined,
    "only someone who stopped has a date for it",
  );
export type Smoking = z.infer<typeof Smoking>;

export const HadCancer = z
  .strictObject({
    had: z.boolean(),
    /** In their own words. */
    which: detail(z.array(words(TEXT_LIMITS.cancerName)).min(1).max(20)),
  })
  .refine(({ had, which }) => had || which === undefined, "no cancer has no name");
export type HadCancer = z.infer<typeof HadCancer>;

/** A gene that raises the risk of cancer. */
export const RiskGene = z
  .strictObject({
    has: z.boolean(),
    /** An object, so that a gene typed as "unknown" is not taken for "I don't know". */
    which: detail(z.strictObject({ name: words(TEXT_LIMITS.geneName) })),
  })
  .refine(({ has, which }) => has || which === undefined, "no gene has no name");
export type RiskGene = z.infer<typeof RiskGene>;

/** "I have none." Someone who has some adds them as records instead. */
const None = z.literal(true);

const VALUES = {
  organs: Organs,
  noAllergies: None,
  noMedications: None,
  noConditions: None,
  smoking: Smoking,
  hadCancer: HadCancer,
  riskGene: RiskGene,
  familyHistoryNone: None,
} as const;

const answerTo = <T extends z.ZodType>(value: T) =>
  z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("answered"), value }),
    z.strictObject({ state: NoValue }),
  ]);
const measured = <T extends z.ZodType>(typed: T) =>
  z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("answered"), typed }),
    z.strictObject({ state: NoValue }),
  ]);

/** Saved with the account, where there is no date for it. */
const BirthSex = z.enum(["female", "male", "intersex"]);

/** What can be sent. The server adds the date, and the height or weight in cm or kg. */
export const HealthAnswersInput = z.strictObject({
  sexAtBirth: answerTo(BirthSex).optional(),
  organs: answerTo(VALUES.organs).optional(),
  heightCm: measured(TypedHeight).optional(),
  weightKg: measured(TypedWeight).optional(),
  noAllergies: answerTo(VALUES.noAllergies).optional(),
  noMedications: answerTo(VALUES.noMedications).optional(),
  noConditions: answerTo(VALUES.noConditions).optional(),
  smoking: answerTo(VALUES.smoking).optional(),
  hadCancer: answerTo(VALUES.hadCancer).optional(),
  riskGene: answerTo(VALUES.riskGene).optional(),
  familyHistoryNone: answerTo(VALUES.familyHistoryNone).optional(),
});
export type HealthAnswersInput = z.infer<typeof HealthAnswersInput>;

/** What an import can bring. Sex at birth comes with the person instead. */
export const ImportedHealthAnswers = HealthAnswersInput.omit({ sexAtBirth: true }).extend({
  heightCm: measured(AnyHeight).optional(),
  weightKg: measured(AnyWeight).optional(),
});
export type ImportedHealthAnswers = z.infer<typeof ImportedHealthAnswers>;

export const AnswerKey = HealthAnswersInput.keyof();
export type AnswerKey = z.infer<typeof AnswerKey>;

const savedAnswerTo = <T extends z.ZodType>(value: T) =>
  z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("answered"), value, at: AnsweredAt }),
    z.strictObject({ state: NoValue, at: AnsweredAt }),
  ]);
const savedMeasure = <T extends z.ZodType>(typed: T) =>
  z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("answered"), value: z.number(), typed, at: AnsweredAt }),
    z.strictObject({ state: NoValue, at: AnsweredAt }),
  ]);

/** All that someone answered. */
export const HealthAnswers = z.strictObject({
  /** Without a date, because the account does not keep one. */
  sexAtBirth: answerTo(BirthSex).optional(),
  organs: savedAnswerTo(VALUES.organs).optional(),
  /** `value` is in cm or kg. `typed` is what they typed or what was imported: show and export it. */
  heightCm: savedMeasure(AnyHeight).optional(),
  weightKg: savedMeasure(AnyWeight).optional(),
  noAllergies: savedAnswerTo(VALUES.noAllergies).optional(),
  noMedications: savedAnswerTo(VALUES.noMedications).optional(),
  noConditions: savedAnswerTo(VALUES.noConditions).optional(),
  smoking: savedAnswerTo(VALUES.smoking).optional(),
  hadCancer: savedAnswerTo(VALUES.hadCancer).optional(),
  riskGene: savedAnswerTo(VALUES.riskGene).optional(),
  familyHistoryNone: savedAnswerTo(VALUES.familyHistoryNone).optional(),
});
export type HealthAnswers = z.infer<typeof HealthAnswers>;

/** What someone would not expect to see shared: labelled as sensitive wherever it goes. */
export const SENSITIVE_ANSWERS: ReadonlySet<AnswerKey> = new Set<AnswerKey>([
  "hadCancer",
  "riskGene",
  "familyHistoryNone",
]);

/** The statements that there is nothing to list, and what each of them is about. */
export const NONE_STATEMENTS = {
  noAllergies: "allergy",
  noMedications: "medication",
  noConditions: "condition",
  familyHistoryNone: "family_history",
} as const satisfies Partial<Record<AnswerKey, string>>;
export const NoneStatement = AnswerKey.extract([
  "noAllergies",
  "noMedications",
  "noConditions",
  "familyHistoryNone",
]);
export type NoneStatement = z.infer<typeof NoneStatement>;

/**
 * Whether "I have none" can't stand beside this record. More than what `isCurrent` lists: a
 * paused medicine and a condition in remission are also something that the person has.
 *
 * The database decides by the same rule, in app.is_against_none().
 */
export function isAgainstNone(record: {
  status: string;
  verificationStatus?: string | undefined;
}): boolean {
  const { status, verificationStatus = "" } = record;
  const counts = ["active", "unknown", "paused", "in_remission"].includes(status);
  return counts && !isDenied({ verificationStatus });
}

/** The screens of "Your health", counted from 1. */
export const HEALTH_SCREENS = 7;

// ─── Family history ───────────────────────────────────────────────────────

/** A parent, sibling or child. The last three are for those who'd rather not say more. */
export const Relative = z.enum([
  "mother",
  "father",
  "sister",
  "brother",
  "daughter",
  "son",
  "parent",
  "sibling",
  "child",
]);
export type Relative = z.infer<typeof Relative>;

export const FamilyCondition = z.enum(["breast", "ovarian", "colorectal"]);
export type FamilyCondition = z.infer<typeof FamilyCondition>;

/** A cancer that a relative had. It never says who the relative is. */
export const FamilyHistoryInput = z.strictObject({
  relative: Relative,
  condition: FamilyCondition,
  /** In years. Null is "not answered". */
  ageAtDiagnosis: z
    .union([z.int().min(1).max(120), NoValue])
    .nullable()
    .default(null),
});
export type FamilyHistoryInput = z.infer<typeof FamilyHistoryInput>;

export const FamilyHistoryEntry = z.object({
  id: Uuid,
  profileId: Uuid,
  ...FamilyHistoryInput.shape,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type FamilyHistoryEntry = z.infer<typeof FamilyHistoryEntry>;

/** The most entries that one person can have. */
export const MOST_FAMILY_HISTORY = 50;

/** What GET and PATCH health-profile return. */
export type HealthProfile = {
  profileId: string;
  answers: HealthAnswers;
  familyHistory: FamilyHistoryEntry[];
  /** The screens that were shown, from 1 to HEALTH_SCREENS. */
  seenScreens: number[];
  promptDismissedAt: string | null;
  /**
   * Answers that a record ended which did not come from the person, such as an import. They
   * stay here until the person has seen it, or answers again.
   */
  endedAnswers: NoneStatement[];
};

/** What saving a record returns besides, if it ended an answer. */
export type EndsAnswers = { endedAnswers?: NoneStatement[] };
