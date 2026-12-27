import { RelationshipType, TEXT_LIMITS } from "@familia/domain";
import { z } from "zod";

import { visibleText } from "../common/visible-text";

// An invite connects two people and nothing more, so neither side can send a sharing
// preset. Strict, because someone who asks for one must not think that they got it.
export const CreateInviteDto = z.strictObject({
  /** What the other person is to the sender. */
  proposedRelationship: RelationshipType,
  /** Left out by someone who is not sure, or would rather not say. */
  proposedBiologicalLink: z.boolean().optional(),
});
export type CreateInviteDto = z.infer<typeof CreateInviteDto>;

export const AcceptInviteDto = z.strictObject({
  // Recipient may pin down the relationship if it doesn't match what was proposed.
  acceptedRelationship: RelationshipType.optional(),
  /** What the recipient says themselves. They are not told what the sender said. */
  biologicalLink: z.boolean().optional(),
});
export type AcceptInviteDto = z.infer<typeof AcceptInviteDto>;

/** The version of the text that they were shown. Strict, as nothing else is agreed to here. */
const ShowNameAndAge = z.strictObject({ family_name_age: z.string().max(40) });
/**
 * What comes after the # in a link. One that can't be right, in whatever form, gets the same
 * answer as an old one: "" is the token of no link.
 */
const LinkToken = z.string().max(200).catch("");

export const CreateFamilyDto = z.object({
  name: visibleText(TEXT_LIMITS.familyName),
  accept: ShowNameAndAge,
});
export type CreateFamilyDto = z.infer<typeof CreateFamilyDto>;

export const PreviewFamilyDto = z.object({ token: LinkToken });

export const AskToJoinDto = z.object({ token: LinkToken, accept: ShowNameAndAge });
export type AskToJoinDto = z.infer<typeof AskToJoinDto>;

export const AnswerRequestDto = z.object({ approve: z.boolean() });
export const OfferFamilyDto = z.object({ userId: z.uuid() });
export const AnswerOfferDto = z.object({ accept: z.boolean() });

export const CreateAlertDto = z.object({
  type: z.enum(["hereditary_risk", "general_health_update", "wellness_trend", "emergency"]),
  topic: visibleText(TEXT_LIMITS.alertTopic),
  recipientUserIds: z.array(z.uuid()).min(1).max(50),
  disclosureMode: z
    .enum(["anonymous", "relationship_only", "partial", "identified"])
    .default("identified"),
  personalNote: z.string().max(2000).optional(),
});
export type CreateAlertDto = z.infer<typeof CreateAlertDto>;
