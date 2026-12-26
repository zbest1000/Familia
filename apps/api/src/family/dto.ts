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
