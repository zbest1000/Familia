-- Visit shares: what a person lets a doctor see for a short time, without an account, and the
-- notes that the doctor leaves. The rules and limits are in doctor-access.ts of @familia/domain.

CREATE TABLE "DoctorShare" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" JSONB NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "secretEnc" TEXT,
    "wrongCodes" INTEGER NOT NULL DEFAULT 0,
    "openings" INTEGER NOT NULL DEFAULT 0,
    "lastOpenedAt" TIMESTAMP(3),
    "received" INTEGER NOT NULL DEFAULT 0,
    "drafts" UUID[] NOT NULL DEFAULT '{}',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorShare_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DoctorShare_choice_check" CHECK (jsonb_typeof("choice") = 'object'),
    CONSTRAINT "DoctorShare_expiresAt_check"
      CHECK ("expiresAt" <= "createdAt" + interval '7 days 1 minute')
);
CREATE UNIQUE INDEX "DoctorShare_tokenHash_key" ON "DoctorShare"("tokenHash");
CREATE UNIQUE INDEX "DoctorShare_id_userId_key" ON "DoctorShare"("id", "userId");
CREATE INDEX "DoctorShare_userId_idx" ON "DoctorShare"("userId");
ALTER TABLE "DoctorShare" ADD CONSTRAINT "DoctorShare_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "DoctorNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "draftId" UUID NOT NULL,
    "place" INTEGER NOT NULL,
    "doctorName" TEXT NOT NULL,
    "content" JSONB,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "recordId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorNote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DoctorNote_state_check" CHECK ("state" IN ('waiting', 'kept', 'added')),
    -- Once it is a record, only the record says what it was.
    CONSTRAINT "DoctorNote_content_check" CHECK (("state" = 'added') = ("content" IS NULL)),
    CONSTRAINT "DoctorNote_recordId_check" CHECK (("state" = 'added') = ("recordId" IS NOT NULL)),
    CONSTRAINT "DoctorNote_doctorName_check"
      CHECK (char_length("doctorName") BETWEEN 1 AND 100)
);
CREATE UNIQUE INDEX "DoctorNote_shareId_draftId_place_key"
  ON "DoctorNote"("shareId", "draftId", "place");
CREATE INDEX "DoctorNote_userId_idx" ON "DoctorNote"("userId");
ALTER TABLE "DoctorNote" ADD CONSTRAINT "DoctorNote_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoctorNote" ADD CONSTRAINT "DoctorNote_shareId_userId_fkey"
  FOREIGN KEY ("shareId", "userId") REFERENCES "DoctorShare"("id", "userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Nobody but the function below writes a note, so none can look as if a doctor had left it.
GRANT SELECT, INSERT, UPDATE ON "DoctorShare" TO familia_app;
GRANT SELECT, DELETE ON "DoctorNote" TO familia_app;
GRANT UPDATE ("state", "content", "recordId") ON "DoctorNote" TO familia_app;
ALTER TABLE "DoctorShare" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DoctorNote" ENABLE ROW LEVEL SECURITY;
CREATE POLICY doctor_share_owner ON "DoctorShare" FOR ALL TO familia_app
  USING ("userId" = app.current_user_id()) WITH CHECK ("userId" = app.current_user_id());
CREATE POLICY doctor_note_owner ON "DoctorNote" FOR ALL TO familia_app
  USING ("userId" = app.current_user_id()) WITH CHECK ("userId" = app.current_user_id());

-- The share that a link and its code open now, or null. Null doesn't say why: unknown, ended,
-- over, locked, a wrong code, or an account that can't be used. A wrong code counts, and the
-- fifth in a row locks the share for good. `code_hash` is of the token and the code together, so
-- the six digits can't be found out from what is stored here. No role can run this by itself.
CREATE FUNCTION app.doctor_share_of(
  token_hash text, code_hash text, terms_versions text[], health_versions text[],
  policy_version text
) RETURNS TABLE (share text, person text)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  found_share public."DoctorShare"%ROWTYPE;
  moment timestamp := timezone('UTC', now());
  -- MOST_WRONG_DOCTOR_CODES in @familia/domain
  most_wrong constant integer := 5;
BEGIN
  -- The person's row before the share, as in deleting an account.
  PERFORM 1 FROM public."User" u
  WHERE u.id = (SELECT s."userId" FROM public."DoctorShare" s WHERE s."tokenHash" = token_hash)
  FOR KEY SHARE;
  -- Two at once: the second waits, so that no wrong code goes uncounted.
  SELECT * INTO found_share FROM public."DoctorShare" s
  WHERE s."tokenHash" = token_hash FOR UPDATE;
  IF found_share.id IS NULL
    OR found_share."endedAt" IS NOT NULL
    OR found_share."expiresAt" <= moment
    OR found_share."wrongCodes" >= most_wrong
    OR app.account_state(found_share."userId", terms_versions, health_versions)
      IS DISTINCT FROM 'ready'
    OR EXISTS (
      SELECT 1 FROM public."User" u
      WHERE u.id = found_share."userId" AND u."deletedAt" IS NOT NULL
    )
  THEN
    RETURN;
  END IF;

  IF found_share."codeHash" IS DISTINCT FROM code_hash THEN
    UPDATE public."DoctorShare" s
    SET "wrongCodes" = s."wrongCodes" + 1,
      "secretEnc" = CASE WHEN s."wrongCodes" + 1 >= most_wrong THEN NULL ELSE s."secretEnc" END
    WHERE s.id = found_share.id;
    IF found_share."wrongCodes" + 1 >= most_wrong THEN
      INSERT INTO public."AuditEntry" ("eventId", "eventType", "subjectId", "targetUserId",
        metadata, "policyVersion", "requestSource", "createdAt")
      VALUES (gen_random_uuid()::text, 'doctor_share.locked', found_share.id,
        found_share."userId", '{}', policy_version, 'web', moment);
    END IF;
    RETURN;
  END IF;

  UPDATE public."DoctorShare" s SET "wrongCodes" = 0
  WHERE s.id = found_share.id AND s."wrongCodes" > 0;
  share := found_share.id;
  person := found_share."userId";
  RETURN NEXT;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.doctor_share_of(text, text, text[], text[], text) FROM PUBLIC;

-- Opens a share for whoever has its link and its code, signed out. It gives only whose it is, for
-- the API to read what was chosen, and writes down that it was opened.
CREATE FUNCTION app.open_doctor_share(
  token_hash text, code_hash text, terms_versions text[], health_versions text[],
  policy_version text
) RETURNS TABLE (share text, person text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  moment timestamp := timezone('UTC', now());
BEGIN
  SELECT o.share, o.person INTO share, person
  FROM app.doctor_share_of(token_hash, code_hash, terms_versions, health_versions,
    policy_version) o;
  IF share IS NULL THEN RETURN; END IF;
  UPDATE public."DoctorShare" s SET openings = s.openings + 1, "lastOpenedAt" = moment
  WHERE s.id = share;
  INSERT INTO public."AuditEntry" ("eventId", "eventType", "subjectId", "targetUserId", metadata,
    "policyVersion", "requestSource", "createdAt")
  VALUES (gen_random_uuid()::text, 'doctor_share.opened', share, person, '{}', policy_version,
    'web', moment);
  RETURN NEXT;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.open_doctor_share(text, text, text[], text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.open_doctor_share(text, text, text[], text[], text) TO familia_app;

-- Leaves what a doctor wrote, for the person to look at. It changes none of their records.
-- 'saved', also for one that was sent before, 'too_many', or null as above.
CREATE FUNCTION app.leave_doctor_notes(
  token_hash text, code_hash text, draft uuid, doctor_name text, items jsonb,
  terms_versions text[], health_versions text[], policy_version text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  found_share text;
  found_person text;
  already integer;
  was_sent boolean;
  moment timestamp := timezone('UTC', now());
  -- MOST_DOCTOR_NOTES in @familia/domain
  most constant integer := 60;
BEGIN
  SELECT o.share, o.person INTO found_share, found_person
  FROM app.doctor_share_of(token_hash, code_hash, terms_versions, health_versions,
    policy_version) o;
  IF found_share IS NULL THEN RETURN NULL; END IF;
  -- Counted on the share, so that dismissing a note makes no room for more, and one that is
  -- sent again after that doesn't come back.
  SELECT s.received, draft = ANY (s.drafts) INTO already, was_sent
  FROM public."DoctorShare" s WHERE s.id = found_share;
  IF was_sent THEN RETURN 'saved'; END IF;
  IF already + jsonb_array_length(items) > most THEN RETURN 'too_many'; END IF;

  UPDATE public."DoctorShare" s
  SET received = s.received + jsonb_array_length(items), drafts = s.drafts || draft
  WHERE s.id = found_share;
  INSERT INTO public."DoctorNote" (id, "userId", "shareId", "draftId", place, "doctorName",
    kind, content, "createdAt")
  SELECT gen_random_uuid()::text, found_person, found_share, draft, i.ordinality, doctor_name,
    i.value->>'kind', i.value, moment
  FROM jsonb_array_elements(items) WITH ORDINALITY i;
  INSERT INTO public."AuditEntry" ("eventId", "eventType", "subjectId", "targetUserId", metadata,
    "policyVersion", "requestSource", "createdAt")
  SELECT gen_random_uuid()::text, 'doctor_note.received', found_share, found_person,
    '{}', policy_version, 'web', moment
  FROM jsonb_array_elements(items);
  RETURN 'saved';
END;
$$;
REVOKE EXECUTE ON FUNCTION
  app.leave_doctor_notes(text, text, uuid, text, jsonb, text[], text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.leave_doctor_notes(text, text, uuid, text, jsonb, text[], text[], text) TO familia_app;
