-- The person learns which answers a record ended, and a form that is sent twice changes nothing.

ALTER TABLE "HealthProfile"
  ADD COLUMN "endedAnswers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "usedDrafts" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ADD CONSTRAINT "HealthProfile_endedAnswers_check" CHECK ("endedAnswers" <@
    ARRAY['noAllergies', 'noMedications', 'noConditions', 'familyHistoryNone']);
COMMENT ON COLUMN "HealthProfile"."endedAnswers" IS
  'Ended by a record that the person did not save themselves. Until they have seen it.';
COMMENT ON COLUMN "HealthProfile"."usedDrafts" IS
  'Random numbers of saved forms and of other changes. They say nothing about what was saved.';
GRANT UPDATE ("endedAnswers", "usedDrafts") ON "HealthProfile" TO familia_app;

-- A gene that someone typed is now in an object, apart from the words for having no name.
UPDATE "HealthProfile"
SET answers = jsonb_set(answers, '{riskGene,value,which}',
  jsonb_build_object('name', answers #> '{riskGene,value,which}'))
WHERE jsonb_typeof(answers #> '{riskGene,value,which}') = 'string'
  AND answers #>> '{riskGene,value,which}' NOT IN ('unknown', 'declined');

-- As before, and it remembers what it ended. "I don't know" about family history stays: it is
-- about the relatives who are not listed.
CREATE OR REPLACE FUNCTION app.end_none_statement() RETURNS trigger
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
  SET answers = answers - statement,
    "endedAnswers" = array_append(array_remove("endedAnswers", statement), statement),
    "updatedAt" = timezone('UTC', now())
  WHERE "profileId" = NEW."profileId" AND answers ? statement
    AND (statement <> 'familyHistoryNone' OR answers #>> '{familyHistoryNone,state}' = 'answered');
  IF FOUND THEN
    -- For app.take_ended_answers(), in this transaction only.
    PERFORM set_config('app.ended_answers',
      concat_ws(',', nullif(current_setting('app.ended_answers', true), ''), statement), true);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION app.refuse_none_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  contradicted text[];
BEGIN
  IF NEW.answers ?| ARRAY['noAllergies', 'noMedications', 'noConditions', 'familyHistoryNone'] THEN
    PERFORM 1 FROM public."Profile" WHERE id = NEW."profileId" FOR NO KEY UPDATE;
    contradicted := app.statements_with_records(NEW."profileId");
    IF NEW.answers #>> '{familyHistoryNone,state}' IN ('unknown', 'declined') THEN
      contradicted := array_remove(contradicted, 'familyHistoryNone');
    END IF;
    IF NEW.answers ?| contradicted THEN
      RAISE EXCEPTION 'an answer contradicts a record' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- What the records of this transaction ended. Whoever calls it tells the person, so it is no
-- longer kept for them. It runs as the caller, who reaches only their own row.
CREATE FUNCTION app.take_ended_answers() RETURNS text[]
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  ended text[] := string_to_array(nullif(current_setting('app.ended_answers', true), ''), ',');
BEGIN
  IF ended IS NULL THEN RETURN ARRAY[]::text[]; END IF;
  PERFORM set_config('app.ended_answers', '', true);
  UPDATE public."HealthProfile" h
  SET "endedAnswers" = ARRAY(SELECT key FROM unnest(h."endedAnswers") key WHERE key <> ALL (ended))
  WHERE h."profileId" IN
    (SELECT id FROM public."Profile" WHERE "ownerUserId" = app.current_user_id());
  RETURN ended;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.take_ended_answers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.take_ended_answers() TO familia_app;
