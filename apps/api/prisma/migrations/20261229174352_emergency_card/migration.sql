-- The emergency card: what a person chose to put on it, and the code that opens it without
-- signing in.

CREATE TABLE "EmergencyCard" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "contentChangedAt" TIMESTAMP(3),

    CONSTRAINT "EmergencyCard_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmergencyCard_choice_check" CHECK (jsonb_typeof("choice") = 'object')
);
CREATE UNIQUE INDEX "EmergencyCard_userId_key" ON "EmergencyCard"("userId");
ALTER TABLE "EmergencyCard" ADD CONSTRAINT "EmergencyCard_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EmergencyLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "toldAt" TIMESTAMP(3),

    CONSTRAINT "EmergencyLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmergencyLink_userId_key" ON "EmergencyLink"("userId");
CREATE UNIQUE INDEX "EmergencyLink_tokenHash_key" ON "EmergencyLink"("tokenHash");
ALTER TABLE "EmergencyLink" ADD CONSTRAINT "EmergencyLink_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON "EmergencyCard", "EmergencyLink" TO familia_app;
ALTER TABLE "EmergencyCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyLink" ENABLE ROW LEVEL SECURITY;
CREATE POLICY emergency_card_owner ON "EmergencyCard" FOR ALL TO familia_app
  USING ("userId" = app.current_user_id()) WITH CHECK ("userId" = app.current_user_id());
CREATE POLICY emergency_link_owner ON "EmergencyLink" FOR ALL TO familia_app
  USING ("userId" = app.current_user_id()) WITH CHECK ("userId" = app.current_user_id());

-- Exactly what a stranger sees of a card with this choice (EmergencyView in @familia/domain).
-- The person's own preview and the public page both come from here, so they can't differ. A
-- record is on it only while it is current, and a sensitive one only if the person said yes to
-- that one. No IDs, no notes. `changed_at` is when it last changed. It runs as whoever calls it: the app sees only the records of
-- whoever is signed in.
CREATE FUNCTION app.emergency_card_view(person text, choice jsonb, changed_at timestamp)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  WITH item AS (
    SELECT i.value->>'kind' AS kind, i.value->>'id' AS id, i.ordinality AS place,
      coalesce((i.value->>'sensitive')::boolean, false) AS yes
    FROM jsonb_array_elements(choice->'items') WITH ORDINALITY i
  ), allergy AS (
    SELECT a.*, item.place FROM item JOIN public."Allergy" a ON a.id = item.id
    WHERE item.kind = 'allergy' AND a."userId" = person
      AND app.is_against_none(a.status, a."verificationStatus")
      AND (item.yes OR a.sensitivity = 'standard')
  ), medication AS (
    SELECT m.*, item.place FROM item JOIN public."Medication" m ON m.id = item.id
    WHERE item.kind = 'medication' AND m."userId" = person
      AND app.is_against_none(m.status, NULL)
      AND (item.yes OR m.sensitivity = 'standard')
  ), condition AS (
    SELECT c.*, item.place FROM item JOIN public."Condition" c ON c.id = item.id
    WHERE item.kind = 'condition' AND c."userId" = person
      AND app.is_against_none(c.status, c."verificationStatus")
      AND (item.yes OR c.sensitivity = 'standard')
  )
  SELECT jsonb_build_object(
    'name', CASE WHEN (choice->>'showName')::boolean
      THEN concat_ws(' ', u."firstName", nullif(u."lastName", '')) END,
    'birthDate', CASE WHEN (choice->>'showBirthDate')::boolean
      THEN to_char(u."dateOfBirth", 'YYYY-MM-DD') END,
    'bloodType', choice->>'bloodType',
    'allergies', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', a.allergen, 'reaction', a.reaction, 'severity', a.severity, 'status', a.status
    ) ORDER BY a.place) FROM allergy a), '[]'),
    'medications', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', m.name, 'doseText', m."doseText", 'doseValue', m."doseValue",
      'doseUnit', m."doseUnit", 'route', m.route, 'frequency', m."frequencyText",
      'status', m.status
    ) ORDER BY m.place) FROM medication m), '[]'),
    'conditions', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', c.name, 'status', c.status
    ) ORDER BY c.place) FROM condition c), '[]'),
    'contacts', choice->'contacts',
    'country', u.country,
    'updatedAt', to_char(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
  FROM public."User" u WHERE u.id = person;
$$;
REVOKE EXECUTE ON FUNCTION app.emergency_card_view(text, jsonb, timestamp) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.emergency_card_view(text, jsonb, timestamp) TO familia_app;

-- When what a card shows was changed without saving the card: a chosen record was changed or
-- deleted, or the person's name, birth date or country. Helpers and the printed picture rely
-- on this time, so it never goes back. It can't come from the records themselves, because a
-- deleted one has no time any more. "updatedAt" stays the time that the person saved the card.
-- It runs as the owner, because the worker and the system can change records too.
CREATE FUNCTION app.emergency_card_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  moment timestamp := timezone('UTC', clock_timestamp());
BEGIN
  IF TG_TABLE_NAME = 'User' THEN
    UPDATE public."EmergencyCard"
    SET "contentChangedAt" = greatest("contentChangedAt", moment)
    WHERE "userId" = NEW.id AND (
      NEW.country IS DISTINCT FROM OLD.country
      OR ((choice->>'showName')::boolean AND (NEW."firstName", NEW."lastName")
        IS DISTINCT FROM (OLD."firstName", OLD."lastName"))
      OR ((choice->>'showBirthDate')::boolean
        AND NEW."dateOfBirth" IS DISTINCT FROM OLD."dateOfBirth")
    );
  ELSE
    UPDATE public."EmergencyCard"
    SET "contentChangedAt" = greatest("contentChangedAt", moment)
    WHERE "userId" = OLD."userId"
      AND choice->'items' @> jsonb_build_array(jsonb_build_object('id', OLD.id));
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.emergency_card_changed() FROM PUBLIC;

CREATE TRIGGER emergency_card_changed AFTER UPDATE OR DELETE ON "Allergy"
  FOR EACH ROW EXECUTE FUNCTION app.emergency_card_changed();
CREATE TRIGGER emergency_card_changed AFTER UPDATE OR DELETE ON "Medication"
  FOR EACH ROW EXECUTE FUNCTION app.emergency_card_changed();
CREATE TRIGGER emergency_card_changed AFTER UPDATE OR DELETE ON "Condition"
  FOR EACH ROW EXECUTE FUNCTION app.emergency_card_changed();
CREATE TRIGGER emergency_card_changed
  AFTER UPDATE OF "firstName", "lastName", "dateOfBirth", country ON "User"
  FOR EACH ROW EXECUTE FUNCTION app.emergency_card_changed();

-- Opens a card with its code, for someone who is not signed in. This is the only way to a
-- person's data without being them, and it gives nothing but the view above. No row if the
-- code is unknown, replaced or switched off, if no card was saved, or if the account can't be
-- used. Those are not told apart. It writes down that the card was opened, and nothing about
-- who opened it. `tell` is the person's email address, at most once an hour.
CREATE FUNCTION app.open_emergency_card(
  token_hash text, terms_versions text[], health_versions text[], policy_version text
) RETURNS TABLE (card jsonb, tell text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  person text;
  told timestamp;
  moment timestamp := timezone('UTC', now());
BEGIN
  -- Two at once: the second waits, and then sees that the person was told.
  SELECT l."userId", l."toldAt" INTO person, told
  FROM public."EmergencyLink" l WHERE l."tokenHash" = token_hash FOR UPDATE;
  IF person IS NULL
    OR app.account_state(person, terms_versions, health_versions) IS DISTINCT FROM 'ready'
    OR EXISTS (SELECT 1 FROM public."User" u WHERE u.id = person AND u."deletedAt" IS NOT NULL)
  THEN
    RETURN;
  END IF;

  SELECT app.emergency_card_view(person, c.choice,
    greatest(c."updatedAt", c."contentChangedAt")) INTO card
  FROM public."EmergencyCard" c WHERE c."userId" = person;
  IF card IS NULL THEN RETURN; END IF;

  INSERT INTO public."AuditEntry" ("eventId", "eventType", "subjectId", "targetUserId", metadata,
    "policyVersion", "requestSource", "createdAt")
  VALUES (gen_random_uuid()::text, 'emergency.access_used', person, person, '{}',
    policy_version, 'web', moment);

  IF told IS NULL OR told < moment - interval '1 hour' THEN
    UPDATE public."EmergencyLink" SET "toldAt" = moment WHERE "tokenHash" = token_hash;
    SELECT u.email INTO tell FROM public."User" u WHERE u.id = person;
  END IF;
  RETURN NEXT;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.open_emergency_card(text, text[], text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.open_emergency_card(text, text[], text[], text) TO familia_app;
