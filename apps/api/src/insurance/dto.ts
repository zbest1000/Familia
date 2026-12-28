import { Iso8601, PLAN_LIMITS, PlanDay, RelationToHolder, PlanType, Uuid } from "@familia/domain";
import { z } from "zod";

import { visibleText } from "../common/visible-text";

/** Null or nothing to see empties the field, and a missing key leaves it as it is. */
const text = (field: keyof typeof PLAN_LIMITS) =>
  z
    .string()
    .trim()
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    .max(PLAN_LIMITS[field])
    .transform((said) => said || null)
    .nullable()
    .optional();

const Fields = z.object({
  type: PlanType,
  // Another one of its type becomes the main one instead. To say that none is makes no sense.
  isPrimary: z.literal(true).optional(),
  insurer: visibleText(PLAN_LIMITS.insurer),
  planName: text("planName"),
  relationToHolder: RelationToHolder.nullable().optional(),
  holderName: text("holderName"),
  memberId: text("memberId"),
  groupNumber: text("groupNumber"),
  rxBin: text("rxBin"),
  rxPcn: text("rxPcn"),
  memberPhone: text("memberPhone"),
  providerPhone: text("providerPhone"),
  pharmacyPhone: text("pharmacyPhone"),
  startsOn: PlanDay.nullable().optional(),
  endsOn: PlanDay.nullable().optional(),
  deductible: text("deductible"),
  outOfPocketMax: text("outOfPocketMax"),
  copays: text("copays"),
  frontPhotoId: Uuid.nullable().optional(),
  backPhotoId: Uuid.nullable().optional(),
});

/** Sent again with the same `draftId`, it is saved only once. */
export const NewPlanDto = Fields.extend({ draftId: Uuid.optional() });
export type NewPlanDto = z.infer<typeof NewPlanDto>;

/** `ifUpdatedAt` is the `updatedAt` of the plan that the change was made from. */
export const UpdatePlanDto = Fields.partial().extend({ ifUpdatedAt: Iso8601.optional() });
export type UpdatePlanDto = z.infer<typeof UpdatePlanDto>;

export const SideParam = z.enum(["front", "back"]);
