-- Families that people create and join with a link, blocks between two people, and
-- notices in the app. Members see each other's name and age in years, and nothing else.
--
-- The app has no rights on these tables, except to read its own blocks and notices.
-- Everything else goes through the functions below, and what one person may learn about
-- another is decided there. The limits and states are also in
-- packages/domain/src/family-group.ts, which the tests compare them with.

CREATE TABLE "Family" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "creatorUserId" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),

  CONSTRAINT "Family_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FamilyMember" (
  "id" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "joinedAt" TIMESTAMP(3),
  "firstJoinedAt" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3),

  CONSTRAINT "FamilyMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FamilyLink" (
  "id" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "tokenEncrypted" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "endedAt" TIMESTAMP(3),

  CONSTRAINT "FamilyLink_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FamilyJoinRequest" (
  "id" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "linkId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "decidedAt" TIMESTAMP(3),

  CONSTRAINT "FamilyJoinRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FamilyHandover" (
  "id" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "toUserId" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "FamilyHandover_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PersonBlock" (
  "blockerId" TEXT NOT NULL,
  "blockedId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PersonBlock_pkey" PRIMARY KEY ("blockerId","blockedId")
);

CREATE TABLE "Notice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "familyId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "seenAt" TIMESTAMP(3),

  CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Family_creatorUserId_idx" ON "Family"("creatorUserId");
CREATE INDEX "FamilyMember_userId_state_idx" ON "FamilyMember"("userId", "state");
CREATE UNIQUE INDEX "FamilyMember_familyId_userId_key" ON "FamilyMember"("familyId", "userId");
CREATE UNIQUE INDEX "FamilyLink_tokenHash_key" ON "FamilyLink"("tokenHash");
CREATE INDEX "FamilyLink_familyId_idx" ON "FamilyLink"("familyId");
CREATE INDEX "FamilyJoinRequest_familyId_state_idx" ON "FamilyJoinRequest"("familyId", "state");
CREATE INDEX "FamilyJoinRequest_userId_state_idx" ON "FamilyJoinRequest"("userId", "state");
CREATE INDEX "FamilyHandover_familyId_state_idx" ON "FamilyHandover"("familyId", "state");
CREATE INDEX "FamilyHandover_toUserId_state_idx" ON "FamilyHandover"("toUserId", "state");
CREATE INDEX "PersonBlock_blockedId_idx" ON "PersonBlock"("blockedId");
CREATE INDEX "Notice_userId_seenAt_idx" ON "Notice"("userId", "seenAt");
ALTER TABLE "Family" ADD CONSTRAINT "Family_creatorUserId_fkey"
  FOREIGN KEY ("creatorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FamilyMember" ADD CONSTRAINT "FamilyMember_familyId_fkey"
  FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyMember" ADD CONSTRAINT "FamilyMember_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyLink" ADD CONSTRAINT "FamilyLink_familyId_fkey"
  FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyJoinRequest" ADD CONSTRAINT "FamilyJoinRequest_familyId_fkey"
  FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyJoinRequest" ADD CONSTRAINT "FamilyJoinRequest_linkId_fkey"
  FOREIGN KEY ("linkId") REFERENCES "FamilyLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyJoinRequest" ADD CONSTRAINT "FamilyJoinRequest_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyHandover" ADD CONSTRAINT "FamilyHandover_familyId_fkey"
  FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FamilyHandover" ADD CONSTRAINT "FamilyHandover_toUserId_fkey"
  FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PersonBlock" ADD CONSTRAINT "PersonBlock_blockerId_fkey"
  FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PersonBlock" ADD CONSTRAINT "PersonBlock_blockedId_fkey"
  FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_familyId_fkey"
  FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Family"
  ADD CONSTRAINT "Family_name_check" CHECK (char_length("name") BETWEEN 1 AND 40),
  ADD CONSTRAINT "Family_state_check" CHECK ("state" IN ('proposed', 'open', 'closed'));
ALTER TABLE "FamilyMember" ADD CONSTRAINT "FamilyMember_state_check"
  CHECK ("state" IN ('proposed', 'member', 'ended'));
ALTER TABLE "FamilyJoinRequest" ADD CONSTRAINT "FamilyJoinRequest_state_check"
  CHECK ("state" IN ('waiting', 'approved', 'declined', 'cancelled', 'ended'));
ALTER TABLE "FamilyHandover" ADD CONSTRAINT "FamilyHandover_state_check"
  CHECK ("state" IN ('offered', 'accepted', 'declined', 'ended'));
ALTER TABLE "PersonBlock" ADD CONSTRAINT "PersonBlock_two_people_check"
  CHECK ("blockerId" <> "blockedId");
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_kind_check" CHECK ("kind" IN (
  'request_waiting', 'joined', 'not_accepted', 'now_creator', 'handover_offered',
  'blocked_person_joined', 'family_closed'
));

-- ─── Direct access ────────────────────────────────────────────────────
-- None to these five: no grant, and no policy.
ALTER TABLE "Family" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FamilyMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FamilyLink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FamilyJoinRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FamilyHandover" ENABLE ROW LEVEL SECURITY;

-- Only the person who blocked someone sees it.
ALTER TABLE "PersonBlock" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON "PersonBlock" TO familia_app;
CREATE POLICY person_block_blocker_select ON "PersonBlock" FOR SELECT TO familia_app
  USING ("blockerId" = app.current_user_id());

ALTER TABLE "Notice" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ("seenAt") ON "Notice" TO familia_app;
CREATE POLICY notice_self_select ON "Notice" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id());
CREATE POLICY notice_self_update ON "Notice" FOR UPDATE TO familia_app
  USING ("userId" = app.current_user_id());

-- ─── Locks ────────────────────────────────────────────────────────────
-- Everyone takes them in this order, so that nobody waits in a circle:
--   1. one person, if the number of families they are in can grow;
--   2. "Family" rows, in the order of their IDs;
--   3. pairs of people, in the order of their IDs.
-- They last until the end of the transaction, so a transaction calls at most one of the
-- functions that change something, or several for one family. Whatever a decision depends
-- on is read again after the lock: a statement sees only what was saved before it started.
--
-- A function first checks without a lock whether the caller may do this at all. So nobody
-- can hold up a family that is not theirs, or learn from a wait that something happens there.

CREATE FUNCTION app.lock_person(person text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$ SELECT pg_advisory_xact_lock(hashtextextended('person ' || person, 0)) $$;

CREATE FUNCTION app.lock_families(family_ids text[]) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM public."Family" WHERE id = ANY (family_ids) ORDER BY id FOR UPDATE;
END;
$$;

-- ─── Parts of the functions below ─────────────────────────────────────
-- For those functions only; no role may run these itself.

CREATE FUNCTION app.is_family_member(family_id text, person text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."Family" f JOIN public."FamilyMember" m ON m."familyId" = f.id
    WHERE f.id = family_id AND f.state = 'open' AND m."userId" = person AND m.state = 'member'
  );
$$;

CREATE FUNCTION app.is_family_creator(family_id text, person text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.is_family_member(family_id, person) AND EXISTS (
    SELECT 1 FROM public."Family" f WHERE f.id = family_id AND f."creatorUserId" = person
  );
$$;

-- Locks an open family of mine. False if I am not in it, or, with "as_creator", if it is
-- not mine to manage.
CREATE FUNCTION app.lock_my_family(family_id text, as_creator boolean) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  IF NOT app.is_family_member(family_id, me)
    OR (as_creator AND NOT app.is_family_creator(family_id, me)) THEN
    RETURN false;
  END IF;
  PERFORM app.lock_families(ARRAY[family_id]);
  RETURN app.is_family_member(family_id, me)
    AND (NOT as_creator OR app.is_family_creator(family_id, me));
END;
$$;

-- The members of an open family, except one.
CREATE FUNCTION app.other_members(family_id text, person text) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT ARRAY(
    SELECT m."userId" FROM public."FamilyMember" m
    WHERE m."familyId" = family_id AND m.state = 'member' AND m."userId" <> person
  );
$$;

-- For the limits.
CREATE FUNCTION app.count_members(family_id text) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT count(*)::int FROM public."FamilyMember" m
  WHERE m."familyId" = family_id AND m.state = 'member';
$$;

CREATE FUNCTION app.count_families(person text) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT count(*)::int
  FROM public."FamilyMember" m JOIN public."Family" f ON f.id = m."familyId"
  WHERE m."userId" = person AND m.state = 'member' AND f.state = 'open';
$$;

CREATE FUNCTION app.count_open_requests(family_id text) RETURNS integer
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT count(*)::int FROM public."FamilyJoinRequest" r
  WHERE r."familyId" = family_id AND r.state = 'waiting'
    AND r."expiresAt" > timezone('UTC', now());
$$;

-- In either direction.
CREATE FUNCTION app.has_block_between(one text, other text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."PersonBlock" b
    WHERE (b."blockerId", b."blockedId") IN ((one, other), (other, one))
  );
$$;

-- How old someone is, by the calendar where they live. Someone born on 29 February is a
-- year older on 1 March in the years without that day, as in ageOn() of @familia/domain.
-- Apps send the time zone unchecked, so one that Postgres does not know counts as UTC.
CREATE FUNCTION app.age_in_years(
  date_of_birth date,
  time_zone text,
  at_time timestamptz DEFAULT now()
) RETURNS integer
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  today date;
BEGIN
  BEGIN
    today := timezone(coalesce(time_zone, 'UTC'), at_time)::date;
  EXCEPTION WHEN invalid_parameter_value THEN
    today := timezone('UTC', at_time)::date;
  END;
  RETURN extract(year FROM age(today::timestamp, date_of_birth::timestamp));
END;
$$;

-- The link with this hash and its family, if it works now.
CREATE FUNCTION app.working_link(token_hash text)
RETURNS TABLE (link_id text, family_id text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT l.id, l."familyId"
  FROM public."FamilyLink" l JOIN public."Family" f ON f.id = l."familyId"
  WHERE l."tokenHash" = token_hash AND l."endedAt" IS NULL
    AND l."expiresAt" > timezone('UTC', now()) AND f.state = 'open';
$$;

-- Not a second time while the person has not seen the first.
CREATE FUNCTION app.add_notice(person text, about text, family_id text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  INSERT INTO public."Notice" (id, "userId", kind, "familyId", "createdAt")
  SELECT gen_random_uuid()::text, person, about, family_id, timezone('UTC', now())
  WHERE NOT EXISTS (
    SELECT 1 FROM public."Notice" n
    WHERE n."userId" = person AND n.kind = about AND n."familyId" = family_id
      AND n."seenAt" IS NULL
  );
$$;

-- Ends a person's place in a family that is locked, and what they still had open there.
-- clock_timestamp(), here and on joining, is the time now, not when the transaction
-- started. So of two people who took turns, one never seems to have met the other.
CREATE FUNCTION app.end_membership(family_id text, person text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE public."FamilyMember"
  SET state = 'ended', "endedAt" = timezone('UTC', clock_timestamp())
  WHERE "familyId" = family_id AND "userId" = person AND state <> 'ended';
  UPDATE public."FamilyHandover" SET state = 'ended'
  WHERE "familyId" = family_id AND "toUserId" = person AND state = 'offered';
$$;

-- Closes a family that is locked, for everyone who is still in it.
CREATE FUNCTION app.end_family(family_id text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.end_membership(family_id, m."userId") FROM public."FamilyMember" m
  WHERE m."familyId" = family_id AND m.state <> 'ended';
  UPDATE public."FamilyLink" SET "endedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND "endedAt" IS NULL;
  UPDATE public."FamilyJoinRequest" SET state = 'ended', "decidedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND state = 'waiting';
  UPDATE public."Family" SET state = 'closed', "closedAt" = timezone('UTC', now())
  WHERE id = family_id;
$$;

-- After people have left: for each of them and each of the others who now share no family,
-- deletes what the two said about each other, and revokes every grant between them that is
-- not already over.
--
-- Two people can end their last two families at the same moment. Neither sees yet what the
-- other did, but the one who gets the lock on the pair last does, and cleans up.
--
-- Returns the revoked grants that I gave or received, with the state each had. Grants
-- between two others are revoked too, but are not mine to know about.
CREATE FUNCTION app.end_connections(people text[], others text[]) RETURNS jsonb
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
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public."FamilyMember" m
      WHERE m."userId" = pair.one AND m.state = 'member'
        AND app.is_family_member(m."familyId", pair.one)
        AND app.is_family_member(m."familyId", pair.other)
    );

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

-- ─── What the app calls ───────────────────────────────────────────────
-- These run as the owner of the tables, so each one checks app.current_user_id() itself.
--
-- A refusal is the same whatever the reason: NULL, false or no rows for a family, a request
-- or a person that does not exist, that is not mine, or that a block keeps from me. None of
-- them can fail on a value from the caller, as an error would say more.
--
-- A family counts only while it is open, and a person in it only while they are a member. So
-- a proposed family, or a proposed member, shows nothing and connects nobody.

-- Returns the new family's ID, or NULL if the name does not fit or I am in 10 already.
CREATE FUNCTION app.create_family(name text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp;
  family_id text := gen_random_uuid()::text;
BEGIN
  -- Checked here too, as the error of the table's own check would quote the name.
  IF me IS NULL OR coalesce(char_length(name) NOT BETWEEN 1 AND 40, true) THEN
    RETURN NULL;
  END IF;
  PERFORM app.lock_person(me);
  IF app.count_families(me) >= 10 THEN
    RETURN NULL;
  END IF;

  utc_now := timezone('UTC', clock_timestamp());
  INSERT INTO public."Family" (id, name, "creatorUserId", state, "createdAt")
  VALUES (family_id, create_family.name, me, 'open', utc_now);
  INSERT INTO public."FamilyMember" (id, "familyId", "userId", state, "joinedAt")
  VALUES (gen_random_uuid()::text, family_id, me, 'member', utc_now);
  RETURN family_id;
END;
$$;

-- "openRequests" is NULL if I am not the creator.
CREATE FUNCTION app.my_families()
RETURNS TABLE (
  id text,
  name text,
  "isCreator" boolean,
  "creatorFirstName" text,
  "openRequests" integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT f.id, f.name, f."creatorUserId" = m."userId", creator."firstName",
    CASE WHEN f."creatorUserId" = m."userId" THEN app.count_open_requests(f.id) END
  FROM public."FamilyMember" m
  JOIN public."Family" f ON f.id = m."familyId"
  JOIN public."User" creator ON creator.id = f."creatorUserId"
  WHERE m."userId" = app.current_user_id() AND m.state = 'member' AND f.state = 'open'
  ORDER BY m."joinedAt", f.id;
$$;

-- The other people in a family of mine, without those that a block hides. Those who are no
-- longer in it stay for 30 days, without an age, for whoever was in it with them.
--
-- The creator decides who is in the family, so a block does not hide the creator and a
-- member from each other, only their ages.
CREATE FUNCTION app.family_people(family_id text)
RETURNS TABLE (
  "userId" text,
  "firstName" text,
  "lastName" text,
  age integer,
  state text,
  "joinedAt" timestamp(3)
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.id, u."firstName", u."lastName",
    CASE WHEN them.state = 'member' AND NOT block.exists
      THEN app.age_in_years(u."dateOfBirth", u.timezone) END,
    them.state, them."joinedAt"
  FROM public."Family" f
  JOIN public."FamilyMember" mine ON mine."familyId" = f.id
    AND mine."userId" = app.current_user_id() AND mine.state = 'member'
  JOIN public."FamilyMember" them ON them."familyId" = f.id AND them."userId" <> mine."userId"
  JOIN public."User" u ON u.id = them."userId"
  CROSS JOIN LATERAL (
    SELECT app.has_block_between(mine."userId", them."userId") AS exists
  ) block
  WHERE f.id = family_id AND f.state = 'open'
    AND CASE them.state
      WHEN 'member' THEN
        NOT block.exists OR f."creatorUserId" IN (mine."userId", them."userId")
      WHEN 'ended' THEN
        NOT block.exists AND them."joinedAt" IS NOT NULL AND them."endedAt" > mine."joinedAt"
          AND them."endedAt" > timezone('UTC', now()) - interval '30 days'
      ELSE false
    END
  ORDER BY them."joinedAt", u.id;
$$;

-- Everyone I share a family with now. Nobody with a block between us, not even a creator
-- whose name I still see: alerts go to these people, and a block must stop them.
CREATE FUNCTION app.connected_people()
RETURNS TABLE ("userId" text, "firstName" text, "lastName" text, age integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT DISTINCT p."userId", p."firstName", p."lastName", p.age
  FROM public."FamilyMember" mine CROSS JOIN LATERAL app.family_people(mine."familyId") p
  WHERE mine."userId" = app.current_user_id() AND mine.state = 'member' AND p.state = 'member'
    AND NOT app.has_block_between(mine."userId", p."userId");
$$;

-- Makes a link that works for 7 days, and ends the one before. Returns when it stops
-- working, or NULL if this is not my family to manage.
CREATE FUNCTION app.set_family_link(family_id text, token_hash text, token_encrypted text)
RETURNS timestamp(3)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  expires_at timestamp(3) := timezone('UTC', now()) + interval '7 days';
  new_link_id text;
BEGIN
  IF token_hash IS NULL OR token_encrypted IS NULL
    OR NOT app.lock_my_family(family_id, true) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public."FamilyLink" (id, "familyId", "tokenHash", "tokenEncrypted", "expiresAt")
  VALUES (gen_random_uuid()::text, family_id, token_hash, token_encrypted, expires_at)
  -- An error would say that another family has this one.
  ON CONFLICT ("tokenHash") DO NOTHING
  RETURNING id INTO new_link_id;
  IF new_link_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public."FamilyLink" SET "endedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND "endedAt" IS NULL AND id <> new_link_id;
  RETURN expires_at;
END;
$$;

-- True if a link worked until now. Requests that were made with it stay open.
CREATE FUNCTION app.end_family_link(family_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN false;
  END IF;
  UPDATE public."FamilyLink" SET "endedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND "endedAt" IS NULL AND "expiresAt" > timezone('UTC', now());
  RETURN FOUND;
END;
$$;

-- What someone who holds the link sees, signed in or not. It is the same for everyone, so
-- the number of people includes those that a block would hide.
CREATE FUNCTION app.preview_family(token_hash text)
RETURNS TABLE (name text, "creatorFirstName" text, members integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT f.name, creator."firstName", app.count_members(f.id)
  FROM app.working_link(token_hash) link
  JOIN public."Family" f ON f.id = link.family_id
  JOIN public."User" creator ON creator.id = f."creatorUserId";
$$;

-- Asks to join the family that a link is for. Returns the ID of my request, the one I
-- already have if there is one, or a word:
--   'member'    I am in this family.
--   'declined'  The creator declined me with this link.
--   'full'      The family has 30 members or 20 open requests, or I am in 10 families.
-- NULL if the link does not work.
CREATE FUNCTION app.ask_to_join(token_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp := timezone('UTC', now());
  link record;
  request_id text;
BEGIN
  SELECT * INTO link FROM app.working_link(token_hash);
  IF me IS NULL OR NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM app.lock_person(me);
  PERFORM app.lock_families(ARRAY[link.family_id]);
  SELECT * INTO link FROM app.working_link(token_hash);
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF app.is_family_member(link.family_id, me) THEN
    RETURN 'member';
  END IF;
  SELECT r.id INTO request_id FROM public."FamilyJoinRequest" r
  WHERE r."familyId" = link.family_id AND r."userId" = me AND r.state = 'waiting'
    AND r."expiresAt" > utc_now;
  IF FOUND THEN
    RETURN request_id;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public."FamilyJoinRequest" r
    WHERE r."linkId" = link.link_id AND r."userId" = me AND r.state = 'declined'
  ) THEN
    RETURN 'declined';
  END IF;
  IF app.count_members(link.family_id) >= 30 OR app.count_open_requests(link.family_id) >= 20
    OR app.count_families(me) >= 10 THEN
    RETURN 'full';
  END IF;

  request_id := gen_random_uuid()::text;
  INSERT INTO public."FamilyJoinRequest" (
    id, "familyId", "linkId", "userId", state, "createdAt", "expiresAt"
  ) VALUES (
    request_id, link.family_id, link.link_id, me, 'waiting', utc_now,
    utc_now + interval '30 days'
  );
  PERFORM app.add_notice(f."creatorUserId", 'request_waiting', f.id)
  FROM public."Family" f WHERE f.id = link.family_id;
  RETURN request_id;
END;
$$;

-- Who asks to join a family that I manage. A block in either direction hides the age, as it
-- will once they are a member.
CREATE FUNCTION app.join_requests(family_id text)
RETURNS TABLE (
  id text,
  "firstName" text,
  "lastName" text,
  age integer,
  i_blocked_them boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.id, u."firstName", u."lastName",
    CASE WHEN NOT app.has_block_between(app.current_user_id(), u.id)
      THEN app.age_in_years(u."dateOfBirth", u.timezone) END,
    EXISTS (
      SELECT 1 FROM public."PersonBlock" b
      WHERE b."blockerId" = app.current_user_id() AND b."blockedId" = u.id
    )
  FROM public."FamilyJoinRequest" r JOIN public."User" u ON u.id = r."userId"
  WHERE r."familyId" = family_id AND r.state = 'waiting'
    AND r."expiresAt" > timezone('UTC', now())
    AND app.is_family_creator(family_id, app.current_user_id())
  ORDER BY r."createdAt", r.id;
$$;

-- Answers a request to join a family that I manage. True if it was waiting, and now has this
-- answer. Two cases of approving give false:
--   The family has 30 members. The request keeps waiting.
--   The person is in 10 families. The request ends, as if they had taken it back: how many
--   families someone is in is not for the creator to know.
CREATE FUNCTION app.decide_join_request(request_id text, approve boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  request record;
  person text;
  utc_now timestamp;
BEGIN
  SELECT r."familyId", r."userId" INTO request FROM public."FamilyJoinRequest" r
  WHERE r.id = request_id;
  IF NOT FOUND OR approve IS NULL OR NOT app.is_family_creator(request."familyId", me) THEN
    RETURN false;
  END IF;
  person := request."userId";
  PERFORM app.lock_person(person);
  IF NOT app.lock_my_family(request."familyId", true) THEN
    RETURN false;
  END IF;
  utc_now := timezone('UTC', clock_timestamp());
  PERFORM 1 FROM public."FamilyJoinRequest" r
  WHERE r.id = request_id AND r.state = 'waiting' AND r."expiresAt" > utc_now;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF NOT approve THEN
    UPDATE public."FamilyJoinRequest" SET state = 'declined', "decidedAt" = utc_now
    WHERE id = request_id;
    PERFORM app.add_notice(person, 'not_accepted', request."familyId");
    RETURN true;
  END IF;

  IF app.count_members(request."familyId") >= 30 THEN
    RETURN false;
  END IF;
  IF app.count_families(person) >= 10 THEN
    UPDATE public."FamilyJoinRequest" SET state = 'ended', "decidedAt" = utc_now
    WHERE id = request_id;
    RETURN false;
  END IF;

  INSERT INTO public."FamilyMember" AS m (id, "familyId", "userId", state, "joinedAt")
  VALUES (gen_random_uuid()::text, request."familyId", person, 'member', utc_now)
  ON CONFLICT ("familyId", "userId") DO UPDATE
  SET state = 'member', "joinedAt" = utc_now, "endedAt" = NULL,
    "firstJoinedAt" = coalesce(m."firstJoinedAt", m."joinedAt");
  UPDATE public."FamilyJoinRequest" SET state = 'approved', "decidedAt" = utc_now
  WHERE id = request_id;
  PERFORM app.add_notice(person, 'joined', request."familyId");
  -- Not to me: the request told me.
  PERFORM app.add_notice(b."blockerId", 'blocked_person_joined', request."familyId")
  FROM public."PersonBlock" b
  WHERE b."blockedId" = person AND b."blockerId" <> me
    AND app.is_family_member(request."familyId", b."blockerId");
  RETURN true;
END;
$$;

-- Takes back my own request. True if it was waiting.
CREATE FUNCTION app.cancel_join_request(request_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  my_request public."FamilyJoinRequest";
BEGIN
  SELECT * INTO my_request FROM public."FamilyJoinRequest"
  WHERE id = request_id AND "userId" = app.current_user_id();
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  PERFORM app.lock_families(ARRAY[my_request."familyId"]);
  UPDATE public."FamilyJoinRequest"
  SET state = 'cancelled', "decidedAt" = timezone('UTC', now())
  WHERE id = request_id AND state = 'waiting' AND "expiresAt" > timezone('UTC', now());
  RETURN FOUND;
END;
$$;

-- The next three end memberships. Each returns the grants that this revoked, see
-- app.end_connections(), or NULL, with nothing changed, if it is not for me to do.

-- Leaves a family. The last member who leaves closes it. A creator with other members
-- cannot leave: they hand the family over first, or close it.
CREATE FUNCTION app.leave_family(family_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  others text[];
BEGIN
  IF NOT app.lock_my_family(family_id, false) THEN
    RETURN NULL;
  END IF;
  others := app.other_members(family_id, me);
  IF others = '{}' THEN
    PERFORM app.end_family(family_id);
  ELSIF app.is_family_creator(family_id, me) THEN
    RETURN NULL;
  ELSE
    PERFORM app.end_membership(family_id, me);
  END IF;
  RETURN app.end_connections(ARRAY[me], others);
END;
$$;

-- Takes a member out of a family that I manage, and ends its link, so that they cannot
-- come back with it.
CREATE FUNCTION app.remove_member(family_id text, user_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) OR user_id = app.current_user_id()
    OR NOT app.is_family_member(family_id, user_id) THEN
    RETURN NULL;
  END IF;
  PERFORM app.end_membership(family_id, user_id);
  UPDATE public."FamilyLink" SET "endedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND "endedAt" IS NULL;
  RETURN app.end_connections(ARRAY[user_id], app.other_members(family_id, user_id));
END;
$$;

CREATE FUNCTION app.close_family(family_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  others text[];
BEGIN
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN NULL;
  END IF;
  others := app.other_members(family_id, me);
  PERFORM app.end_family(family_id);
  PERFORM app.add_notice(other, 'family_closed', family_id) FROM unnest(others) other;
  RETURN app.end_connections(others || me, others || me);
END;
$$;

-- Ends every membership and open request of mine, for when I withdraw my consent or my
-- account is restricted. Where I am the creator, whoever has been a member longest takes
-- over and is told. With nobody left the family closes, and so does one that was only
-- proposed: it cannot start without me. Returns the grants that this revoked.
CREATE FUNCTION app.leave_all_families() RETURNS jsonb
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
    END IF;
  END LOOP;
  RETURN app.end_connections(ARRAY[me], others);
END;
$$;

-- Offers a member to take over a family that I manage, in place of any earlier offer. True
-- if they now have it.
CREATE FUNCTION app.offer_family(family_id text, to_user_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) OR to_user_id = app.current_user_id()
    OR NOT app.is_family_member(family_id, to_user_id) THEN
    RETURN false;
  END IF;
  UPDATE public."FamilyHandover" SET state = 'ended'
  WHERE "familyId" = family_id AND state = 'offered';
  INSERT INTO public."FamilyHandover" (id, "familyId", "toUserId", state, "createdAt")
  VALUES (gen_random_uuid()::text, family_id, to_user_id, 'offered', timezone('UTC', now()));
  PERFORM app.add_notice(to_user_id, 'handover_offered', family_id);
  RETURN true;
END;
$$;

-- Answers an offer to me. True if it was still open. Accepting makes me the creator, and
-- the one before stays a member.
CREATE FUNCTION app.answer_offer(offer_id text, accept boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  offer public."FamilyHandover";
BEGIN
  SELECT * INTO offer FROM public."FamilyHandover" WHERE id = offer_id AND "toUserId" = me;
  IF NOT FOUND OR accept IS NULL OR NOT app.lock_my_family(offer."familyId", false) THEN
    RETURN false;
  END IF;
  UPDATE public."FamilyHandover" SET state = CASE WHEN accept THEN 'accepted' ELSE 'declined' END
  WHERE id = offer_id AND state = 'offered';
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF accept THEN
    UPDATE public."Family" SET "creatorUserId" = me WHERE id = offer."familyId";
  END IF;
  RETURN true;
END;
$$;

-- Blocks someone I am or was in a family with. True if they are blocked now, also if they
-- already were. It never says whether they blocked me.
CREATE FUNCTION app.block_person(user_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  -- Both were in it at one time, which the rows keep after they left.
  PERFORM 1
  FROM public."FamilyMember" mine
  JOIN public."FamilyMember" theirs ON theirs."familyId" = mine."familyId"
  JOIN public."Family" f ON f.id = mine."familyId"
  WHERE mine."userId" = me AND theirs."userId" = user_id AND user_id <> me
    AND f.state <> 'proposed' AND 'proposed' NOT IN (mine.state, theirs.state)
    AND coalesce(mine."firstJoinedAt", mine."joinedAt")
      < coalesce(theirs."endedAt", 'infinity')
    AND coalesce(theirs."firstJoinedAt", theirs."joinedAt")
      < coalesce(mine."endedAt", 'infinity');
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO public."PersonBlock" ("blockerId", "blockedId", "createdAt")
  VALUES (me, user_id, timezone('UTC', now()))
  ON CONFLICT DO NOTHING;
  RETURN true;
END;
$$;

-- True if I had blocked them.
CREATE FUNCTION app.unblock_person(user_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  DELETE FROM public."PersonBlock"
  WHERE "blockerId" = app.current_user_id() AND "blockedId" = user_id;
  RETURN FOUND;
END;
$$;

-- Whether someone I blocked is in the family that a link is for, to warn me before I ask to
-- join. It says nothing about people who blocked me. False if the link does not work.
CREATE FUNCTION app.blocked_in(token_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.working_link(token_hash) link
    JOIN public."PersonBlock" b ON b."blockerId" = app.current_user_id()
    WHERE app.is_family_member(link.family_id, b."blockedId")
  );
$$;

-- Postgres lets everyone run a new function, so take that away first.
REVOKE EXECUTE ON FUNCTION
  app.lock_person(text),
  app.lock_families(text[]),
  app.is_family_member(text, text),
  app.is_family_creator(text, text),
  app.lock_my_family(text, boolean),
  app.other_members(text, text),
  app.count_members(text),
  app.count_families(text),
  app.count_open_requests(text),
  app.has_block_between(text, text),
  app.age_in_years(date, text, timestamptz),
  app.working_link(text),
  app.add_notice(text, text, text),
  app.end_membership(text, text),
  app.end_family(text),
  app.end_connections(text[], text[]),
  app.create_family(text),
  app.my_families(),
  app.family_people(text),
  app.connected_people(),
  app.set_family_link(text, text, text),
  app.end_family_link(text),
  app.preview_family(text),
  app.ask_to_join(text),
  app.join_requests(text),
  app.decide_join_request(text, boolean),
  app.cancel_join_request(text),
  app.leave_family(text),
  app.remove_member(text, text),
  app.close_family(text),
  app.leave_all_families(),
  app.offer_family(text, text),
  app.answer_offer(text, boolean),
  app.block_person(text),
  app.unblock_person(text),
  app.blocked_in(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.create_family(text),
  app.my_families(),
  app.family_people(text),
  app.connected_people(),
  app.set_family_link(text, text, text),
  app.end_family_link(text),
  app.preview_family(text),
  app.ask_to_join(text),
  app.join_requests(text),
  app.decide_join_request(text, boolean),
  app.cancel_join_request(text),
  app.leave_family(text),
  app.remove_member(text, text),
  app.close_family(text),
  app.leave_all_families(),
  app.offer_family(text, text),
  app.answer_offer(text, boolean),
  app.block_person(text),
  app.unblock_person(text),
  app.blocked_in(text)
TO familia_app;
-- A link can be opened before signing in.
GRANT EXECUTE ON FUNCTION app.preview_family(text) TO familia_system;
