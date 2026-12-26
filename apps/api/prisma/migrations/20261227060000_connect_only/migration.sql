-- An invite only connects two people. Accepting one gives no access to anyone's
-- records, until people can choose what to share. Grants from before stay as they
-- are: nothing reads them.

-- ─── Related by blood ─────────────────────────────────────────────────
-- Each person answers for themselves, if they want to, and only they see it: it
-- can reveal an adoption or a donor. NULL means that they did not say.
ALTER TABLE "FamilyRelationship"
  ALTER COLUMN "biologicalLink" DROP NOT NULL,
  ALTER COLUMN "biologicalLink" DROP DEFAULT;
ALTER TABLE "FamilyInvite" ALTER COLUMN "proposedBiologicalLink" DROP NOT NULL;

-- What is there was not an answer: the form came with it filled in, and accepting
-- an invite copied it to the other person.
UPDATE "FamilyRelationship" SET "biologicalLink" = NULL, "biologicalConfidence" = 0;
UPDATE "FamilyInvite" SET "proposedBiologicalLink" = NULL;

-- Both people see what they are to each other, so that says nothing about it either.
-- Two people can have both the old word and the new one: the new one stays, with what
-- was chosen in either.
UPDATE "FamilyRelationship" kept
SET "doNotAlert" = kept."doNotAlert" OR old."doNotAlert",
  deceased = kept.deceased OR old.deceased,
  "deceasedAt" = coalesce(kept."deceasedAt", old."deceasedAt"),
  notes = nullif(concat_ws(E'\n', kept.notes, old.notes), ''),
  "createdAt" = least(kept."createdAt", old."createdAt")
FROM "FamilyRelationship" old
WHERE old."userId" = kept."userId" AND old."relatedUserId" = kept."relatedUserId"
  AND old.type = 'biological_' || kept.type;
DELETE FROM "FamilyRelationship" old
USING "FamilyRelationship" kept
WHERE old."userId" = kept."userId" AND old."relatedUserId" = kept."relatedUserId"
  AND old.type = 'biological_' || kept.type;
UPDATE "FamilyRelationship" SET type = substr(type, length('biological_') + 1)
WHERE starts_with(type, 'biological_');
UPDATE "FamilyInvite"
SET "proposedRelationship" = substr("proposedRelationship", length('biological_') + 1)
WHERE starts_with("proposedRelationship", 'biological_');

-- They were made with the old form, and last ten minutes at most.
UPDATE "FamilyInvite" SET state = 'expired'
WHERE state IN ('pending', 'consumed_pending_acceptance');

-- ─── Open invites end with the connection ─────────────────────────────
-- An invite does not say who has its link, so removing someone cannot close the
-- ones that they have. It adds them here instead.
ALTER TABLE "FamilyInvite" ADD COLUMN "endedForUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The functions below replace those in 20261227010000_rls_complete, which explains
-- how they are written.

-- As before, with the first name of who sent it, and without what is not for the person
-- who holds the link. The old API called some relatives 'biological_'.
DROP FUNCTION app.find_family_invite(text);
CREATE FUNCTION app.find_family_invite(token_hash text)
RETURNS TABLE (
  id text,
  "senderUserId" text,
  "senderFirstName" text,
  "proposedRelationship" text,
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
    SELECT i.id, i."senderUserId", trim(u."firstName"),
      regexp_replace(i."proposedRelationship", '^biological_', ''), i.state, i."expiresAt"
    FROM public."FamilyInvite" i JOIN public."User" u ON u.id = i."senderUserId"
    WHERE i."tokenHash" = token_hash;
END;
$$;

-- As before, but not for someone it has ended for.
CREATE OR REPLACE FUNCTION app.close_family_invite(token_hash text, new_state text)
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
    AND app.current_user_id() <> ALL (coalesce("endedForUserIds", '{}'))
  RETURNING *;
$$;

-- Accepts an invite: links the sender and me as relatives, and nothing more. False
-- if it was not open to me.
--
-- relationship is what I am to the sender, and inverse_relationship what the
-- sender is to me. biological_link is what I say about it, or NULL. It goes in my
-- row, and what the sender said in theirs. An invite that the old API made came with
-- an answer that nobody gave, so that one does not count. Such an invite has the old
-- word for a relative, or offers to share.
DROP FUNCTION app.accept_family_invite(text, text, text, text);
CREATE FUNCTION app.accept_family_invite(
  token_hash text,
  relationship text,
  inverse_relationship text,
  biological_link boolean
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

  INSERT INTO public."FamilyRelationship" AS r (
    id, "userId", "relatedUserId", type, "biologicalLink", "biologicalConfidence", visibility,
    "createdAt", "updatedAt"
  )
  SELECT gen_random_uuid()::text, side.user_id, side.related_id,
    regexp_replace(side.type, '^biological_', ''),
    side.biological, coalesce(side.biological::int, 0), 'visible_only_to_both', utc_now, utc_now
  FROM (VALUES
    (
      invite."senderUserId", me, relationship,
      CASE WHEN invite."proposedPreset" = 'none'
        AND NOT starts_with(invite."proposedRelationship", 'biological_')
        THEN invite."proposedBiologicalLink" END
    ),
    (me, invite."senderUserId", inverse_relationship, biological_link)
  ) AS side (user_id, related_id, type, biological)
  -- Already connected: only a new answer changes anything.
  ON CONFLICT ("userId", "relatedUserId", type) DO UPDATE
  SET "biologicalLink" = EXCLUDED."biologicalLink",
    "biologicalConfidence" = EXCLUDED."biologicalConfidence",
    "updatedAt" = utc_now
  WHERE EXCLUDED."biologicalLink" IS NOT NULL;
  RETURN true;
END;
$$;

-- Ends one of my relationships, for both people, revokes every grant between us
-- that is not already over, and ends the invites of either that are still open, for
-- the other. Returns those grants, with the state each had, or NULL, with nothing
-- changed, if the relationship is not mine or already gone.
--
-- inverse_type is what the other person calls the relationship. Two people can
-- be related in more than one way: the others stay, but once I have none left,
-- so does the other person.
CREATE OR REPLACE FUNCTION app.remove_family_relationship(
  relationship_id text,
  inverse_type text
)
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

  -- In one order, as someone else may be ending the same ones at this moment.
  WITH still_open AS (
    SELECT i.id FROM public."FamilyInvite" i
    WHERE i."senderUserId" IN (me, other)
      AND i.state IN ('pending', 'consumed_pending_acceptance')
    ORDER BY i.id FOR UPDATE
  )
  UPDATE public."FamilyInvite" i
  SET "endedForUserIds" =
    array_append(i."endedForUserIds", CASE WHEN i."senderUserId" = me THEN other ELSE me END)
  FROM still_open
  WHERE i.id = still_open.id AND other IS NOT NULL;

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

-- My relatives by blood, where both of us said so. Two people can be connected in more
-- than one way: a "no" of either on any of those connections counts. The words of an
-- alert depend on it, so the app must not show it to me: it says what the other person
-- answered.
CREATE FUNCTION app.agreed_blood_relatives() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT DISTINCT mine."relatedUserId"
  FROM public."FamilyRelationship" mine
  JOIN public."FamilyRelationship" theirs
    ON theirs."userId" = mine."relatedUserId" AND theirs."relatedUserId" = mine."userId"
  WHERE mine."userId" = app.current_user_id() AND mine."biologicalLink" AND theirs."biologicalLink"
    AND NOT EXISTS (
      SELECT 1 FROM public."FamilyRelationship" said_no
      WHERE NOT said_no."biologicalLink"
        AND (said_no."userId", said_no."relatedUserId") IN (
          (mine."userId", mine."relatedUserId"),
          (mine."relatedUserId", mine."userId")
        )
    );
$$;

-- ─── Alerts ───────────────────────────────────────────────────────────
-- As before, but it says only whether an alert is urgent. That one was about a risk
-- that can run in families is in its words, for those it is meant for; anyone else
-- would learn from it that the sender did not say they are related by blood.
--
-- Some old alerts told people, for a sender who had not said so, that they are not
-- affected. What was sent stays as it is, and is no longer shown.
CREATE OR REPLACE FUNCTION app.received_alerts(max_rows integer)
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
  SELECT a.id, CASE WHEN a.type = 'emergency' THEN 'emergency' ELSE 'update' END, a.topic,
    a."disclosureMode", a."sentAt",
    CASE WHEN r."messageVariantKey" = 'alert.hereditary.nonBiological'
      THEN split_part(r."renderedMessage", ' has shared a health concern', 1)
        || ' shared a health update they''d like you to know about.'
      ELSE r."renderedMessage" END,
    r.state, r."openedAt", r."acknowledgedAt"
  FROM public."AlertRecipient" r JOIN public."Alert" a ON a.id = r."alertId"
  WHERE r."recipientUserId" = app.current_user_id()
  ORDER BY a."sentAt" DESC NULLS LAST, a.id
  LIMIT max_rows;
$$;

-- As before, but the other person must have a connection too. Some old ones are on
-- one side only, and that person has nothing to remove.
DROP POLICY alert_recipient_sender_insert ON "AlertRecipient";
CREATE POLICY alert_recipient_sender_insert ON "AlertRecipient" FOR INSERT TO familia_app
  WITH CHECK (
    EXISTS (SELECT 1 FROM "Alert" a WHERE a.id = "AlertRecipient"."alertId")
    AND "recipientUserId" IN (SELECT id FROM app.relatives())
  );

REVOKE EXECUTE ON FUNCTION
  app.find_family_invite(text),
  app.accept_family_invite(text, text, text, boolean),
  app.agreed_blood_relatives()
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.find_family_invite(text),
  app.accept_family_invite(text, text, text, boolean),
  app.agreed_blood_relatives()
TO familia_app;
