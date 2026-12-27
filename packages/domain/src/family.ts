import { Confidence, Iso8601, Uuid } from "./common.js";
import { z } from "./zod.js";

// Family relationships â€” dual-graph model from docs/05_PERMISSION_MATRIX.md.
// Social/legal relationships drive access; biological relationships drive hereditary logic.

// What one person is to another. None says whether they are related by blood: that is
// `biologicalLink`, which each person answers for themselves, if they want to.
export const RelationshipType = z.enum([
  "parent",
  "child",
  "sibling",
  "half_sibling",
  "cousin",
  "aunt_uncle",
  "niece_nephew",
  "grandparent",
  "grandchild",
  "spouse",
  "partner",
  "adoptive_parent",
  "adopted_child",
  "step_parent",
  "step_child",
  "foster_parent",
  "foster_child",
  "guardian",
  "legal_dependent",
  "caregiver",
  "care_recipient",
  "custom", // something else
  "not_said",
]);
export type RelationshipType = z.infer<typeof RelationshipType>;

/** What someone answers about a person in their family. "not_sure" is not "not_said". */
export const RelationshipAnswer = z.enum([...RelationshipType.options, "not_sure"]);
export type RelationshipAnswer = z.infer<typeof RelationshipAnswer>;

export const RelationshipVisibility = z.enum([
  "private", // Only the relator sees this edge
  "visible_to_family", // Other family members can see this edge
  "visible_only_to_both", // Only the two endpoints see it
]);
export type RelationshipVisibility = z.infer<typeof RelationshipVisibility>;

export const FamilyRelationship = z.object({
  id: Uuid,
  // The user who owns this view of the relationship.
  userId: Uuid,
  // The connected person â€” either a real account or a ghost profile.
  relatedUserId: Uuid.nullable(),
  relatedProfileGhostId: Uuid.nullable(),
  // Null if they only muted the person.
  type: RelationshipAnswer.nullable(),
  // Whether there's a confirmed biological link, with confidence (0..1).
  // Drives hereditary alert routing â€” see docs/05 Â§6 and docs/13 Â§3.
  // Null if they did not say. Shown to nobody else.
  biologicalLink: z.boolean().nullable(),
  biologicalConfidence: Confidence,
  visibility: RelationshipVisibility,
  // Optional: user has chosen not to receive alerts from this person.
  doNotAlert: z.boolean().default(false),
  // Optional: this relative's death.
  deceased: z.boolean().default(false),
  deceasedAt: Iso8601.nullable(),
  notes: z.string().nullable(),
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type FamilyRelationship = z.infer<typeof FamilyRelationship>;
