-- When medications are taken, what was marked, and when to refill them.

-- For the foreign keys below. They have the owner in them, because a foreign key does not look
-- at row-level security: nobody can add anything to another person's medication.
CREATE UNIQUE INDEX "Medication_id_userId_key" ON "Medication"("id", "userId");

-- A schedule and while it held. A change ends one and adds another, so that the doses of the
-- past stay as they were.
CREATE TABLE "MedicationSchedule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "schedule" JSONB NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "wholeFirstDay" BOOLEAN NOT NULL,
    "timeZone" TEXT NOT NULL,
    -- Where the person was when it ended, which can be somewhere else.
    "endedTimeZone" TEXT,

    CONSTRAINT "MedicationSchedule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MedicationSchedule_endedTimeZone_check"
      CHECK ("endedAt" IS NOT NULL OR "endedTimeZone" IS NULL),
    CONSTRAINT "MedicationSchedule_schedule_check" CHECK (jsonb_typeof("schedule") = 'object')
);
CREATE INDEX "MedicationSchedule_userId_idx" ON "MedicationSchedule"("userId");
CREATE INDEX "MedicationSchedule_medicationId_idx" ON "MedicationSchedule"("medicationId");
ALTER TABLE "MedicationSchedule" ADD CONSTRAINT "MedicationSchedule_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MedicationSchedule" ADD CONSTRAINT "MedicationSchedule_medicationId_userId_fkey"
  FOREIGN KEY ("medicationId", "userId") REFERENCES "Medication"("id", "userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MedicationRefill" (
    "medicationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "refill" JSONB NOT NULL,
    "countedAt" TIMESTAMP(3) NOT NULL,
    "timeZone" TEXT NOT NULL,

    CONSTRAINT "MedicationRefill_pkey" PRIMARY KEY ("medicationId"),
    CONSTRAINT "MedicationRefill_refill_check" CHECK (jsonb_typeof("refill") = 'object')
);
CREATE UNIQUE INDEX "MedicationRefill_medicationId_userId_key"
  ON "MedicationRefill"("medicationId", "userId");
CREATE INDEX "MedicationRefill_userId_idx" ON "MedicationRefill"("userId");
ALTER TABLE "MedicationRefill" ADD CONSTRAINT "MedicationRefill_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MedicationRefill" ADD CONSTRAINT "MedicationRefill_medicationId_userId_fkey"
  FOREIGN KEY ("medicationId", "userId") REFERENCES "Medication"("id", "userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- What the person says about one dose. Part of the daily journal.
CREATE TABLE "DoseMark" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    -- What the clock on the wall showed, such as "2026-03-08T08:00".
    "at" TEXT NOT NULL,
    "dueAt" TEXT,
    "state" TEXT NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL,
    "draftId" UUID,

    CONSTRAINT "DoseMark_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DoseMark_at_check" CHECK ("at" ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d$'),
    -- Either a dose of a schedule, or one that was taken as needed.
    CONSTRAINT "DoseMark_state_check" CHECK (
      "dueAt" IS NOT NULL AND "dueAt" = "at" AND "draftId" IS NULL
        AND "state" IN ('taken', 'skipped')
      OR "dueAt" IS NULL AND "draftId" IS NOT NULL AND "state" = 'taken'
    )
);
CREATE UNIQUE INDEX "DoseMark_medicationId_dueAt_key" ON "DoseMark"("medicationId", "dueAt");
-- Unique for each person only: the same ID from someone else must neither be refused nor tell
-- that it is in use.
CREATE UNIQUE INDEX "DoseMark_userId_draftId_key" ON "DoseMark"("userId", "draftId");
CREATE INDEX "DoseMark_userId_at_idx" ON "DoseMark"("userId", "at");
ALTER TABLE "DoseMark" ADD CONSTRAINT "DoseMark_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoseMark" ADD CONSTRAINT "DoseMark_medicationId_userId_fkey"
  FOREIGN KEY ("medicationId", "userId") REFERENCES "Medication"("id", "userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Who may see and change them ──────────────────────────────────────
-- The person alone. Nothing for family members, the worker or the system role.

ALTER TABLE "MedicationSchedule" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE, UPDATE ("endedAt", "endedTimeZone")
  ON "MedicationSchedule" TO familia_app;
CREATE POLICY medication_schedule_self ON "MedicationSchedule" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "MedicationRefill" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE, UPDATE ("refill", "countedAt", "timeZone")
  ON "MedicationRefill" TO familia_app;
CREATE POLICY medication_refill_self ON "MedicationRefill" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "DoseMark" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE, UPDATE ("state", "markedAt") ON "DoseMark" TO familia_app;
CREATE POLICY dose_mark_self ON "DoseMark" TO familia_app
  USING ("userId" = app.current_user_id());

-- ─── No doses after someone pauses or stops ───────────────────────────
-- However the medication is changed. Its past doses stay. The two statuses are those of
-- isTakenNow() in @familia/domain. The API ends the schedule itself, because it knows where the
-- person is. This is for all other changes, such as an import: the time zone of the account is
-- the best that is known then.

CREATE FUNCTION app.end_medication_schedule() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  UPDATE public."MedicationSchedule" SET
    "endedAt" = timezone('UTC', now()),
    "endedTimeZone" = (SELECT timezone FROM public."User" WHERE id = NEW."userId")
  WHERE "medicationId" = NEW.id AND "endedAt" IS NULL;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.end_medication_schedule() FROM PUBLIC;
CREATE TRIGGER end_medication_schedule AFTER UPDATE OF status ON "Medication"
  FOR EACH ROW WHEN (NEW.status NOT IN ('active', 'unknown'))
  EXECUTE FUNCTION app.end_medication_schedule();
