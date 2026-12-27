-- Families are now the only way to be connected. Two people whom an invite connected get a
-- proposed family of two, which opens once both agree to show their name and age. The
-- invites end, and so does everything that made or answered them.
--
-- Two people were connected if each has a row about the other in "FamilyRelationship". Those
-- rows now only say what people said about each other. A row that nobody answered with one of
-- their own is a private note.
--
-- It runs as one transaction, so a failure leaves everything as it was, and it can run again.

-- Rather fail, and be tried again, than wait while everyone else waits behind this.
SET LOCAL lock_timeout = '5s';

-- People can still read, but nobody can connect or part until this is done.
LOCK TABLE "FamilyInvite", "FamilyRelationship" IN SHARE ROW EXCLUSIVE MODE;

-- ─── Invites ──────────────────────────────────────────────────────────
-- The table stays until a later release drops it. The app has no more business there.

UPDATE "FamilyInvite" SET state = 'expired'
WHERE state IN ('created', 'pending', 'consumed_pending_acceptance');

-- ─── Connections ──────────────────────────────────────────────────────

-- Not for two people who are in one family already, or have a proposal; nor if one blocked
-- the other, or can never use their account again. Then what they said stays as private notes.
CREATE TEMPORARY TABLE proposal ON COMMIT DROP AS
SELECT gen_random_uuid()::text AS id, pair.one, pair.other,
  coalesce(
    -- Whoever sent the invite that connected them,
    (
      SELECT i."senderUserId" FROM "FamilyInvite" i
      WHERE i.state = 'accepted' AND (i."senderUserId", i."recipientUserId")
        IN ((pair.one, pair.other), (pair.other, pair.one))
      ORDER BY i."acceptedAt" DESC NULLS LAST, i.id LIMIT 1
    ),
    -- or else the person of the older row.
    (
      SELECT r."userId" FROM "FamilyRelationship" r
      WHERE (r."userId", r."relatedUserId") IN ((pair.one, pair.other), (pair.other, pair.one))
      ORDER BY r."createdAt", r.id LIMIT 1
    )
  ) AS creator
FROM (
  SELECT DISTINCT mine."userId" AS one, mine."relatedUserId" AS other
  FROM "FamilyRelationship" mine
  JOIN "FamilyRelationship" theirs
    ON theirs."userId" = mine."relatedUserId" AND theirs."relatedUserId" = mine."userId"
  WHERE mine."userId" < mine."relatedUserId"
) pair
WHERE NOT app.has_block_between(pair.one, pair.other)
  AND NOT EXISTS (
    SELECT 1 FROM "User" u
    WHERE u.id IN (pair.one, pair.other) AND u."restrictedReason" IS NOT NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM "Family" f
    JOIN "FamilyMember" a ON a."familyId" = f.id AND a."userId" = pair.one
    JOIN "FamilyMember" b ON b."familyId" = f.id AND b."userId" = pair.other
    WHERE f.state <> 'closed' AND a.state <> 'ended' AND b.state <> 'ended'
  );

INSERT INTO "Family" (id, name, "creatorUserId", state, "createdAt")
SELECT id, 'Family', creator, 'proposed', timezone('UTC', now()) FROM proposal;
INSERT INTO "FamilyMember" (id, "familyId", "userId", state)
SELECT gen_random_uuid()::text, proposal.id, person, 'proposed'
FROM proposal CROSS JOIN LATERAL unnest(ARRAY[proposal.one, proposal.other]) person;

-- One answer for each person, by the rules of app.answer_about(): the newest type, and a "no"
-- about blood. Whoever turned off alerts in one row keeps them off.
CREATE TEMPORARY TABLE answer ON COMMIT DROP AS
SELECT (array_agg(r.id ORDER BY r.type IS NULL, r."updatedAt" DESC, r.id))[1] AS kept,
  array_agg(r.id) AS ids,
  bool_and(r."biologicalLink") AS blood,
  bool_or(r."doNotAlert") AS muted,
  string_agg(r.notes, E'\n' ORDER BY r."createdAt", r.id) AS notes,
  min(r."createdAt") AS since
FROM "FamilyRelationship" r
JOIN proposal p
  ON (r."userId", r."relatedUserId") IN ((p.one, p.other), (p.other, p.one))
GROUP BY r."userId", r."relatedUserId"
HAVING count(*) > 1;

DELETE FROM "FamilyRelationship" r USING answer
WHERE r.id = ANY (answer.ids) AND r.id <> answer.kept;
UPDATE "FamilyRelationship" r
SET "biologicalLink" = answer.blood, "biologicalConfidence" = coalesce(answer.blood::int, 0),
  "doNotAlert" = answer.muted, notes = answer.notes, "createdAt" = answer.since
FROM answer WHERE r.id = answer.kept;

-- ─── Proposed families ────────────────────────────────────────────────
-- A member of a proposed family is 'proposed' until they agree and 'member' from then on, but
-- "joinedAt" stays NULL until the family opens. Every function that counts, lists or connects
-- members looks at open families only, so nothing comes of having agreed alone.

-- Both people of a proposed family have a place in it, unless it is over.
CREATE OR REPLACE FUNCTION app.has_proposal(one text, other text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."Family" f
    JOIN public."FamilyMember" a ON a."familyId" = f.id AND a."userId" = one
    JOIN public."FamilyMember" b ON b."familyId" = f.id AND b."userId" = other
    WHERE f.state = 'proposed' AND a.state <> 'ended' AND b.state <> 'ended'
  );
$$;

-- The other person in a proposed family of mine, or NULL if it is not mine or no longer
-- proposed.
CREATE OR REPLACE FUNCTION app.proposed_with(family_id text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT theirs."userId"
  FROM public."Family" f
  JOIN public."FamilyMember" mine ON mine."familyId" = f.id
    AND mine."userId" = app.current_user_id() AND mine.state <> 'ended'
  JOIN public."FamilyMember" theirs ON theirs."familyId" = f.id
    AND theirs."userId" <> mine."userId" AND theirs.state <> 'ended'
  WHERE f.id = family_id AND f.state = 'proposed';
$$;

-- The families that I can agree to, with the other person's name, as we saw each other's
-- before. No age, and not whether they agreed: that shows when the family opens.
CREATE OR REPLACE FUNCTION app.my_proposed_families()
RETURNS TABLE (
  id text, name text, "userId" text, "firstName" text, "lastName" text, "iAgreed" boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT f.id, f.name, u.id, u."firstName", u."lastName", mine.state = 'member'
  FROM public."FamilyMember" mine
  JOIN public."Family" f ON f.id = mine."familyId"
  JOIN public."User" u ON u.id = app.proposed_with(f.id)
  WHERE mine."userId" = app.current_user_id() AND mine.state <> 'ended' AND f.state = 'proposed'
  ORDER BY u."firstName", u."lastName", f.id;
$$;

-- Agrees to a proposed family. The caller has checked that my account is ready, and saves my
-- agreement to show my name and age in the same transaction. Returns what became of it:
--   'open'     Both agreed, and we are connected.
--   'waiting'  The other person has yet to agree. Also if they did, but cannot join now: they
--              are in 10 families, or something about their account is missing. Then they are
--              asked again, and I am not told why.
--   'full'     I am in 10 families. Nothing is saved.
-- NULL if it is not mine or no longer proposed.
--
-- The versions are those of app.account_state(), and those of the text about name and age.
-- Someone who withdraws at this moment does not stay: see app.decide_join_request().
CREATE OR REPLACE FUNCTION app.agree_to_family(
  family_id text, terms_versions text[], health_versions text[], name_age_versions text[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  other text := app.proposed_with(family_id);
  utc_now timestamp;
BEGIN
  IF other IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM app.lock_person(least(me, other));
  PERFORM app.lock_person(greatest(me, other));
  PERFORM app.lock_families(ARRAY[family_id]);
  IF app.proposed_with(family_id) IS NULL THEN
    RETURN NULL;
  END IF;
  IF app.count_families(me) >= 10 THEN
    RETURN 'full';
  END IF;
  UPDATE public."FamilyMember" SET state = 'member'
  WHERE "familyId" = family_id AND "userId" = me;

  PERFORM 1 FROM public."FamilyMember" m
  WHERE m."familyId" = family_id AND m."userId" = other AND m.state = 'member';
  IF NOT FOUND THEN
    RETURN 'waiting';
  END IF;
  IF app.count_families(other) >= 10
    OR app.account_state(other, terms_versions, health_versions) IS DISTINCT FROM 'ready'
    OR NOT EXISTS (
      SELECT 1 FROM public."ConsentRecord" c
      WHERE c."userId" = other AND c.kind = 'family_name_age' AND c."withdrawnAt" IS NULL
        AND c.version = ANY (name_age_versions)
    ) THEN
    UPDATE public."FamilyMember" SET state = 'proposed'
    WHERE "familyId" = family_id AND "userId" = other;
    RETURN 'waiting';
  END IF;

  utc_now := timezone('UTC', clock_timestamp());
  UPDATE public."FamilyMember" SET "joinedAt" = utc_now WHERE "familyId" = family_id;
  UPDATE public."Family" SET state = 'open' WHERE id = family_id;
  RETURN 'open';
END;
$$;

-- Ends a proposed family, also if I had agreed. The other person is not told: it is gone. So
-- is what we said about each other, unless we share another family. Returns the grants that
-- this revoked, or NULL if it is not mine or no longer proposed.
CREATE OR REPLACE FUNCTION app.decline_proposed_family(family_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  other text;
BEGIN
  IF app.proposed_with(family_id) IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM app.lock_families(ARRAY[family_id]);
  other := app.proposed_with(family_id);
  IF other IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM app.end_family(family_id);
  RETURN app.end_connections(ARRAY[app.current_user_id()], ARRAY[other]);
END;
$$;

-- Whether two people are in one open family, also with a block between them.
CREATE OR REPLACE FUNCTION app.share_family(one text, other text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."FamilyMember" m
    WHERE m."userId" = one AND m.state = 'member'
      AND app.is_family_member(m."familyId", one)
      AND app.is_family_member(m."familyId", other)
  );
$$;

-- As before, but nothing ends either while the two have a proposed family.
CREATE OR REPLACE FUNCTION app.end_connections(people text[], others text[]) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  pair record;
  revoked jsonb := '[]';
  ended jsonb;
BEGIN
  FOR pair IN
    SELECT DISTINCT least(p, o) AS one, greatest(p, o) AS other
    FROM unnest(people) p CROSS JOIN unnest(others) o
    WHERE p <> o
    ORDER BY one, other
  LOOP
    PERFORM app.lock_two_people(pair.one, pair.other);
    CONTINUE WHEN app.share_family(pair.one, pair.other)
      OR app.has_proposal(pair.one, pair.other);

    DELETE FROM public."FamilyRelationship"
    WHERE ("userId", "relatedUserId") IN ((pair.one, pair.other), (pair.other, pair.one));

    WITH between_them AS (
      SELECT id, state FROM public."ConsentGrant"
      WHERE state NOT IN ('expired', 'revoked', 'superseded', 'declined')
        AND ("grantorUserId", "recipientUserId")
          IN ((pair.one, pair.other), (pair.other, pair.one))
      ORDER BY id FOR UPDATE
    ), now_revoked AS (
      UPDATE public."ConsentGrant" g
      SET state = 'revoked', "updatedAt" = timezone('UTC', now())
      FROM between_them
      WHERE g.id = between_them.id
      RETURNING g.id, between_them.state
    ), written AS (
      INSERT INTO public."AuditEntry" (
        "eventId", "eventType", "subjectId", "targetUserId", "fromState", "toState", metadata,
        "policyVersion", "requestSource", "createdAt"
      )
      SELECT gen_random_uuid()::text, 'consent.revoked', id, person, state, 'revoked',
        '{"reason": "no_shared_family"}', app.policy_version(), 'api', timezone('UTC', now())
      FROM now_revoked CROSS JOIN unnest(ARRAY[pair.one, pair.other]) person
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'state', state)), '[]') INTO ended
    FROM now_revoked;
    IF me IN (pair.one, pair.other) THEN
      revoked := revoked || ended;
    END IF;
  END LOOP;
  RETURN revoked;
END;
$$;

-- As before, but the end of a proposed family is also the end of what its two people said
-- about each other.
CREATE OR REPLACE FUNCTION app.leave_all_families() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  family_ids text[];
  others text[] := '{}';
  family public."Family";
  heir text;
BEGIN
  -- While I hold this, I cannot get into another family.
  PERFORM app.lock_person(me);
  family_ids := ARRAY(
    SELECT m."familyId" FROM public."FamilyMember" m
    WHERE m."userId" = me AND m.state <> 'ended'
    UNION
    SELECT r."familyId" FROM public."FamilyJoinRequest" r
    WHERE r."userId" = me AND r.state = 'waiting'
  );
  PERFORM app.lock_families(family_ids);

  UPDATE public."FamilyJoinRequest" SET state = 'ended', "decidedAt" = timezone('UTC', now())
  WHERE "userId" = me AND state = 'waiting';
  FOR family IN
    SELECT f.* FROM public."Family" f JOIN public."FamilyMember" m ON m."familyId" = f.id
    WHERE f.id = ANY (family_ids) AND m."userId" = me AND m.state <> 'ended'
  LOOP
    IF family.state = 'open' AND app.is_family_member(family.id, me) THEN
      others := others || app.other_members(family.id, me);
    ELSIF family.state = 'proposed' THEN
      others := others || app.proposed_with(family.id);
    END IF;
    PERFORM app.end_membership(family.id, me);
    CONTINUE WHEN family.state = 'open' AND family."creatorUserId" <> me;

    SELECT m."userId" INTO heir FROM public."FamilyMember" m
    WHERE m."familyId" = family.id AND m.state = 'member'
    ORDER BY m."joinedAt", m.id LIMIT 1;
    IF heir IS NULL OR family.state <> 'open' THEN
      PERFORM app.end_family(family.id);
    ELSE
      UPDATE public."Family" SET "creatorUserId" = heir WHERE id = family.id;
      UPDATE public."FamilyHandover" SET state = 'ended'
      WHERE "familyId" = family.id AND state = 'offered';
      PERFORM app.add_notice(heir, 'now_creator', family.id);
      PERFORM app.warn_blockers(heir, 'blocked_person_creator', family.id, NULL);
    END IF;
  END LOOP;
  RETURN app.end_connections(ARRAY[me], others);
END;
$$;

-- As before, and also for someone whom an old invite had connected me with: the two of us have
-- a proposed family, or had one that never opened. Only those have members without "joinedAt".
-- The block ends the proposed family, and keeps the name that I see there.
CREATE OR REPLACE FUNCTION app.block_person(user_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  proposed text[];
BEGIN
  -- Both were in it at one time, which the rows keep after they left.
  PERFORM 1
  FROM public."FamilyMember" mine
  JOIN public."FamilyMember" theirs ON theirs."familyId" = mine."familyId"
  WHERE mine."userId" = me AND theirs."userId" = user_id AND user_id <> me
    AND (
      app.member_periods(mine) && app.member_periods(theirs)
      OR (mine."joinedAt" IS NULL AND theirs."joinedAt" IS NULL)
    );
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  proposed := ARRAY(
    SELECT p.id FROM app.my_proposed_families() p WHERE p."userId" = block_person.user_id
  );
  PERFORM app.lock_families(proposed);
  -- An alert between us that is being saved at this moment comes first.
  PERFORM app.lock_two_people(me, user_id);
  INSERT INTO public."PersonBlock" (
    "blockerId", "blockedId", "firstName", "lastName", "createdAt"
  )
  SELECT me, user_id, seen."firstName", seen."lastName", timezone('UTC', now())
  FROM (SELECT) always LEFT JOIN (
    SELECT p."firstName", p."lastName"
    FROM public."FamilyMember" mine CROSS JOIN LATERAL app.family_people(mine."familyId") p
    WHERE mine."userId" = me AND mine.state = 'member' AND p."userId" = block_person.user_id
    UNION ALL
    SELECT p."firstName", p."lastName" FROM app.my_proposed_families() p
    WHERE p."userId" = block_person.user_id
    LIMIT 1
  ) seen ON true
  ON CONFLICT DO NOTHING;

  -- Again, as one may have opened or ended while this waited.
  proposed := ARRAY(
    SELECT p.id FROM app.my_proposed_families() p WHERE p."userId" = block_person.user_id
  );
  IF proposed <> '{}' THEN
    PERFORM app.end_family(id) FROM unnest(proposed) id;
    PERFORM app.end_connections(ARRAY[me], ARRAY[user_id]);
  END IF;
  RETURN true;
END;
$$;

-- ─── Private notes ────────────────────────────────────────────────────

-- What I once said about someone I am not connected with. It has no name: none was kept at the
-- time, and today's would let me follow someone who has gone.
CREATE OR REPLACE FUNCTION app.my_notes()
RETURNS TABLE (id text, type text, "biologicalLink" boolean, "createdAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.id, r.type, r."biologicalLink", r."createdAt"
  FROM public."FamilyRelationship" r
  WHERE r."userId" = app.current_user_id() AND r.type IS NOT NULL
    -- With a block between us too: a note that appears would tell of it.
    AND NOT app.share_family(r."userId", r."relatedUserId")
    AND NOT app.has_proposal(r."userId", r."relatedUserId")
  ORDER BY r."createdAt" DESC, r.id;
$$;

-- True if it was a note of mine. It says and changes nothing about the other person.
CREATE OR REPLACE FUNCTION app.delete_note(note_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  DELETE FROM public."FamilyRelationship" r
  WHERE r.id = note_id AND r.id IN (SELECT n.id FROM app.my_notes() n);
  RETURN FOUND;
END;
$$;

-- ─── What goes ────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS app.find_family_invite(text);
DROP FUNCTION IF EXISTS app.accept_family_invite(text, text, text, boolean);
DROP FUNCTION IF EXISTS app.decline_family_invite(text);
DROP FUNCTION IF EXISTS app.close_family_invite(text, text);
-- People say how they are related with app.set_relationship(), and part by leaving a family.
DROP FUNCTION IF EXISTS app.remove_family_relationship(text, text);
DROP FUNCTION IF EXISTS app.relatives();

DROP POLICY IF EXISTS family_invite_sender ON "FamilyInvite";
REVOKE ALL ON "FamilyInvite" FROM familia_app;

REVOKE EXECUTE ON FUNCTION
  app.has_proposal(text, text),
  app.proposed_with(text),
  app.share_family(text, text),
  app.my_proposed_families(),
  app.agree_to_family(text, text[], text[], text[]),
  app.decline_proposed_family(text),
  app.my_notes(),
  app.delete_note(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.my_proposed_families(),
  app.agree_to_family(text, text[], text[], text[]),
  app.decline_proposed_family(text),
  app.my_notes(),
  app.delete_note(text)
TO familia_app;
