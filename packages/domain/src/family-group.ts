import { z } from "./zod.js";

// Families that people create and join with a link. The database holds the same states
// and limits, and applies them: see the migration "families" in apps/api/prisma.

/** How many and how long. The most characters in a family's name are in TEXT_LIMITS. */
export const FAMILY_LIMITS = {
  membersPerFamily: 30,
  familiesPerPerson: 10,
  openRequestsPerFamily: 20,
  /** How long a link works. */
  linkDays: 7,
  /** How long a request to join waits for an answer. */
  requestDays: 30,
  /** How long the others see that someone is no longer in the family. */
  leftDays: 30,
} as const;

export const FamilyState = z.enum([
  "proposed", // Made from an old connection. It opens once everyone in it has agreed.
  "open",
  "closed",
]);
export type FamilyState = z.infer<typeof FamilyState>;

export const FamilyMemberState = z.enum(["proposed", "member", "ended"]);
export type FamilyMemberState = z.infer<typeof FamilyMemberState>;

export const FamilyJoinRequestState = z.enum([
  "waiting",
  "approved",
  "declined",
  "cancelled", // by the person who asked
  "ended", // because the family closed or the person can no longer join
]);
export type FamilyJoinRequestState = z.infer<typeof FamilyJoinRequestState>;

/** The creator's offer to a member to take over the family. */
export const FamilyHandoverState = z.enum(["offered", "accepted", "declined", "ended"]);
export type FamilyHandoverState = z.infer<typeof FamilyHandoverState>;

/** What a notice is about. It names nobody: the page looks up what the person may see. */
export const NoticeKind = z.enum([
  "request_waiting", // to the creator
  "joined", // to the person who asked
  "not_accepted", // to the person who asked
  "now_creator", // to the member who took over from a creator who left
  "handover_offered", // to the member who can take over
  "handover_declined", // to the creator whose offer it was
  // To a member who blocked the person who joined, and to someone who joins and has blocked
  // a person who is in it. It doesn't say which of the two.
  "blocked_person_joined",
  "blocked_person_creator", // to a member who blocked the person who is now the creator
  "family_closed", // to the members
]);
export type NoticeKind = z.infer<typeof NoticeKind>;
