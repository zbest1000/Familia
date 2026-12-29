import type { AuditEntry, AuditEventType } from "./audit.js";

// What happened, for a sentence in the activity log. The sentences are the
// `activity.*` texts in @familia/copy, one for each name used here.

const BY_TYPE = {
  "auth.signed_in": "signedIn",
  "auth.signed_out": "signedOut",
  "auth.signin_failed": "signInFailed",
  "auth.mfa_enrolled": "signInChanged",
  "auth.session_revoked": "deviceSignedOut",
  "auth.recovery_requested": "recoveryRequested",
  "auth.identity_confirmed": "identityConfirmed",

  "user.created": "accountCreated",
  "user.updated": "profileChanged",
  "user.account_deleted": "accountDeleted",

  "account.details_changed": "profileChanged",
  "account.restricted": "accountRestricted",

  "invite.created": "inviteCreated",
  "invite.sent": "inviteSent",
  "invite.opened": "inviteOpened",
  "invite.accepted": "inviteAccepted",
  "invite.declined": "inviteDeclined",
  "invite.expired": "inviteExpired",
  "invite.revoked": "inviteCancelled",

  "consent.granted": "accessGiven",
  "consent.modified": "accessChanged",
  "consent.paused": "accessPaused",
  "consent.unpaused": "accessResumed",
  "consent.revoked": "accessEnded",
  "consent.expired": "accessExpired",
  "consent.superseded": "accessChanged",
  "consent.access_evaluated": "recordsViewed",
  "consent.accepted": "textAgreed",
  "consent.withdrawn": "agreementWithdrawn",

  "family.created": "familyCreated",
  "family.proposal_agreed": "familyAgreed",
  "family.proposal_declined": "familyNotAgreed",
  "family.link_created": "familyLinkMade",
  "family.link_ended": "familyLinkEnded",
  "family.join_requested": "familyJoinAsked",
  "family.join_cancelled": "familyJoinCancelled",
  "family.request_approved": "familyApproved",
  "family.request_declined": "familyDeclined",
  "family.left": "familyLeft",
  "family.member_removed": "familyMemberRemoved",
  "family.closed": "familyClosed",
  "family.handover_offered": "familyHandoverOffered",
  "family.handover_taken_back": "familyHandoverTakenBack",
  "family.handover_accepted": "familyHandoverAccepted",
  "family.handover_declined": "familyHandoverDeclined",
  "family.relationship_changed": "familyRelationshipChanged",
  "family.alerts_setting_changed": "familyAlertsSettingChanged",
  "family.person_blocked": "familyBlocked",
  "family.person_unblocked": "familyUnblocked",
  "family.note_deleted": "familyNoteDeleted",

  "alert.created": "alertWritten",
  "alert.previewed": "alertPreviewed",
  "alert.approved": "alertApproved",
  "alert.queued": "alertQueued",
  "alert.sent": "alertSent",
  "alert.recalled": "alertRecalled",
  "alert.delivered": "alertDelivered",
  "alert.opened": "alertRead",
  "alert.acknowledged": "alertRead",
  "alert.undone": "alertRecalled",

  "record.read": "recordsViewed",
  "record.created": "recordAdded",
  "record.updated": "recordChanged",
  "record.deleted": "recordDeleted",
  "record.soft_deleted": "recordEnded",
  "record.hard_deleted": "recordDeleted",

  "document.uploaded": "documentUploaded",
  "document.updated": "documentChanged",
  "document.ocr_completed": "documentScanned",
  "document.extracted": "documentScanned",
  "document.reviewed": "documentReviewed",
  "document.downloaded": "documentDownloaded",
  "document.shared": "documentShared",

  "comanager.invited": "relativeChanged",
  "comanager.accepted": "relativeChanged",
  // Also written when a relative is removed.
  "comanager.removed": "relativeRemoved",
  "comanager.action_proposed": "relativeChanged",
  "comanager.action_approved": "relativeChanged",
  "comanager.action_declined": "relativeChanged",
  "comanager.action_expired": "relativeChanged",

  "export.generated": "packetMade",
  "export.downloaded": "packetDownloaded",

  "emergency.access_used": "emergencyViewed",
  "emergency.profile_updated": "emergencyChanged",

  "security.new_device_signin": "signedInNewDevice",
  "security.password_changed": "signInChanged",
  "security.mfa_changed": "signInChanged",
  "security.recovery_code_used": "recoveryCodeUsed",
  "security.recovery_codes_replaced": "recoveryCodesReplaced",
  "security.second_step_guessed": "secondStepGuessed",
  "security.signout_everywhere": "signedOutEverywhere",

  "sharing.viewed": "sharedViewed",
  "sharing.changed": "sharingChanged",
  "sharing.ended": "sharingEnded",

  "guardian.invited": "guardianInvited",
  "guardian.invite_ended": "guardianInviteEnded",
  "guardian.confirmed": "guardianConfirmed",
  "guardian.ended": "guardianEnded",
  "guardian.card_viewed": "guardianSawCard",
  "guardian.grown_up": "guardianGrownUp",

  "doctor_share.created": "doctorShareMade",
  "doctor_share.shown": "doctorShareShown",
  "doctor_share.ended": "doctorShareEnded",
  "doctor_share.opened": "doctorShareOpened",
  "doctor_share.locked": "doctorShareLocked",
  "doctor_note.received": "doctorNoteReceived",
  "doctor_note.accepted": "doctorNoteAccepted",
  "doctor_note.dismissed": "doctorNoteDismissed",
} as const satisfies Record<AuditEventType, string>;

/** More exact, where the entry says what kind of record or change it was: `type kind`. */
const BY_KIND = {
  "consent.access_evaluated medications": "medicationsViewed",
  "consent.access_evaluated conditions": "conditionsViewed",
  "record.read check_in": "checkInsViewed",
  "record.read health_profile": "healthAnswersViewed",
  "record.read packet_choices": "packetChoicesViewed",
  "record.read checkups": "checkupsViewed",
  "record.read wearable_samples": "measurementsViewed",
  "record.read document_list": "documentsViewed",
  "record.read document": "documentViewed",
  "record.created medication": "medicationAdded",
  "record.created condition": "conditionAdded",
  "record.created check_in": "checkInAdded",
  "record.created wearable_sample_batch": "measurementsAdded",
  "record.read measurement": "measurementsViewed",
  "record.created measurement": "measurementsAdded",
  "record.updated medication": "medicationChanged",
  "record.updated condition": "conditionChanged",
  "record.updated health_profile": "healthAnswersChanged",
  "record.updated checkups": "checkupsChanged",
  "record.soft_deleted medication": "medicationEnded",
  "record.soft_deleted condition": "conditionEnded",
  "record.read medication_day": "dosesViewed",
  "record.created dose_mark": "doseMarked",
  "record.updated dose_mark": "doseMarked",
  "record.deleted dose_mark": "doseMarkRemoved",
  "record.updated dose_times": "doseTimesChanged",
  "record.updated refill": "refillChanged",
  "record.read care_team": "careTeamViewed",
  "record.created care_team_member": "careTeamAdded",
  "record.updated care_team_member": "careTeamChanged",
  "record.deleted care_team_member": "careTeamDeleted",
  "record.read insurance_plan": "insuranceViewed",
  "record.read insurance_photo": "insurancePhotoViewed",
  "record.created insurance_plan": "insuranceAdded",
  "record.updated insurance_plan": "insuranceChanged",
  "record.deleted insurance_plan": "insuranceDeleted",
  "record.read to_check": "importedViewed",
  "record.created connection": "connectionMade",
  "record.updated connection": "connectionImported",
  "record.deleted connection": "connectionEnded",
  "security.mfa_changed on": "secondStepOn",
  "security.mfa_changed off": "secondStepOff",
  "security.mfa_changed undo_link": "secondStepUndone",
  "record.read emergency_card": "emergencyCardViewed",
  "emergency.profile_updated link_on": "emergencyLinkOn",
  "emergency.profile_updated link_off": "emergencyLinkOff",
  "emergency.profile_updated device": "emergencyOnDevice",
  "record.read reminders": "remindersViewed",
  "record.created reminder": "reminderAdded",
  "record.updated reminder": "reminderChanged",
  "record.deleted reminder": "reminderDeleted",
  "sharing.viewed conditions": "sharedConditionsViewed",
  "sharing.viewed medications": "sharedMedicationsViewed",
  "sharing.viewed allergies": "sharedAllergiesViewed",
  "sharing.viewed vaccines": "sharedVaccinesViewed",
  "sharing.viewed visits": "sharedVisitsViewed",
  "sharing.viewed lab_results": "sharedLabResultsViewed",
  "sharing.viewed measurements": "sharedMeasurementsViewed",
  "sharing.viewed check_ins": "sharedCheckInsViewed",
  "sharing.viewed emergency_card": "sharedEmergencyCardViewed",
  "record.read sharing_choices": "sharingChoicesViewed",
  "record.read sharing_preview": "sharingPreviewViewed",
  "record.read doctor_notes": "doctorNotesViewed",
  "record.read doctor_choices": "doctorChoicesViewed",
  "emergency.profile_updated wallet": "emergencyInWallet",
  "record.deleted wearable_import": "importedNumbersDeleted",
} as const;

export type Activity =
  | (typeof BY_TYPE)[keyof typeof BY_TYPE]
  | (typeof BY_KIND)[keyof typeof BY_KIND]
  | "viewRefused"
  | "featureOff"
  | "other";

export type ActivitySource = Pick<AuditEntry, "toState" | "metadata"> & { eventType: string };

const TYPES = new Map<string, Activity>(Object.entries(BY_TYPE));
const KINDS = new Map<string, Activity>(Object.entries(BY_KIND));

const LOOK = "consent.access_evaluated";
const SECOND_STEP = "security.mfa_changed";
/** Only family features write these. The two about our texts are not among them. */
const FAMILY_ONLY = /^(invite|consent(?!\.(accepted|withdrawn)$)|family|alert|comanager|sharing)\./;

/** `familyEnabled`: off, old entries of family features don't say what they were. */
export function activityOf(
  { eventType, toState, metadata }: ActivitySource,
  { familyEnabled }: { familyEnabled: boolean },
): Activity {
  if (eventType === LOOK) {
    if (toState === "deny") return "viewRefused";
  } else if (
    !familyEnabled &&
    (FAMILY_ONLY.test(eventType) ||
      eventType === "document.shared" ||
      String(metadata.kind).startsWith("sharing_"))
  ) {
    return "featureOff";
  }
  let { kind } = metadata;
  if (eventType === LOOK) kind = metadata.scope;
  if (eventType === SECOND_STEP) kind = metadata.via ?? toState;
  return KINDS.get(`${eventType} ${String(kind)}`) ?? TYPES.get(eventType) ?? "other";
}

/** Written together, in one moment. The last one is what a person did. */
const STEPS: readonly (readonly string[])[] = [
  ["alert.created", "alert.previewed", "alert.approved", "alert.queued", "alert.sent"],
  ["invite.sent", "invite.created"], // it only makes a link, which the person sends
];

/** The entries without the steps in between, so that one alert reads as one alert. */
export function oneForEach<T extends { eventType: string; subjectId: string }>(entries: T[]): T[] {
  const steps = (entry: T) => STEPS.find((all) => all.includes(entry.eventType));
  const step = (entry: T) => steps(entry)?.indexOf(entry.eventType) ?? -1;
  const key = (entry: T) => `${steps(entry)?.[0]} ${entry.subjectId}`;
  const last = new Map<string, number>();
  for (const entry of entries) {
    last.set(key(entry), Math.max(step(entry), last.get(key(entry)) ?? -1));
  }
  return entries.filter((entry) => step(entry) === last.get(key(entry)));
}
