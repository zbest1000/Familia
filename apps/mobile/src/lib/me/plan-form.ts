// What the form for an insurance plan holds, and what is sent of it. Without any screen.

import { t, type CopyKey } from "@familia/copy";
import {
  endsBeforeStart,
  NO_DATE,
  partsOfDate,
  PLAN_LIMITS,
  toPartialDate,
  type DateParts,
  type InsurancePlan,
  type PlanType,
  type RelationToHolder,
} from "@familia/domain";

import { whyNotWhole, whyWrongText } from "./fields";
import { changedIn } from "./versions";

import type { Picked } from "../../records/picked";
import type { InsurancePlanInput } from "@familia/sdk";

export const TYPES = ["medical", "dental", "vision", "pharmacy", "other"] as const;
export const RELATIONS = ["self", "spouse", "child", "other"] as const;
/** The texts, in the order of the screen. */
export const PLAN_TEXTS = [
  ...(["insurer", "planName", "memberId", "groupNumber", "holderName"] as const),
  ...(["memberPhone", "providerPhone", "rxBin", "rxPcn", "pharmacyPhone"] as const),
  ...(["deductible", "outOfPocketMax", "copays"] as const),
];
export type PlanText = (typeof PLAN_TEXTS)[number];

/** The document that the plan has now, and a photo that was chosen and isn't uploaded yet. */
export type PlanPhoto = { id: string | null; file: Picked | null };

export type PlanValues = Record<PlanText, string> & {
  type: PlanType | null;
  relationToHolder: RelationToHolder | null;
  startsOn: DateParts;
  endsOn: DateParts;
  /** Named as the sides of `PLAN_SIDES`. */
  front: PlanPhoto;
  back: PlanPhoto;
  /** They want it to be the main one of its kind. Not whether it is. */
  makeMain: boolean;
};

const partsOfDay = (day: string | null): DateParts =>
  day ? partsOfDate({ value: day, precision: "day" }) : NO_DATE;

export const planValuesOf = (plan: InsurancePlan | null): PlanValues => ({
  ...(Object.fromEntries(
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    PLAN_TEXTS.map((name) => [name, plan?.[name] ?? ""]),
  ) as Record<PlanText, string>),
  type: plan?.type ?? null,
  relationToHolder: plan?.relationToHolder ?? null,
  startsOn: partsOfDay(plan?.startsOn ?? null),
  endsOn: partsOfDay(plan?.endsOn ?? null),
  front: { id: plan?.frontPhotoId ?? null, file: null },
  back: { id: plan?.backPhotoId ?? null, file: null },
  makeMain: false,
});

export const planLabel = (name: PlanText | "startsOn" | "endsOn" | "type"): string =>
  t("en", `insurance.${name}` satisfies CopyKey);

/** For the sentence that says what is wrong, also while the field is in a fold that is closed. */
export const PLAN_LABELS = Object.fromEntries(
  ([...PLAN_TEXTS, "startsOn", "endsOn", "type"] as const).map((name) => [name, planLabel(name)]),
);

/** The first thing that the API would refuse. */
export function checkPlan(values: PlanValues) {
  if (!values.type) return { field: "type" as const, message: t("en", "insurance.type.needed") };
  if (!values.insurer.trim()) {
    return { field: "insurer" as const, message: t("en", "insurance.insurer.needed") };
  }
  for (const field of PLAN_TEXTS) {
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
    const message = whyWrongText(planLabel(field), values[field], PLAN_LIMITS[field]);
    if (message) return { field, message };
  }
  for (const field of ["startsOn", "endsOn"] as const) {
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    const message = whyNotWhole(values[field], t("en", "date.notWhole"));
    if (message) return { field, message };
  }
  const { startsOn, endsOn } = daysOf(values);
  if (endsBeforeStart({ startsOn, endsOn })) {
    return { field: "endsOn" as const, message: t("en", "insurance.endsBeforeStart") };
  }
  return null;
}

const daysOf = ({ startsOn, endsOn }: PlanValues) => ({
  startsOn: toPartialDate(startsOn)?.value ?? null,
  endsOn: toPartialDate(endsOn)?.value ?? null,
});

export type PhotoIds = { front: string | null; back: string | null };

const savedPhotos = ({ front, back }: PlanValues): PhotoIds => ({ front: front.id, back: back.id });

/** `photos` are the documents, once what was chosen is uploaded. */
export function planToSend(
  values: PlanValues,
  photos: PhotoIds = savedPhotos(values),
): InsurancePlanInput & { type: PlanType } {
  const { type, relationToHolder, insurer, makeMain } = values;
  if (!type) throw new Error("checkPlan refuses this");
  return {
    ...Object.fromEntries(
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
      PLAN_TEXTS.map((name) => [name, values[name].trim() || null]),
    ),
    ...daysOf(values),
    type,
    insurer: insurer.trim(),
    relationToHolder,
    frontPhotoId: photos.front,
    backPhotoId: photos.back,
    ...(makeMain && { isPrimary: true as const }),
  };
}

/**
 * Only what they changed. A member ID that nobody can read was empty in the form from the start,
 * so it is not sent, and what is saved is not deleted.
 */
export const planChanges = (
  values: PlanValues,
  before: InsurancePlan,
  photos?: PhotoIds,
): InsurancePlanInput =>
  changedIn<InsurancePlanInput>(planToSend(values, photos), planToSend(planValuesOf(before)));
