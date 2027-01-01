import { Iso8601, Uuid } from "./common.js";
import { z } from "./zod.js";

// Audit log â€” append-only. See docs/05_PERMISSION_MATRIX.md Â§8 and docs/13_API_STATE_MACHINES.md Â§5.

export const AuditEventType = z.enum([
  "auth.signed_in",
  "auth.signed_out",
  "auth.signin_failed",
  "auth.mfa_enrolled",
  "auth.session_revoked",
  "auth.recovery_requested",
  "auth.identity_confirmed",

  "user.created",
  "user.updated",
  "user.account_deleted",

  "account.details_changed",
  "account.restricted",

  "invite.created",
  "invite.sent",
  "invite.opened",
  "invite.accepted",
  "invite.declined",
  "invite.expired",
  "invite.revoked",

  "consent.granted",
  "consent.modified",
  "consent.paused",
  "consent.unpaused",
  "consent.revoked",
  "consent.expired",
  "consent.superseded",
  "consent.access_evaluated",
  // To our texts, not to sharing with someone.
  "consent.accepted",
  "consent.withdrawn",

  "family.created",
  "family.proposal_agreed",
  "family.proposal_declined",
  "family.link_created",
  "family.link_ended",
  "family.join_requested",
  "family.join_cancelled",
  "family.request_approved",
  "family.request_declined",
  "family.left",
  "family.member_removed",
  "family.closed",
  "family.handover_offered",
  "family.handover_taken_back",
  "family.handover_accepted",
  "family.handover_declined",
  // Only in the log of whoever did it. The other person must not find out.
  "family.relationship_changed",
  "family.alerts_setting_changed",
  "family.person_blocked",
  "family.person_unblocked",
  "family.note_deleted",

  "alert.created",
  "alert.previewed",
  "alert.approved",
  "alert.queued",
  "alert.sent",
  "alert.recalled",
  "alert.delivered",
  "alert.opened",
  "alert.acknowledged",
  "alert.undone",

  "record.read",
  "record.created",
  "record.updated",
  "record.deleted",
  // Only in entries from before records were deleted.
  "record.soft_deleted",
  "record.hard_deleted",

  "document.uploaded",
  "document.updated",
  "document.ocr_completed",
  "document.extracted",
  "document.reviewed",
  "document.downloaded",
  "document.shared",

  "comanager.invited",
  "comanager.accepted",
  "comanager.removed",
  "comanager.action_proposed",
  "comanager.action_approved",
  "comanager.action_declined",
  "comanager.action_expired",

  "export.generated",
  "export.downloaded",

  "emergency.access_used",
  "emergency.profile_updated",

  "security.new_device_signin",
  "security.password_changed",
  "security.mfa_changed",
  "security.recovery_code_used",
  "security.recovery_codes_replaced",
  "security.second_step_guessed",
  "security.signout_everywhere",

  // Someone read what this person shares with them.
  "sharing.viewed",
  // Only in the log of whoever chose it. Nobody else is told.
  "sharing.changed",
  "sharing.ended",

  "guardian.invited",
  "guardian.invite_ended",
  "guardian.confirmed",
  "guardian.ended",
  "guardian.card_viewed",
  "guardian.grown_up",

  // Visit shares, for a doctor without an account. "opened", "locked" and "received" have no actor.
  "doctor_share.created",
  "doctor_share.shown",
  "doctor_share.ended",
  "doctor_share.opened",
  "doctor_share.locked",
  "doctor_note.received",
  "doctor_note.accepted",
  "doctor_note.dismissed",
]);
export type AuditEventType = z.infer<typeof AuditEventType>;

export const AuditEntry = z.object({
  eventId: Uuid,
  eventType: AuditEventType,
  // The entity that changed (invite/grant/alert/profile/record id).
  subjectId: z.string(),
  // Who caused the change (null for system-triggered).
  actorUserId: Uuid.nullable(),
  // Whose data is touched (the privacy subject).
  targetUserId: Uuid,
  fromState: z.string().nullable(),
  toState: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  policyVersion: z.string(),
  requestSource: z.enum(["mobile", "web", "api", "scheduled_job", "support_tool"]),
  clientIp: z.string().nullable(),
  createdAt: Iso8601,
});
export type AuditEntry = z.infer<typeof AuditEntry>;
