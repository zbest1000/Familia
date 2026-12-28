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

-- Whether the person made the choice about "sensitivity", that is, whether a client sent it.
-- dist/scripts/mark-sensitive.js looks only at records for which nobody did.
ALTER TABLE "Condition" ADD COLUMN "sensitivityChosen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Medication" ADD COLUMN "sensitivityChosen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Allergy" ADD COLUMN "sensitivityChosen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Immunization" ADD COLUMN "sensitivityChosen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Encounter" ADD COLUMN "sensitivityChosen" BOOLEAN NOT NULL DEFAULT false;
