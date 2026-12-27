-- What people in a family say about each other: how they are related, and whether they want
-- alerts from someone. Alerts go to people I share a family with, no longer to people I am
-- only connected with through an old invite.
--
-- Each person has their own answers, in "FamilyRelationship". The other person may learn the
-- type, and nothing else: not what was said about blood, not that they are muted, and not
-- that there is a block. All of it ends with the last family that two people share: see
-- app.end_connections().

-- No type: they said nothing about how they are related, but they muted the person.
ALTER TABLE "FamilyRelationship" ALTER COLUMN "type" DROP NOT NULL;

-- The recipient had muted the sender, and never sees this alert.
ALTER TABLE "AlertRecipient" ADD COLUMN "muted" BOOLEAN NOT NULL DEFAULT false;

-- When the recipient read it, if there was a block by then. Only for them, never for the
-- sender: see app.acknowledge_alert().
ALTER TABLE "AlertRecipient" ADD COLUMN "readUnseenAt" TIMESTAMP(3);

-- From the form, so that sending the same alert again does not send another.
ALTER TABLE "Alert" ADD COLUMN "draftId" UUID;
CREATE UNIQUE INDEX "Alert_senderUserId_draftId_key" ON "Alert"("senderUserId", "draftId");
DROP INDEX "Alert_senderUserId_idx";
CREATE INDEX "Alert_senderUserId_createdAt_idx" ON "Alert"("senderUserId", "createdAt");

-- ─── Not for the app ──────────────────────────────────────────────────────

-- What `person` says about `other`: always one row. People connected in the old way may have
-- several rows. Then the newest type counts, and a "no" about blood.
CREATE FUNCTION app.answer_about(person text, other text)
RETURNS TABLE (type text, blood boolean, muted boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT (array_agg(r.type ORDER BY r."updatedAt" DESC, r.id) FILTER (WHERE r.type IS NOT NULL))[1],
    bool_and(r."biologicalLink"), coalesce(bool_or(r."doNotAlert"), false)
  FROM public."FamilyRelationship" r
  WHERE r."userId" = person AND r."relatedUserId" = other;
$$;

-- Replaces all that I say about them. Keeps nothing if I say nothing. The caller holds the
-- lock on the two of us.
CREATE FUNCTION app.save_answer(other text, new_type text, new_blood boolean, new_muted boolean)
RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp := timezone('UTC', now());
  kept text;
BEGIN
  IF new_type IS NOT NULL OR new_muted THEN
    SELECT r.id INTO kept FROM public."FamilyRelationship" r
    WHERE r."userId" = me AND r."relatedUserId" = other
    ORDER BY r.type IS NULL, r."updatedAt" DESC, r.id
    LIMIT 1;
    IF NOT FOUND THEN
      kept := gen_random_uuid()::text;
      INSERT INTO public."FamilyRelationship"
        (id, "userId", "relatedUserId", visibility, "createdAt", "updatedAt")
      VALUES (kept, me, other, 'visible_only_to_both', utc_now, utc_now);
    END IF;
  END IF;
  DELETE FROM public."FamilyRelationship" r
  WHERE r."userId" = me AND r."relatedUserId" = other AND r.id IS DISTINCT FROM kept;
  UPDATE public."FamilyRelationship" r
  SET type = new_type, "biologicalLink" = new_blood,
    "biologicalConfidence" = coalesce(new_blood::int, 0), "doNotAlert" = new_muted,
    "updatedAt" = utc_now
  WHERE r.id = kept;
END;
$$;

-- Whether I may say something about them. Waits for whatever ends or blocks our connection at
-- this moment, which then waits for the caller.
CREATE FUNCTION app.lock_connection(other text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.connected_people() p WHERE p."userId" = other) THEN
    RETURN false;
  END IF;
  PERFORM app.lock_two_people(app.current_user_id(), other);
  RETURN EXISTS (SELECT 1 FROM app.connected_people() p WHERE p."userId" = other);
END;
$$;

-- ─── How we are related, and muting ───────────────────────────────────────

-- What I and someone in my families say about each other. No row for anyone else. That they
-- would rather not say is theirs to know, and that they muted me too.
CREATE FUNCTION app.answers_with(user_id text)
RETURNS TABLE (type text, "biologicalLink" boolean, muted boolean, "theirType" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT mine.type, mine.blood, mine.muted, nullif(theirs.type, 'not_said')
  FROM app.connected_people() p
    CROSS JOIN LATERAL app.answer_about(app.current_user_id(), p."userId") mine
    CROSS JOIN LATERAL app.answer_about(p."userId", app.current_user_id()) theirs
  WHERE p."userId" = user_id;
$$;

-- Without a type, takes back all that I said. `keep_blood`: they did not send an answer about
-- blood now. False if we are not connected.
CREATE FUNCTION app.set_relationship(
  user_id text, new_type text, new_blood boolean, keep_blood boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  before record;
BEGIN
  IF NOT app.lock_connection(user_id) THEN
    RETURN false;
  END IF;
  SELECT * INTO before FROM app.answer_about(app.current_user_id(), user_id);
  PERFORM app.save_answer(
    user_id, new_type,
    CASE WHEN new_type IS NULL THEN NULL WHEN keep_blood THEN before.blood ELSE new_blood END,
    before.muted
  );
  RETURN true;
END;
$$;

-- False if we are not connected.
CREATE FUNCTION app.set_muted(user_id text, new_muted boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  before record;
BEGIN
  IF NOT app.lock_connection(user_id) THEN
    RETURN false;
  END IF;
  SELECT * INTO before FROM app.answer_about(app.current_user_id(), user_id);
  PERFORM app.save_answer(user_id, before.type, before.blood, new_muted);
  RETURN true;
END;
$$;

-- ─── What a block and a mute hide on the old family page ──────────────────

-- My own rows, without those about someone with a block between us. A row about a person who
-- has no name any more would tell that they are blocked: without it, it looks as if they left.
CREATE FUNCTION app.my_relationships() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.id FROM public."FamilyRelationship" r
  WHERE r."userId" = app.current_user_id()
    AND NOT app.has_block_between(r."userId", r."relatedUserId");
$$;

DROP POLICY family_relationship_self ON "FamilyRelationship";
CREATE POLICY family_relationship_self ON "FamilyRelationship" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id() AND id IN (SELECT app.my_relationships()));

-- As before, but it takes back only answers: muting is not the other person's to undo.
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
  taken_back text[];
  revoked jsonb;
BEGIN
  SELECT "relatedUserId" INTO other FROM public."FamilyRelationship"
  WHERE id = relationship_id AND "userId" = me AND type IS NOT NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  PERFORM app.lock_two_people(me, other);

  -- Again, as it may have been taken back while this waited.
  PERFORM 1 FROM public."FamilyRelationship"
  WHERE id = relationship_id AND "userId" = me AND type IS NOT NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  WITH mine_left AS (
    SELECT 1 FROM public."FamilyRelationship" mine
    WHERE mine."userId" = me AND mine."relatedUserId" = other AND mine.id <> relationship_id
      AND mine.type IS NOT NULL
  )
  SELECT array_agg(r.id) INTO taken_back
  FROM public."FamilyRelationship" r
  WHERE r.id = relationship_id
    OR (
      r."userId" = other AND r."relatedUserId" = me AND r.type IS NOT NULL
      AND (r.type = inverse_type OR NOT EXISTS (SELECT 1 FROM mine_left))
    );
  DELETE FROM public."FamilyRelationship" WHERE id = ANY (taken_back) AND NOT "doNotAlert";
  UPDATE public."FamilyRelationship"
  SET type = NULL, "biologicalLink" = NULL, "biologicalConfidence" = 0
  WHERE id = ANY (taken_back);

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

-- ─── Alerts ───────────────────────────────────────────────────────────────

-- Everyone I can send an alert to, with what decides its words. "byBlood": both said so.
-- "muted": they muted me. The API must not tell the sender that, nor what the other said.
CREATE FUNCTION app.alert_recipients()
RETURNS TABLE (
  "userId" text, type text, "theirType" text, "byBlood" boolean, muted boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT p."userId", mine.type, theirs.type,
    p."userId" IN (SELECT app.agreed_blood_relatives()), theirs.muted
  FROM app.connected_people() p
    CROSS JOIN LATERAL app.answer_about(app.current_user_id(), p."userId") mine
    CROSS JOIN LATERAL app.answer_about(p."userId", app.current_user_id()) theirs;
$$;

-- One alert of mine at a time, until the end of the transaction: otherwise several at the same
-- moment would not count each other. Before any lock on two people. The same lock as for the
-- number of families that I am in.
CREATE FUNCTION app.lock_my_alerts() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$ SELECT app.lock_person(app.current_user_id()) $$;

-- Whether I have to wait before I send an alert to these people: no row if not. "nextAt" is
-- when I can send it. "userIds" are those who had as many from me as they may get. It is empty
-- if I have sent too many in all, and then it does not help to leave someone out. The numbers
-- are ALERT_LIMITS in @familia/domain, which says why.
--
-- It counts what I sent, whoever got it. So it is the same whether or not someone has muted
-- me, and says nothing about a block.
CREATE FUNCTION app.alert_limit(urgent boolean, recipients text[])
RETURNS TABLE ("nextAt" timestamp(3), "userIds" text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH mine AS (
    SELECT a.id, a."createdAt" + interval '24 hours' AS over
    FROM public."Alert" a
    WHERE a."senderUserId" = app.current_user_id() AND (a.type = 'emergency') = urgent
      AND a."createdAt" > timezone('UTC', now()) - interval '24 hours'
  ), of_all AS (
    -- The one that has to be over, counted from the newest.
    SELECT over FROM mine ORDER BY over DESC
    LIMIT 1 OFFSET CASE WHEN urgent THEN 10 ELSE 20 END - 1
  ), of_each AS (
    SELECT person, (
      SELECT over FROM mine
      WHERE EXISTS (
        SELECT 1 FROM public."AlertRecipient" r
        WHERE r."alertId" = mine.id AND r."recipientUserId" = person
      )
      ORDER BY over DESC LIMIT 1 OFFSET CASE WHEN urgent THEN 3 ELSE 5 END - 1
    ) AS over
    FROM unnest(recipients) person
  )
  SELECT greatest((SELECT over FROM of_all), max(e.over)),
    CASE WHEN EXISTS (SELECT 1 FROM of_all) THEN '{}'
      ELSE array_agg(e.person ORDER BY e.person) FILTER (WHERE e.over IS NOT NULL) END
  FROM of_each e
  HAVING EXISTS (SELECT 1 FROM of_all) OR count(e.over) > 0;
$$;

DROP POLICY alert_recipient_sender_insert ON "AlertRecipient";
CREATE POLICY alert_recipient_sender_insert ON "AlertRecipient" FOR INSERT TO familia_app
  WITH CHECK (
    EXISTS (SELECT 1 FROM "Alert" a WHERE a.id = "AlertRecipient"."alertId")
    AND "recipientUserId" IN (SELECT "userId" FROM app.connected_people())
  );

-- As before, without alerts from someone I had muted, and with the newest of each sender: so
-- many urgent ones and as many others. So nobody can push out what someone else sent, or their
-- own urgent alert with others. The old ones that do not name the sender count together, or
-- someone could tell who sent one by when it goes.
DROP FUNCTION app.received_alerts(integer);
CREATE FUNCTION app.received_alerts(max_of_each integer)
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
    CASE WHEN r."readUnseenAt" IS NULL THEN r.state ELSE 'acknowledged' END,
    coalesce(r."openedAt", r."readUnseenAt"), coalesce(r."acknowledgedAt", r."readUnseenAt")
  FROM (
    SELECT mine.*, row_number() OVER (
      PARTITION BY sent.type = 'emergency',
        CASE WHEN sent."disclosureMode" = 'identified' THEN sent."senderUserId" END
      ORDER BY sent."sentAt" DESC NULLS LAST, sent.id
    ) AS place
    FROM public."AlertRecipient" mine JOIN public."Alert" sent ON sent.id = mine."alertId"
    WHERE mine."recipientUserId" = app.current_user_id() AND NOT mine.muted
  ) r JOIN public."Alert" a ON a.id = r."alertId"
  WHERE r.place <= max_of_each
  ORDER BY a."sentAt" DESC NULLS LAST, a.id;
$$;

-- As before, without those who had muted the sender.
CREATE OR REPLACE FUNCTION app.ready_recipients(
  alert_id text, terms_versions text[], health_versions text[]
)
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r."recipientUserId"
  FROM public."Alert" a JOIN public."AlertRecipient" r ON r."alertId" = a.id
  WHERE a.id = alert_id AND a."senderUserId" = app.current_user_id() AND NOT r.muted
    AND app.account_state(a."senderUserId", terms_versions, health_versions) = 'ready'
    AND app.account_state(r."recipientUserId", terms_versions, health_versions) = 'ready';
$$;

REVOKE EXECUTE ON FUNCTION
  app.answer_about(text, text),
  app.save_answer(text, text, boolean, boolean),
  app.lock_connection(text),
  app.answers_with(text),
  app.set_relationship(text, text, boolean, boolean),
  app.set_muted(text, boolean),
  app.my_relationships(),
  app.alert_recipients(),
  app.lock_my_alerts(),
  app.alert_limit(boolean, text[]),
  app.received_alerts(integer)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.answers_with(text),
  app.set_relationship(text, text, boolean, boolean),
  app.set_muted(text, boolean),
  app.my_relationships(),
  app.alert_recipients(),
  app.lock_my_alerts(),
  app.alert_limit(boolean, text[]),
  app.received_alerts(integer)
TO familia_app;
