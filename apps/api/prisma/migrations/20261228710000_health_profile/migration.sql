-- The health questions that are not records, and the cancers of relatives.

CREATE TABLE "HealthProfile" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "seenScreens" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "promptDismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthProfile_pkey" PRIMARY KEY ("id"),
    -- Sex at birth is on "User" only.
    CONSTRAINT "HealthProfile_answers_check"
      CHECK (jsonb_typeof("answers") = 'object' AND NOT "answers" ? 'sexAtBirth'),
    CONSTRAINT "HealthProfile_seenScreens_check"
      CHECK ("seenScreens" <@ ARRAY[1, 2, 3, 4, 5, 6, 7])
);
CREATE UNIQUE INDEX "HealthProfile_profileId_key" ON "HealthProfile"("profileId");
ALTER TABLE "HealthProfile" ADD CONSTRAINT "HealthProfile_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- It never says who the relative is: neither a name nor an account.
CREATE TABLE "FamilyHistoryEntry" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "relative" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "ageAtDiagnosis" INTEGER,
    -- Instead of an age. Without either, nobody answered.
    "ageNotGiven" TEXT,
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FamilyHistoryEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FamilyHistoryEntry_relative_check" CHECK ("relative" IN
      ('mother', 'father', 'sister', 'brother', 'daughter', 'son', 'parent', 'sibling', 'child')),
    CONSTRAINT "FamilyHistoryEntry_condition_check"
      CHECK ("condition" IN ('breast', 'ovarian', 'colorectal')),
    CONSTRAINT "FamilyHistoryEntry_age_check" CHECK (
      "ageAtDiagnosis" BETWEEN 1 AND 120 AND "ageNotGiven" IS NULL
      OR "ageAtDiagnosis" IS NULL
        AND ("ageNotGiven" IS NULL OR "ageNotGiven" IN ('unknown', 'declined'))
    )
);
CREATE UNIQUE INDEX "FamilyHistoryEntry_profileId_draftId_key"
  ON "FamilyHistoryEntry"("profileId", "draftId");
ALTER TABLE "FamilyHistoryEntry" ADD CONSTRAINT "FamilyHistoryEntry_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Who may see and change them ──────────────────────────────────────
-- The person alone. Nothing for family members, the worker or the system role.

ALTER TABLE "HealthProfile" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT,
  UPDATE ("answers", "seenScreens", "promptDismissedAt", "updatedAt")
  ON "HealthProfile" TO familia_app;
CREATE POLICY health_profile_self ON "HealthProfile" TO familia_app USING (EXISTS (
  SELECT 1 FROM "Profile" p
  WHERE p.id = "HealthProfile"."profileId" AND p."ownerUserId" = app.current_user_id()
));

ALTER TABLE "FamilyHistoryEntry" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE,
  UPDATE ("relative", "condition", "ageAtDiagnosis", "ageNotGiven", "updatedAt")
  ON "FamilyHistoryEntry" TO familia_app;
CREATE POLICY family_history_entry_self ON "FamilyHistoryEntry" TO familia_app USING (EXISTS (
  SELECT 1 FROM "Profile" p
  WHERE p.id = "FamilyHistoryEntry"."profileId" AND p."ownerUserId" = app.current_user_id()
));

-- ─── "I have none" never stands beside a current record ───────────────
-- However the record is saved: typed in, imported, or changed back to current. Whoever saves
-- either of the two first locks the person's row in "Profile", so that they can't miss each
-- other. That lock comes after "User" and after the record.

-- The same rule as isAgainstNone() in @familia/domain.
CREATE FUNCTION app.is_against_none(status text, verification text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT status IN ('active', 'unknown', 'paused', 'in_remission')
    AND coalesce(verification, '') NOT IN ('refuted', 'entered_in_error')
$$;
REVOKE EXECUTE ON FUNCTION app.is_against_none(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.is_against_none(text, text) TO familia_app;

-- The answers that can't be there, because the person has a record that says otherwise. That
-- includes "I don't know" and "I'd rather not say" to the same question. It runs as whoever
-- calls it, so the app learns nothing about the records of others.
CREATE FUNCTION app.statements_with_records(profile_id text) RETURNS text[]
LANGUAGE sql STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM public."Allergy" WHERE "profileId" = profile_id
      AND app.is_against_none(status, "verificationStatus")) THEN 'noAllergies' END,
    CASE WHEN EXISTS (SELECT 1 FROM public."Medication" WHERE "profileId" = profile_id
      AND app.is_against_none(status, NULL)) THEN 'noMedications' END,
    CASE WHEN EXISTS (SELECT 1 FROM public."Condition" WHERE "profileId" = profile_id
      AND app.is_against_none(status, "verificationStatus")) THEN 'noConditions' END,
    CASE WHEN EXISTS (SELECT 1 FROM public."FamilyHistoryEntry" WHERE "profileId" = profile_id)
      THEN 'familyHistoryNone' END
  ], NULL)
$$;
REVOKE EXECUTE ON FUNCTION app.statements_with_records(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.statements_with_records(text) TO familia_app;

-- A record ends the statement that there is none.
CREATE FUNCTION app.end_none_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  statement text := TG_ARGV[0];
BEGIN
  IF TG_TABLE_NAME IN ('Allergy', 'Condition') THEN
    IF NOT app.is_against_none(NEW.status, NEW."verificationStatus") THEN RETURN NULL; END IF;
  ELSIF TG_TABLE_NAME = 'Medication' THEN
    IF NOT app.is_against_none(NEW.status, NULL) THEN RETURN NULL; END IF;
  END IF;
  PERFORM 1 FROM public."Profile" WHERE id = NEW."profileId" FOR NO KEY UPDATE;
  UPDATE public."HealthProfile"
  SET answers = answers - statement, "updatedAt" = timezone('UTC', now())
  WHERE "profileId" = NEW."profileId" AND answers ? statement;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.end_none_statement() FROM PUBLIC;

CREATE TRIGGER end_none_statement_insert AFTER INSERT ON "Allergy"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('noAllergies');
CREATE TRIGGER end_none_statement_update
  AFTER UPDATE OF status, "verificationStatus", "profileId" ON "Allergy"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('noAllergies');
CREATE TRIGGER end_none_statement_insert AFTER INSERT ON "Medication"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('noMedications');
CREATE TRIGGER end_none_statement_update AFTER UPDATE OF status, "profileId" ON "Medication"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('noMedications');
CREATE TRIGGER end_none_statement_insert AFTER INSERT ON "Condition"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('noConditions');
CREATE TRIGGER end_none_statement_update
  AFTER UPDATE OF status, "verificationStatus", "profileId" ON "Condition"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('noConditions');
CREATE TRIGGER end_none_statement_insert AFTER INSERT ON "FamilyHistoryEntry"
  FOR EACH ROW EXECUTE FUNCTION app.end_none_statement('familyHistoryNone');

-- And no such statement is saved beside a record. The API looks first, and answers 409. This
-- is for everything else. The error names no answer.
CREATE FUNCTION app.refuse_none_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NEW.answers ?| ARRAY['noAllergies', 'noMedications', 'noConditions', 'familyHistoryNone'] THEN
    PERFORM 1 FROM public."Profile" WHERE id = NEW."profileId" FOR NO KEY UPDATE;
    IF NEW.answers ?| app.statements_with_records(NEW."profileId") THEN
      RAISE EXCEPTION 'an answer contradicts a record' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.refuse_none_statement() FROM PUBLIC;
CREATE TRIGGER refuse_none_statement BEFORE INSERT OR UPDATE OF answers, "profileId" ON "HealthProfile"
  FOR EACH ROW EXECUTE FUNCTION app.refuse_none_statement();
