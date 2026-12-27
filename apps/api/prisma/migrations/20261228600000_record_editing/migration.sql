-- Records that can be corrected and deleted.

-- What a record said before the person first changed it. Only for records that did not come
-- from the person. As private as the record itself.
ALTER TABLE "Condition" ADD COLUMN "originalValues" JSONB, ADD COLUMN "changedByUserAt" TIMESTAMP(3);
ALTER TABLE "Medication" ADD COLUMN "originalValues" JSONB, ADD COLUMN "changedByUserAt" TIMESTAMP(3);
ALTER TABLE "Allergy" ADD COLUMN "originalValues" JSONB, ADD COLUMN "changedByUserAt" TIMESTAMP(3);
ALTER TABLE "Immunization" ADD COLUMN "originalValues" JSONB, ADD COLUMN "changedByUserAt" TIMESTAMP(3);

-- A time column drops the offset that a time was given with, and then a late visit could
-- show on another day. FHIR allows offsets of up to 14 hours.
ALTER TABLE "Encounter"
  ADD COLUMN "originalValues" JSONB,
  ADD COLUMN "changedByUserAt" TIMESTAMP(3),
  ADD COLUMN "startOffsetMinutes" INTEGER,
  ADD COLUMN "endOffsetMinutes" INTEGER,
  ADD CONSTRAINT "Encounter_startOffsetMinutes_check"
    CHECK ("startOffsetMinutes" BETWEEN -840 AND 840),
  ADD CONSTRAINT "Encounter_endOffsetMinutes_check"
    CHECK ("endOffsetMinutes" BETWEEN -840 AND 840);

-- Empty is "not said". "unknown" is "not sure".
ALTER TABLE "Allergy" ALTER COLUMN "severity" DROP NOT NULL;

-- Set by dist/scripts/mark-sensitive.js for people of whom it marked something, until they
-- have seen the notice.
ALTER TABLE "User" ADD COLUMN "sensitiveNoticeAt" TIMESTAMP(3);

-- Removing a condition used to mark it as resolved, so it would come back as a past one. This
-- deletes those, once. It cannot be undone without a backup. A condition stays if anything
-- leaves a doubt: a change at the same time or later, with or without an entry, another
-- status than removing gave it, or an entry that is not the owner's.
--
-- Medicines stay. The website's button "Mark as completed" wrote the same entry as removing
-- one, so the entries don't tell which medicines somebody wanted to be gone.
--
-- Each one gets an entry with its ID and kind. This counts them:
--   SELECT count(*) FROM "AuditEntry"
--   WHERE "eventType" = 'record.deleted' AND "requestSource" = 'scheduled_job';
DO $$
DECLARE
  deleted integer;
BEGIN
  -- If row-level security ever applies to the owner too, fail instead of
  -- silently skipping the rows it hides.
  PERFORM set_config('row_security', 'off', true);

  WITH removed AS (
    SELECT DISTINCT ON (e."subjectId") e."subjectId" AS id, e."targetUserId", e."createdAt",
      e."policyVersion"
    FROM "AuditEntry" e
    WHERE e."eventType" = 'record.soft_deleted' AND e.metadata ->> 'kind' = 'condition'
      AND e."actorUserId" = e."targetUserId"
    ORDER BY e."subjectId", e."createdAt" DESC
  ), gone AS (
    DELETE FROM "Condition" c USING removed r
    WHERE c.id = r.id AND c."userId" = r."targetUserId" AND c.status = 'resolved'
      -- The entry was written just after the change. The minute is for their two clocks.
      AND c."updatedAt" <= r."createdAt" + interval '1 minute'
      AND NOT EXISTS (
        SELECT 1 FROM "AuditEntry" u
        WHERE u."subjectId" = c.id AND u."eventType" = 'record.updated'
          AND u."createdAt" >= r."createdAt"
      )
    RETURNING c.id, c."userId", r."policyVersion"
  )
  INSERT INTO "AuditEntry" ("eventId", "eventType", "subjectId", "actorUserId", "targetUserId",
    "fromState", "toState", metadata, "policyVersion", "requestSource", "createdAt")
  SELECT gen_random_uuid(), 'record.deleted', id, NULL, "userId",
    'saved', 'removed', '{"kind": "condition"}', "policyVersion", 'scheduled_job',
    timezone('UTC', now())
  FROM gone;
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'Deleted % removed conditions', deleted;
END $$;
