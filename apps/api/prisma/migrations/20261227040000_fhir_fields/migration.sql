-- What a FHIR record needs and our tables lacked: how much of a date is known,
-- statuses, codes, and where an imported record came from.
--
-- Existing rows:
--   * Dates get precision "day". Earlier versions saved "2019" as 1 January 2019,
--     and nothing tells such a row from a real 1 January.
--   * Visit times get "time", so their time of day is kept.
--   * Statuses and all other values stay as they are. A medicine marked completed
--     may have been stopped early, but we cannot tell, so none is changed.
--
-- Access is unchanged: grants and row-level security policies cover the whole
-- table, new columns included.

ALTER TABLE "Condition"
  ADD COLUMN "fhirOriginal" JSONB,
  ADD COLUMN "onsetDatePrecision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "resolvedDatePrecision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "sourceRecordId" TEXT,
  ADD COLUMN "sourceSystem" TEXT,
  ADD COLUMN "sourceUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "verificationStatus" TEXT NOT NULL DEFAULT 'unconfirmed';

ALTER TABLE "Medication"
  ADD COLUMN "code" TEXT,
  ADD COLUMN "codeSystem" TEXT,
  ADD COLUMN "fhirOriginal" JSONB,
  ADD COLUMN "sourceRecordId" TEXT,
  ADD COLUMN "sourceSystem" TEXT,
  ADD COLUMN "sourceUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "startDatePrecision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "stopDatePrecision" TEXT NOT NULL DEFAULT 'day';

ALTER TABLE "Allergy"
  ADD COLUMN "code" TEXT,
  ADD COLUMN "codeSystem" TEXT,
  ADD COLUMN "fhirOriginal" JSONB,
  ADD COLUMN "firstObservedPrecision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "sensitivity" TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN "sourceRecordId" TEXT,
  ADD COLUMN "sourceSystem" TEXT,
  ADD COLUMN "sourceUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "verificationStatus" TEXT NOT NULL DEFAULT 'unconfirmed';

ALTER TABLE "Immunization"
  ADD COLUMN "administeredAtPrecision" TEXT NOT NULL DEFAULT 'day',
  ADD COLUMN "code" TEXT,
  ADD COLUMN "codeSystem" TEXT,
  ADD COLUMN "fhirOriginal" JSONB,
  ADD COLUMN "sensitivity" TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN "sourceRecordId" TEXT,
  ADD COLUMN "sourceSystem" TEXT,
  ADD COLUMN "sourceUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'completed';

ALTER TABLE "Encounter"
  ADD COLUMN "code" TEXT,
  ADD COLUMN "codeSystem" TEXT,
  ADD COLUMN "endTimePrecision" TEXT NOT NULL DEFAULT 'time',
  ADD COLUMN "fhirOriginal" JSONB,
  ADD COLUMN "setting" TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN "sourceRecordId" TEXT,
  ADD COLUMN "sourceSystem" TEXT,
  ADD COLUMN "sourceUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "startTimePrecision" TEXT NOT NULL DEFAULT 'time',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'finished';

-- One row for each record of a source, so importing twice changes nothing. Rows
-- typed in the app have NULL here, and Postgres never treats NULLs as equal.
CREATE UNIQUE INDEX "Condition_userId_sourceSystem_sourceRecordId_key" ON "Condition"("userId", "sourceSystem", "sourceRecordId");
CREATE UNIQUE INDEX "Medication_userId_sourceSystem_sourceRecordId_key" ON "Medication"("userId", "sourceSystem", "sourceRecordId");
CREATE UNIQUE INDEX "Allergy_userId_sourceSystem_sourceRecordId_key" ON "Allergy"("userId", "sourceSystem", "sourceRecordId");
CREATE UNIQUE INDEX "Immunization_userId_sourceSystem_sourceRecordId_key" ON "Immunization"("userId", "sourceSystem", "sourceRecordId");
CREATE UNIQUE INDEX "Encounter_userId_sourceSystem_sourceRecordId_key" ON "Encounter"("userId", "sourceSystem", "sourceRecordId");

-- Partly known dates are the first moment of their month or year (UTC), and a
-- visit known to the day is its midnight. Anything else would mean that a filled-in
-- part is taken for something the user said.
ALTER TABLE "Condition" ADD CONSTRAINT "Condition_onsetDatePrecision_check" CHECK (
  "onsetDatePrecision" IN ('day', 'month', 'year')
  AND ("onsetDatePrecision" = 'day' OR "onsetDate" = date_trunc("onsetDatePrecision", "onsetDate"))
);
ALTER TABLE "Condition" ADD CONSTRAINT "Condition_resolvedDatePrecision_check" CHECK (
  "resolvedDatePrecision" IN ('day', 'month', 'year')
  AND ("resolvedDatePrecision" = 'day' OR "resolvedDate" = date_trunc("resolvedDatePrecision", "resolvedDate"))
);
ALTER TABLE "Medication" ADD CONSTRAINT "Medication_startDatePrecision_check" CHECK (
  "startDatePrecision" IN ('day', 'month', 'year')
  AND ("startDatePrecision" = 'day' OR "startDate" = date_trunc("startDatePrecision", "startDate"))
);
ALTER TABLE "Medication" ADD CONSTRAINT "Medication_stopDatePrecision_check" CHECK (
  "stopDatePrecision" IN ('day', 'month', 'year')
  AND ("stopDatePrecision" = 'day' OR "stopDate" = date_trunc("stopDatePrecision", "stopDate"))
);
ALTER TABLE "Allergy" ADD CONSTRAINT "Allergy_firstObservedPrecision_check" CHECK (
  "firstObservedPrecision" IN ('day', 'month', 'year')
  AND ("firstObservedPrecision" = 'day' OR "firstObserved" = date_trunc("firstObservedPrecision", "firstObserved"))
);
ALTER TABLE "Immunization" ADD CONSTRAINT "Immunization_administeredAtPrecision_check" CHECK (
  "administeredAtPrecision" IN ('day', 'month', 'year')
  AND ("administeredAtPrecision" = 'day' OR "administeredAt" = date_trunc("administeredAtPrecision", "administeredAt"))
);
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_startTimePrecision_check" CHECK (
  "startTimePrecision" IN ('time', 'day', 'month', 'year')
  AND ("startTimePrecision" = 'time' OR "startTime" = date_trunc("startTimePrecision", "startTime"))
);
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_endTimePrecision_check" CHECK (
  "endTimePrecision" IN ('time', 'day', 'month', 'year')
  AND ("endTimePrecision" = 'time' OR "endTime" = date_trunc("endTimePrecision", "endTime"))
);
