import { CARE_TEAM_LIMITS, Iso8601, Uuid, webAddress } from "@familia/domain";
import { z } from "zod";

import { visibleText } from "../common/visible-text";

// A missing key leaves the field as it is, and null empties it. So does a text that is only
// spaces.
const text = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .transform((value) => value || null)
    .nullable()
    .optional();

const Fields = z.object({
  name: visibleText(CARE_TEAM_LIMITS.name),
  role: text(CARE_TEAM_LIMITS.role),
  practice: text(CARE_TEAM_LIMITS.practice),
  phone: text(CARE_TEAM_LIMITS.phone),
  address: text(CARE_TEAM_LIMITS.address),
  // Only a website, because the page makes a link of it.
  portalUrl: text(CARE_TEAM_LIMITS.portalUrl).transform((typed, ctx) => {
    if (!typed) return typed;
    const address = webAddress(typed);
    // Signs that an address can't have get longer in it.
    if (address && address.length <= CARE_TEAM_LIMITS.portalUrl) return address;
    ctx.addIssue({ code: "custom", message: "not the address of a website" });
    return z.NEVER;
  }),
  notes: text(CARE_TEAM_LIMITS.notes),
  isPrimary: z.boolean().optional(),
});

/** Sent again with the same `draftId`, it is saved only once. */
export const NewCareTeamMemberDto = Fields.extend({ draftId: Uuid.optional() });
export type NewCareTeamMemberDto = z.infer<typeof NewCareTeamMemberDto>;

/** `ifUpdatedAt` is the `updatedAt` of the entry that the change was made from. */
export const UpdateCareTeamMemberDto = Fields.partial().extend({ ifUpdatedAt: Iso8601.optional() });
export type UpdateCareTeamMemberDto = z.infer<typeof UpdateCareTeamMemberDto>;
