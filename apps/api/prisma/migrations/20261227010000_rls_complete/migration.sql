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
-- An alert can hold a private note, and may be sent anonymously, so recipients
-- do not see this row. app.received_alerts() gives them what the inbox shows.
ALTER TABLE "Alert" ENABLE ROW LEVEL SECURITY;
CREATE POLICY alert_sender ON "Alert" TO familia_app
  USING ("senderUserId" = app.current_user_id());

-- The subqueries read "Alert" and "FamilyRelationship" as the same user, so
-- they find only my own alerts and relatives. Those policies do not refer back
-- to this table, so there is no recursion.
ALTER TABLE "AlertRecipient" ENABLE ROW LEVEL SECURITY;
CREATE POLICY alert_recipient_select ON "AlertRecipient" FOR SELECT TO familia_app
  USING (
    "recipientUserId" = app.current_user_id()
    OR EXISTS (SELECT 1 FROM "Alert" a WHERE a.id = "AlertRecipient"."alertId")
  );
-- Being the recipient is not enough to add a row: that would let anyone add
-- themselves to another person's alert and read it.
CREATE POLICY alert_recipient_sender_insert ON "AlertRecipient" FOR INSERT TO familia_app
  WITH CHECK (
    EXISTS (SELECT 1 FROM "Alert" a WHERE a.id = "AlertRecipient"."alertId")
    AND EXISTS (
      SELECT 1 FROM "FamilyRelationship" r
      WHERE r."relatedUserId" = "AlertRecipient"."recipientUserId"
    )
  );

-- ─── Audit trail ──────────────────────────────────────────────────────
-- People read what was done to them, and write what they did. The grants allow
-- no role to change or remove an entry.
ALTER TABLE "AuditEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_entry_target_select ON "AuditEntry" FOR SELECT TO familia_app
  USING ("targetUserId" = app.current_user_id());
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
-- sender is to me. preset_scopes are the scopes of the preset in the invite.
-- The API's own code supplies both, and the preset itself comes from the invite.
CREATE FUNCTION app.accept_family_invite(
  token_hash text,
  relationship text,
  inverse_relationship text,
  preset_scopes text[],
  consent_terms_version text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp := timezone('UTC', now());
  invite public."FamilyInvite";
BEGIN
  SELECT * INTO invite FROM app.close_family_invite(token_hash, 'accepted');
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public."FamilyRelationship" (
    id, "userId", "relatedUserId", type, "biologicalLink", "biologicalConfidence", visibility,
    "updatedAt"
  )
  SELECT gen_random_uuid()::text, side.user_id, side.related_id, side.type,
    invite."proposedBiologicalLink", invite."proposedBiologicalLink"::int, 'visible_to_family',
    utc_now
  FROM (VALUES
    (invite."senderUserId", me, relationship),
    (me, invite."senderUserId", inverse_relationship)
  ) AS side (user_id, related_id, type)
  ON CONFLICT ("userId", "relatedUserId", type) DO NOTHING;

  IF invite."proposedPreset" <> 'none' THEN
    INSERT INTO public."ConsentGrant" (
      id, "grantorUserId", "recipientUserId", preset, scopes, purposes, "consentTermsVersion",
      "validFrom", state, "updatedAt"
    ) VALUES (
      gen_random_uuid()::text, invite."senderUserId", me, invite."proposedPreset", preset_scopes,
      ARRAY['read'], consent_terms_version, utc_now, 'active', utc_now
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

-- Ends one of my relationships, for both people, and revokes every active grant
-- between us. Returns the IDs of those grants, or NULL, with nothing changed, if
-- the relationship is not mine.
--
-- inverse_type is what the other person calls the relationship. Two people can
-- be related in more than one way: the others stay, but once I have none left,
-- so does the other person.
CREATE FUNCTION app.remove_family_relationship(relationship_id text, inverse_type text)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  other text;
  revoked text[];
BEGIN
  DELETE FROM public."FamilyRelationship"
  WHERE id = relationship_id AND "userId" = me
  RETURNING "relatedUserId" INTO other;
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

  WITH ended AS (
    UPDATE public."ConsentGrant"
    SET state = 'revoked', "updatedAt" = timezone('UTC', now())
    WHERE state = 'active'
      AND (
        ("grantorUserId" = me AND "recipientUserId" = other)
        OR ("grantorUserId" = other AND "recipientUserId" = me)
      )
    RETURNING id
  )
  SELECT coalesce(array_agg(id), '{}') INTO revoked FROM ended;
  RETURN revoked;
END;
$$;

-- What the inbox shows of the alerts I received. It leaves out who sent them
-- and the private note.
CREATE FUNCTION app.received_alerts(alert_ids text[])
RETURNS TABLE (id text, type text, topic text, "disclosureMode" text, "sentAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT a.id, a.type, a.topic, a."disclosureMode", a."sentAt"
  FROM public."Alert" a
  WHERE a.id = ANY (alert_ids)
    AND EXISTS (
      SELECT 1 FROM public."AlertRecipient" r
      WHERE r."alertId" = a.id AND r."recipientUserId" = app.current_user_id()
    );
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
  app.accept_family_invite(text, text, text, text[], text),
  app.relatives(),
  app.remove_family_relationship(text, text),
  app.received_alerts(text[]),
  app.acknowledge_alert(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.find_family_invite(text),
  app.decline_family_invite(text),
  app.accept_family_invite(text, text, text, text[], text),
  app.relatives(),
  app.remove_family_relationship(text, text),
  app.received_alerts(text[]),
  app.acknowledge_alert(text)
TO familia_app;
