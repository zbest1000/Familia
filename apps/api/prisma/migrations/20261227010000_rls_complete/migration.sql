-- Row-level security for every remaining table, and the few steps in which one
-- person may touch another's rows.
--
-- The policies for one owner per row are in 20260427030000_rls_per_user, and
-- those for sign-in in 20261227003000_sign_in_policies. A verb without a policy
-- below is refused. "Me" is app.current_user_id(); with no user set it is NULL,
-- which matches nothing.
--
-- tests/invariants checks all of this, for every table.

-- ─── Consent ──────────────────────────────────────────────────────────
-- Both people see a grant. Only the person who gave it can write it.
ALTER TABLE "ConsentGrant" ENABLE ROW LEVEL SECURITY;
CREATE POLICY consent_grant_grantor ON "ConsentGrant" TO familia_app
  USING ("grantorUserId" = app.current_user_id());
CREATE POLICY consent_grant_recipient_select ON "ConsentGrant" FOR SELECT TO familia_app
  USING ("recipientUserId" = app.current_user_id());

-- A policy sees only the new row, so it cannot stop the grantor from handing an
-- existing grant to somebody else.
CREATE FUNCTION app.keep_grant_recipient() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'the recipient of a consent grant cannot be changed'
    USING ERRCODE = 'check_violation';
END;
$$;
CREATE TRIGGER consent_grant_keep_recipient BEFORE UPDATE ON "ConsentGrant"
  FOR EACH ROW WHEN (NEW."recipientUserId" IS DISTINCT FROM OLD."recipientUserId")
  EXECUTE FUNCTION app.keep_grant_recipient();

-- ─── Family ───────────────────────────────────────────────────────────
-- The person who holds the link uses the functions below instead.
ALTER TABLE "FamilyInvite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_invite_sender ON "FamilyInvite" TO familia_app
  USING ("senderUserId" = app.current_user_id());

-- Read only. A relationship is made and ended for both people at once, by
-- app.accept_family_invite() and app.remove_family_relationship(). Otherwise
-- anyone could name a stranger as a relative and send them alerts.
DROP POLICY family_relationship_self ON "FamilyRelationship";
CREATE POLICY family_relationship_self ON "FamilyRelationship" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id());

-- Read only, until co-managers are designed; nothing uses them yet. The old
-- policy let people make themselves co-manager of someone else's profile.
DROP POLICY profile_comanager_self ON "ProfileCoManager";
CREATE POLICY profile_comanager_self ON "ProfileCoManager" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id());

-- ─── Alerts ───────────────────────────────────────────────────────────
-- Only the sender sees these rows. An alert can hold a private note and may be
-- anonymous, and the recipient's row says how the two are related, which can
-- name the sender: most people have one spouse. app.received_alerts() gives the
-- recipient what the inbox shows.
ALTER TABLE "Alert" ENABLE ROW LEVEL SECURITY;
CREATE POLICY alert_sender ON "Alert" TO familia_app
  USING ("senderUserId" = app.current_user_id());

-- The subqueries read "Alert" and "FamilyRelationship" as the same user, so
-- they find only my own alerts and relatives. Those policies do not refer back
-- to this table, so there is no recursion.
ALTER TABLE "AlertRecipient" ENABLE ROW LEVEL SECURITY;
CREATE POLICY alert_recipient_sender_select ON "AlertRecipient" FOR SELECT TO familia_app
  USING (EXISTS (SELECT 1 FROM "Alert" a WHERE a.id = "AlertRecipient"."alertId"));
-- Recipients cannot add themselves to someone's alert, and senders reach only
-- their own relatives.
CREATE POLICY alert_recipient_sender_insert ON "AlertRecipient" FOR INSERT TO familia_app
  WITH CHECK (
    EXISTS (SELECT 1 FROM "Alert" a WHERE a.id = "AlertRecipient"."alertId")
    AND EXISTS (
      SELECT 1 FROM "FamilyRelationship" r
      WHERE r."relatedUserId" = "AlertRecipient"."recipientUserId"
    )
  );

-- ─── Audit trail ──────────────────────────────────────────────────────
-- People write what they did, and read here only what they did to themselves.
-- They read what others did to them through app.audit_trail(), because a policy
-- cannot hide a column: the row holds the other person's IP address, and who
-- sent an anonymous alert. The grants allow no role to change or remove an entry.
ALTER TABLE "AuditEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_entry_self_select ON "AuditEntry" FOR SELECT TO familia_app
  USING (
    "targetUserId" = app.current_user_id() AND "actorUserId" = app.current_user_id()
  );
CREATE POLICY audit_entry_actor_insert ON "AuditEntry" FOR INSERT TO familia_app
  WITH CHECK ("actorUserId" = app.current_user_id());
-- Sign-up, sign-in and sign-out are recorded before a user is set. They are
-- always about the person who did them.
CREATE POLICY audit_entry_system_insert ON "AuditEntry" FOR INSERT TO familia_system
  WITH CHECK ("actorUserId" = "targetUserId");

-- ─── Steps that involve another person's rows ─────────────────────────
-- These run as the owner of the tables, so row-level security does not apply
-- inside them: each one checks app.current_user_id() itself. Each has a fixed
-- search_path and full table names, so a caller cannot swap in other tables.
-- Prisma stores times without a zone, in UTC.

-- What each preset shares. The same list as presetScopes() in
-- packages/consent-engine, which a test compares it with. It is here so that the
-- database, not the person accepting an invite, decides what they may see.
CREATE FUNCTION app.preset_scopes(preset text) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE preset
    WHEN 'emergency' THEN ARRAY['emergency_profile']
    WHEN 'care_bundle' THEN ARRAY[
      'emergency_profile', 'encounters', 'labs', 'imaging', 'procedures', 'immunizations',
      'dental', 'vision', 'wearables_aggregate', 'check_ins_aggregate', 'documents_general',
      'conditions', 'medications', 'allergies'
    ]
    WHEN 'full_record' THEN ARRAY[
      'emergency_profile', 'conditions', 'medications', 'allergies', 'immunizations',
      'encounters', 'labs', 'procedures', 'imaging', 'dental', 'vision', 'lifestyle',
      'wearables_aggregate', 'wearables_raw', 'documents_general', 'check_ins_aggregate',
      'reproductive', 'sexual', 'controlled_substances', 'substance_use',
      'family_relationship_status'
    ]
    ELSE ARRAY[]::text[]
  END;
$$;

-- The invite for a token's hash. Needs the exact hash, so it cannot be used to
-- list invites. The caller may be signed out, but some user ID must be set.
-- Marks an invite that is past its time as expired.
CREATE FUNCTION app.find_family_invite(token_hash text)
RETURNS TABLE (
  id text,
  "senderUserId" text,
  "proposedRelationship" text,
  "proposedBiologicalLink" boolean,
  "proposedPreset" text,
  "proposedReciprocalPreset" text,
  state text,
  "expiresAt" timestamp(3)
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF app.current_user_id() IS NULL THEN
    RETURN;
  END IF;

  UPDATE public."FamilyInvite" i SET state = 'expired'
  WHERE i."tokenHash" = token_hash
    AND i.state IN ('pending', 'consumed_pending_acceptance')
    AND i."expiresAt" < timezone('UTC', now());

  RETURN QUERY
    SELECT i.id, i."senderUserId", i."proposedRelationship", i."proposedBiologicalLink",
      i."proposedPreset", i."proposedReciprocalPreset", i.state, i."expiresAt"
    FROM public."FamilyInvite" i
    WHERE i."tokenHash" = token_hash;
END;
$$;

-- Makes changes to the relationship between two people wait for each other, until
-- the end of the transaction. Otherwise one of them could end it while the other
-- accepts an invite, and access that neither statement could see would remain.
-- Take it before looking at any row that the decision depends on: a statement
-- sees only what was saved before it started.
CREATE FUNCTION app.lock_two_people(one text, other text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  SELECT pg_advisory_xact_lock(
    hashtextextended(least(one, other) || ' ' || greatest(one, other), 0)
  );
$$;

-- Closes an open invite in my name. Returns the invite, or no row if the hash
-- is wrong, the invite is mine, or it is no longer open. The update locks the
-- row, so of two people with one link only the first succeeds.
-- For the two functions below; nobody else may run it.
CREATE FUNCTION app.close_family_invite(token_hash text, new_state text)
RETURNS SETOF public."FamilyInvite"
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE public."FamilyInvite"
  SET state = new_state,
    "recipientUserId" = app.current_user_id(),
    "consumedAt" = timezone('UTC', now()),
    "acceptedAt" = CASE WHEN new_state = 'accepted' THEN timezone('UTC', now()) END,
    "declinedAt" = CASE WHEN new_state = 'declined' THEN timezone('UTC', now()) END
  WHERE "tokenHash" = token_hash
    AND state IN ('pending', 'consumed_pending_acceptance')
    AND "expiresAt" >= timezone('UTC', now())
    AND "senderUserId" <> app.current_user_id()
  RETURNING *;
$$;

-- Declines an invite. False if it was not open to me.
CREATE FUNCTION app.decline_family_invite(token_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM app.close_family_invite(token_hash, 'declined');
  RETURN FOUND;
END;
$$;

-- Accepts an invite: links the sender and me as relatives, and gives me the
-- access that the sender proposed. False if it was not open to me.
--
-- relationship is what I am to the sender, and inverse_relationship what the
-- sender is to me. What I may see comes from the invite, never from the caller.
CREATE FUNCTION app.accept_family_invite(
  token_hash text,
  relationship text,
  inverse_relationship text,
  consent_terms_version text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp := timezone('UTC', now());
  sender text;
  invite public."FamilyInvite";
BEGIN
  SELECT "senderUserId" INTO sender FROM public."FamilyInvite" WHERE "tokenHash" = token_hash;
  PERFORM app.lock_two_people(me, sender);

  SELECT * INTO invite FROM app.close_family_invite(token_hash, 'accepted');
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public."FamilyRelationship" (
    id, "userId", "relatedUserId", type, "biologicalLink", "biologicalConfidence", visibility,
    "createdAt", "updatedAt"
  )
  SELECT gen_random_uuid()::text, side.user_id, side.related_id, side.type,
    invite."proposedBiologicalLink", invite."proposedBiologicalLink"::int, 'visible_to_family',
    utc_now, utc_now
  FROM (VALUES
    (invite."senderUserId", me, relationship),
    (me, invite."senderUserId", inverse_relationship)
  ) AS side (user_id, related_id, type)
  ON CONFLICT ("userId", "relatedUserId", type) DO NOTHING;

  IF invite."proposedPreset" <> 'none' THEN
    INSERT INTO public."ConsentGrant" (
      id, "grantorUserId", "recipientUserId", preset, scopes, purposes, "consentTermsVersion",
      "validFrom", state, "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid()::text, invite."senderUserId", me, invite."proposedPreset",
      app.preset_scopes(invite."proposedPreset"), ARRAY['read'], consent_terms_version,
      utc_now, 'active', utc_now, utc_now
    );
  END IF;
  RETURN true;
END;
$$;

-- The names of my relatives, and nothing else about them. Both people must
-- have the relationship, so a one-sided claim reveals no name.
CREATE FUNCTION app.relatives()
RETURNS TABLE (id text, "firstName" text, "lastName" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.id, u."firstName", u."lastName"
  FROM public."User" u
  WHERE EXISTS (
      SELECT 1 FROM public."FamilyRelationship" mine
      WHERE mine."userId" = app.current_user_id() AND mine."relatedUserId" = u.id
    )
    AND EXISTS (
      SELECT 1 FROM public."FamilyRelationship" theirs
      WHERE theirs."userId" = u.id AND theirs."relatedUserId" = app.current_user_id()
    );
$$;

-- Ends one of my relationships, for both people, and revokes every grant between
-- us that is not already over. Returns those grants, with the state each had, or
-- NULL, with nothing changed, if the relationship is not mine or already gone.
--
-- inverse_type is what the other person calls the relationship. Two people can
-- be related in more than one way: the others stay, but once I have none left,
-- so does the other person.
CREATE FUNCTION app.remove_family_relationship(relationship_id text, inverse_type text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  other text;
  revoked jsonb;
BEGIN
  SELECT "relatedUserId" INTO other FROM public."FamilyRelationship"
  WHERE id = relationship_id AND "userId" = me;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  PERFORM app.lock_two_people(me, other);

  DELETE FROM public."FamilyRelationship" WHERE id = relationship_id AND "userId" = me;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  DELETE FROM public."FamilyRelationship" theirs
  WHERE theirs."userId" = other AND theirs."relatedUserId" = me
    AND (
      theirs.type = inverse_type
      OR NOT EXISTS (
        SELECT 1 FROM public."FamilyRelationship" mine
        WHERE mine."userId" = me AND mine."relatedUserId" = other
      )
    );

  WITH between_us AS (
    SELECT id, state FROM public."ConsentGrant"
    WHERE state NOT IN ('expired', 'revoked', 'superseded', 'declined')
      AND (
        ("grantorUserId" = me AND "recipientUserId" = other)
        OR ("grantorUserId" = other AND "recipientUserId" = me)
      )
    ORDER BY id FOR UPDATE
  ), ended AS (
    UPDATE public."ConsentGrant" g
    SET state = 'revoked', "updatedAt" = timezone('UTC', now())
    FROM between_us
    WHERE g.id = between_us.id
    RETURNING g.id, between_us.state
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'state', state)), '[]') INTO revoked
  FROM ended;
  RETURN revoked;
END;
$$;

-- What the inbox shows of the alerts I received, newest first. It leaves out who
-- sent them, how we are related, and the private note.
CREATE FUNCTION app.received_alerts(max_rows integer)
RETURNS TABLE (
  "alertId" text,
  type text,
  topic text,
  "disclosureMode" text,
  "sentAt" timestamp(3),
  "renderedMessage" text,
  state text,
  "openedAt" timestamp(3),
  "acknowledgedAt" timestamp(3)
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT a.id, a.type, a.topic, a."disclosureMode", a."sentAt", r."renderedMessage", r.state,
    r."openedAt", r."acknowledgedAt"
  FROM public."AlertRecipient" r JOIN public."Alert" a ON a.id = r."alertId"
  WHERE r."recipientUserId" = app.current_user_id()
  ORDER BY a."sentAt" DESC NULLS LAST, a.id
  LIMIT max_rows;
$$;

-- Audit entries about me, newest first, starting after a given entry.
--
-- Another person's IP address is never shown. Who sent an alert is shown only if
-- they chose to be identified; the details go too, as they say how we are
-- related. If the alert is gone, its sender stays hidden.
CREATE FUNCTION app.audit_trail(
  only_by_me boolean,
  only_event_type text,
  after_event_id text,
  max_rows integer
) RETURNS TABLE (
  "eventId" text,
  "eventType" text,
  "subjectId" text,
  "actorUserId" text,
  "targetUserId" text,
  "fromState" text,
  "toState" text,
  metadata jsonb,
  "policyVersion" text,
  "requestSource" text,
  "clientIp" text,
  "createdAt" timestamp(3)
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT e."eventId", e."eventType", e."subjectId",
    CASE WHEN NOT hidden.sender THEN e."actorUserId" END,
    e."targetUserId", e."fromState", e."toState",
    CASE WHEN hidden.sender THEN '{}' ELSE e.metadata END,
    e."policyVersion", e."requestSource",
    CASE WHEN e."actorUserId" = app.current_user_id() THEN e."clientIp" END,
    e."createdAt"
  FROM public."AuditEntry" e
  CROSS JOIN LATERAL (
    SELECT e."eventType" LIKE 'alert.%'
      AND e."actorUserId" IS DISTINCT FROM app.current_user_id()
      AND NOT EXISTS (
        SELECT 1 FROM public."Alert" a
        WHERE a.id = e."subjectId" AND a."disclosureMode" = 'identified'
          -- Once an alert is deleted, anyone can make a new one with its ID.
          AND a."senderUserId" = e."actorUserId"
      ) AS sender
  ) hidden
  WHERE e."targetUserId" = app.current_user_id()
    AND (NOT only_by_me OR e."actorUserId" = app.current_user_id())
    AND (only_event_type IS NULL OR e."eventType" = only_event_type)
    AND (
      after_event_id IS NULL
      OR (e."createdAt", e."eventId") < (
        SELECT c."createdAt", c."eventId" FROM public."AuditEntry" c
        WHERE c."eventId" = after_event_id AND c."targetUserId" = app.current_user_id()
      )
    )
  ORDER BY e."createdAt" DESC, e."eventId" DESC
  LIMIT max_rows;
$$;

-- Marks an alert that I received as read. Returns its state before that, or
-- NULL if I did not receive it. A function, not an UPDATE policy, because a
-- policy cannot stop the recipient from changing the message or the alert.
CREATE FUNCTION app.acknowledge_alert(alert_id text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  previous public."AlertRecipient";
BEGIN
  SELECT * INTO previous FROM public."AlertRecipient"
  WHERE "alertId" = alert_id AND "recipientUserId" = app.current_user_id()
  LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public."AlertRecipient"
  SET state = 'acknowledged',
    "acknowledgedAt" = timezone('UTC', now()),
    "openedAt" = coalesce("openedAt", timezone('UTC', now()))
  WHERE id = previous.id;
  RETURN previous.state;
END;
$$;

-- Postgres lets everyone run a new function, so take that away first.
REVOKE EXECUTE ON FUNCTION
  app.find_family_invite(text),
  app.close_family_invite(text, text),
  app.decline_family_invite(text),
  app.accept_family_invite(text, text, text, text),
  app.relatives(),
  app.remove_family_relationship(text, text),
  app.received_alerts(integer),
  app.audit_trail(boolean, text, text, integer),
  app.acknowledge_alert(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.find_family_invite(text),
  app.decline_family_invite(text),
  app.accept_family_invite(text, text, text, text),
  app.relatives(),
  app.remove_family_relationship(text, text),
  app.received_alerts(integer),
  app.audit_trail(boolean, text, text, integer),
  app.acknowledge_alert(text)
TO familia_app;
