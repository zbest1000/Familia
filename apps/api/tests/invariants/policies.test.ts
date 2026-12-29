// The complete list of row-level security policies. A new or changed policy fails
// this test until someone has reviewed it and updated the list, because a policy
// that is too open for one table can be missed by a test that tries a few rows.

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, type TestDb } from "../support/db";

let db: TestDb;
let owner: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
});

// Table, policy, action, roles, USING, WITH CHECK. "-" means none; without a
// WITH CHECK, Postgres uses USING for new and changed rows too. "public" is every
// role that the grants in tests/roles.test.ts let near the table.
const POLICIES = [
  ["Alert", "alert_sender", "ALL", "familia_app", '("senderUserId" = app.current_user_id())', "-"],
  [
    "AlertRecipient",
    "alert_recipient_sender_insert",
    "INSERT",
    "familia_app",
    "-",
    '((EXISTS ( SELECT 1 FROM "Alert" a WHERE (a.id = "AlertRecipient"."alertId"))) AND ("recipientUserId" IN ( SELECT connected_people."userId" FROM app.connected_people() connected_people("userId", "firstName", "lastName", age))))',
  ],
  [
    "AlertRecipient",
    "alert_recipient_sender_select",
    "SELECT",
    "familia_app",
    '(EXISTS ( SELECT 1 FROM "Alert" a WHERE (a.id = "AlertRecipient"."alertId")))',
    "-",
  ],
  ["Allergy", "allergy_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  [
    "AuditEntry",
    "audit_entry_actor_insert",
    "INSERT",
    "familia_app",
    "-",
    '("actorUserId" = app.current_user_id())',
  ],
  [
    "AuditEntry",
    "audit_entry_self_select",
    "SELECT",
    "familia_app",
    '(("targetUserId" = app.current_user_id()) AND ("actorUserId" = app.current_user_id()))',
    "-",
  ],
  [
    "AuditEntry",
    "audit_entry_system_insert",
    "INSERT",
    "familia_system",
    "-",
    '("actorUserId" = "targetUserId")',
  ],
  [
    "AuthChallenge",
    "auth_challenge_system_delete",
    "DELETE",
    "familia_system",
    "(purpose = 'signup_confirmed'::text)",
    "-",
  ],
  ["AuthChallenge", "auth_challenge_system_insert", "INSERT", "familia_system", "-", "true"],
  ["AuthChallenge", "auth_challenge_system_select", "SELECT", "familia_system", "true", "-"],
  ["AuthChallenge", "auth_challenge_system_update", "UPDATE", "familia_system", "true", "true"],
  [
    "CareTeamMember",
    "care_team_member_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["CheckIn", "checkin_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  ["Checkup", "checkup_self", "ALL", "familia_app", '("userId" = app.current_user_id())', "-"],
  [
    "CheckupChoices",
    "checkup_choices_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "CheckupDone",
    "checkup_done_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["Condition", "condition_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  [
    "ConnectionAttempt",
    "connection_attempt_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "ConsentGrant",
    "consent_grant_grantor",
    "ALL",
    "familia_app",
    '("grantorUserId" = app.current_user_id())',
    "-",
  ],
  [
    "ConsentGrant",
    "consent_grant_recipient_select",
    "SELECT",
    "familia_app",
    '("recipientUserId" = app.current_user_id())',
    "-",
  ],
  [
    "ConsentRecord",
    "consent_record_self",
    "SELECT",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["ConsentRecord", "consent_record_system_select", "SELECT", "familia_system", "true", "-"],
  ["CycleDay", "cycle_day_self", "ALL", "familia_app", '("userId" = app.current_user_id())', "-"],
  [
    "CycleSettings",
    "cycle_settings_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "DoctorNote",
    "doctor_note_owner",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    '("userId" = app.current_user_id())',
  ],
  [
    "DoctorShare",
    "doctor_share_owner",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    '("userId" = app.current_user_id())',
  ],
  ["DoseMark", "dose_mark_self", "ALL", "familia_app", '("userId" = app.current_user_id())', "-"],
  [
    "EmergencyCard",
    "emergency_card_owner",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    '("userId" = app.current_user_id())',
  ],
  [
    "EmergencyLink",
    "emergency_link_owner",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    '("userId" = app.current_user_id())',
  ],
  ["Encounter", "encounter_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  [
    "FamilyHistoryEntry",
    "family_history_entry_self",
    "ALL",
    "familia_app",
    '(EXISTS ( SELECT 1 FROM "Profile" p WHERE ((p.id = "FamilyHistoryEntry"."profileId") AND (p."ownerUserId" = app.current_user_id()))))',
    "-",
  ],
  [
    "FamilyRelationship",
    "family_relationship_self",
    "SELECT",
    "familia_app",
    '(("userId" = app.current_user_id()) AND (id IN ( SELECT app.my_relationships() AS my_relationships)))',
    "-",
  ],
  [
    "GuardianLink",
    "guardian_link_either_side",
    "SELECT",
    "familia_app",
    '(("teenUserId" = app.current_user_id()) OR ("guardianUserId" = app.current_user_id()))',
    "-",
  ],
  // Three columns: see roles.test.ts and teen-accounts.test.ts.
  ["GuardianLink", "guardian_link_system_select", "SELECT", "familia_system", "true", "-"],
  [
    "GuardianNotice",
    "guardian_notice_self",
    "SELECT",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "HealthConnection",
    "health_connection_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "HealthProfile",
    "health_profile_self",
    "ALL",
    "familia_app",
    '(EXISTS ( SELECT 1 FROM "Profile" p WHERE ((p.id = "HealthProfile"."profileId") AND (p."ownerUserId" = app.current_user_id()))))',
    "-",
  ],
  ["Immunization", "immunization_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  [
    "ImportedItem",
    "imported_item_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "InsurancePlan",
    "insurance_plan_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["LabResult", "lab_result_self", "ALL", "familia_app", '("userId" = app.current_user_id())', "-"],
  [
    "Measurement",
    "measurement_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["Medication", "medication_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  [
    "MedicationRefill",
    "medication_refill_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "MedicationSchedule",
    "medication_schedule_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "Notice",
    "notice_self_select",
    "SELECT",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "Notice",
    "notice_self_update",
    "UPDATE",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "PendingUpload",
    "pending_upload_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "PersonBlock",
    "person_block_blocker_select",
    "SELECT",
    "familia_app",
    '("blockerId" = app.current_user_id())',
    "-",
  ],
  ["Pregnancy", "pregnancy_self", "ALL", "familia_app", '("userId" = app.current_user_id())', "-"],
  [
    "PregnancyCheckIn",
    "pregnancy_check_in_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "PrivateNote",
    "private_note_author_delete",
    "DELETE",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "PrivateNote",
    "private_note_author_select",
    "SELECT",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["Profile", "profile_owner", "ALL", "public", '("ownerUserId" = app.current_user_id())', "-"],
  ["Profile", "profile_system_insert", "INSERT", "familia_system", "-", "true"],
  [
    "ProfileCoManager",
    "profile_comanager_self",
    "SELECT",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["RecoveryCode", "recovery_code_system", "ALL", "familia_system", "true", "true"],
  ["Reminder", "reminder_self", "ALL", "familia_app", '("userId" = app.current_user_id())', "-"],
  [
    "ReminderSettings",
    "reminder_settings_self",
    "ALL",
    "familia_app",
    '("userId" = app.current_user_id())',
    "-",
  ],
  ["Session", "session_self", "ALL", "public", '("userId" = app.current_user_id())', "-"],
  ["Session", "session_system_insert", "INSERT", "familia_system", "-", "true"],
  ["Session", "session_system_select", "SELECT", "familia_system", "true", "-"],
  ["Session", "session_system_update", "UPDATE", "familia_system", "true", "true"],
  [
    "StagedExtraction",
    "staged_extraction_via_doc",
    "ALL",
    "public",
    '(EXISTS ( SELECT 1 FROM "VaultDocument" d WHERE ((d.id = "StagedExtraction"."documentId") AND (d."userId" = app.current_user_id()))))',
    "-",
  ],
  ["TotpCredential", "totp_credential_system", "ALL", "familia_system", "true", "true"],
  ["User", "user_self", "ALL", "public", "(id = app.current_user_id())", "-"],
  ["User", "user_system_insert", "INSERT", "familia_system", "-", "true"],
  ["User", "user_system_select", "SELECT", "familia_system", "true", "-"],
  [
    "VaultDocument",
    "vault_document_self",
    "ALL",
    "public",
    '("userId" = app.current_user_id())',
    "-",
  ],
  [
    "WearableSample",
    "wearable_sample_self",
    "ALL",
    "public",
    '("userId" = app.current_user_id())',
    "-",
  ],
];

it("has exactly the reviewed policies", async () => {
  const rows = await owner.$queryRaw<{ policy: string[]; permissive: string }[]>`
    SELECT permissive, ARRAY[
      tablename, policyname, cmd, array_to_string(roles, ','),
      regexp_replace(coalesce(qual, '-'), '\\s+', ' ', 'g'),
      regexp_replace(coalesce(with_check, '-'), '\\s+', ' ', 'g')
    ]::text[] AS policy
    FROM pg_policies ORDER BY tablename, policyname`;
  expect(rows.map((r) => r.policy)).toEqual(POLICIES);
  expect(new Set(rows.map((r) => r.permissive))).toEqual(new Set(["PERMISSIVE"]));
});
