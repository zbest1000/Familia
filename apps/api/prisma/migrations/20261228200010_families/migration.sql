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
  "pastPeriods" tsmultirange NOT NULL DEFAULT '{}'::tsmultirange,
  "endedAt" TIMESTAMP(3),
  -- What they were called when they left. The others see this and never a later name, so that
  -- nobody can follow someone who has gone. See app.forget_names_of_former_members().
  "leftFirstName" TEXT,
  "leftLastName" TEXT,
  -- From the form that they made this family with, so that sending it again makes no other.
  -- Here and not in "Family", as it stays theirs when someone else takes over.
  "draftId" UUID,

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
  "firstName" TEXT,
  "lastName" TEXT,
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
CREATE UNIQUE INDEX "FamilyMember_userId_draftId_key" ON "FamilyMember"("userId", "draftId");
CREATE UNIQUE INDEX "FamilyLink_tokenHash_key" ON "FamilyLink"("tokenHash");
CREATE INDEX "FamilyLink_familyId_idx" ON "FamilyLink"("familyId");
CREATE UNIQUE INDEX "FamilyJoinRequest_familyId_userId_key" ON "FamilyJoinRequest"("familyId", "userId");
CREATE INDEX "FamilyJoinRequest_linkId_idx" ON "FamilyJoinRequest"("linkId");
CREATE INDEX "FamilyJoinRequest_userId_state_idx" ON "FamilyJoinRequest"("userId", "state");
CREATE UNIQUE INDEX "FamilyHandover_familyId_toUserId_key" ON "FamilyHandover"("familyId", "toUserId");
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
  'handover_declined', 'blocked_person_joined', 'blocked_person_creator', 'family_closed'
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
--   1. the caller's own row in "User", which UserDbService locks, never these functions;
--   2. one person, if the number of families they are in can grow;
--   3. "Family" rows, in the order of their IDs;
--   4. pairs of people, in the order of their IDs.
-- apps/api/README.md says the same for the rest of the API.
--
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

-- When someone has been in a family, also if they left and came back.
CREATE FUNCTION app.member_periods(member public."FamilyMember") RETURNS tsmultirange
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT member."pastPeriods" + CASE
    WHEN member.state <> 'proposed' AND member."joinedAt" IS NOT NULL
      -- least() skips NULL. A clock that was set back must not make this fail.
      THEN tsmultirange(tsrange(least(member."joinedAt", member."endedAt"), member."endedAt"))
    ELSE '{}'::tsmultirange
  END;
$$;

-- A family's name as it is saved, without spaces around it. NULL if it does not fit, if
-- nobody could see it, or if it has something hidden in it. After trim(), the same as
-- canBeSeen() and hasHiddenCharacters() in @familia/domain, which explains the second one.
CREATE FUNCTION app.family_name(name text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT trimmed FROM regexp_replace(
    name,
    '^[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+'
    '|[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+$',
    '', 'g'
  ) trimmed
  WHERE char_length(trimmed) <= 40 AND trimmed ~ (
    '[^\u0001-\u0020\u007F-\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F'
    '\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8'
    '\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'
  ) AND trimmed !~ (
    -- Line breaks, control and direction characters, and others that nobody can see
    '[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F'
    '\u2028-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF0-\uFFFB\U0001BCA0-\U0001BCA3'
    '\U0001D173-\U0001D17A\U000E0000-\U000E001F\U000E0080-\U000E00FF\U000E01F0-\U000E0FFF]'
    -- Zero-width non-joiner and joiner, unless after a letter of a script that needs them
    '|(?<![\u0600-\u0DFF\u1000-\u109F\u1780-\u18AF\u1900-\u1C7F\u1CC0-\u1CFF\uA800-\uAAFF'
    '\uABC0-\uABFF\uFB50-\uFDFF\uFE70-\uFEFE\U00010A00-\U00011FFF\U0001E900-\U0001E95F])\u200C'
    '|(?<![\u0600-\u0DFF\u1000-\u109F\u1780-\u18AF\u1900-\u1C7F\u1CC0-\u1CFF\uA800-\uAAFF'
    '\uABC0-\uABFF\uFB50-\uFDFF\uFE70-\uFEFE\U00010A00-\U00011FFF\U0001E900-\U0001E95F'
    '\u2190-\u2BFF\uFE0F\U0001F000-\U0001FAFF])\u200D'
    -- or between two emoji
    '|(?<=[\u2190-\u2BFF\uFE0F\U0001F000-\U0001FAFF])\u200D(?![\u2190-\u2BFF\U0001F000-\U0001FAFF])'
    -- What changes how the character before it looks, unless that has another look
    '|(?<![#*0-9\u00A9\u00AE\u203C\u2049\u2122\u2139\u2190-\u2BFF\u3030\u303D\u3297\u3299'
    '\U0001F000-\U0001FAFF])[\uFE0E\uFE0F]'
    '|(?<![\u3400-\u9FFF\uF900-\uFAFF\U00020000-\U0003FFFF])[\uFE00-\uFE0D\U000E0100-\U000E01EF]'
    '|(?<![\u1820-\u18AA])[\u180B-\u180D\u180F]'
    '|(?<![\U0001F3F4\U000E0020-\U000E007E])[\U000E0020-\U000E007F]'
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

-- Tells every member who has blocked this person, except one. They then see each other's
-- name, or are in one family, and only the person who blocked may know why it matters.
CREATE FUNCTION app.warn_blockers(person text, about text, family_id text, but_not text)
RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.add_notice(b."blockerId", about, family_id)
  FROM public."PersonBlock" b
  WHERE b."blockedId" = person AND b."blockerId" IS DISTINCT FROM but_not
    AND app.is_family_member(family_id, b."blockerId");
$$;

-- Whether this person has blocked someone who is in the family, to warn them before they ask
-- to join and when they are let in. It says nothing about people who blocked them. False for a
-- member. For someone who has just been let in, ask before the row that says so is written.
CREATE FUNCTION app.blocked_someone_in(family_id text, person text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT NOT app.is_family_member(family_id, person) AND EXISTS (
    SELECT 1 FROM public."PersonBlock" b
    WHERE b."blockerId" = person AND app.is_family_member(family_id, b."blockedId")
  );
$$;

-- Ends a person's place in a family that is locked, and what they still had open there. It
-- keeps the name that they have at this moment, for the others to see.
-- clock_timestamp(), here and on joining, is the time now, not when the transaction
-- started. So of two people who took turns, one never seems to have met the other.
CREATE FUNCTION app.end_membership(family_id text, person text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE public."FamilyMember" m
  SET state = 'ended', "endedAt" = timezone('UTC', clock_timestamp()),
    -- Someone who was only proposed was never seen there.
    "leftFirstName" = CASE WHEN m."joinedAt" IS NOT NULL THEN u."firstName" END,
    "leftLastName" = CASE WHEN m."joinedAt" IS NOT NULL THEN u."lastName" END
  FROM public."User" u
  WHERE m."familyId" = family_id AND m."userId" = person AND m.state <> 'ended'
    AND u.id = person;
  UPDATE public."FamilyHandover" SET state = 'ended'
  WHERE "familyId" = family_id AND "toUserId" = person AND state = 'offered';
$$;

-- For the API's regular sweep (apps/api/src/sweep): nobody sees that someone left after 30 days,
-- and then the name that they had goes too. Returns how many it deleted. Several servers can do
-- this at once: each skips the rows that someone else is using.
CREATE FUNCTION app.forget_names_of_former_members(max_rows integer) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH old AS MATERIALIZED (
    SELECT m.id FROM public."FamilyMember" m
    WHERE m."leftFirstName" IS NOT NULL
      AND m."endedAt" <= timezone('UTC', now()) - interval '30 days'
    LIMIT max_rows
    FOR UPDATE SKIP LOCKED
  ), forgotten AS (
    UPDATE public."FamilyMember" m SET "leftFirstName" = NULL, "leftLastName" = NULL
    FROM old WHERE m.id = old.id RETURNING 1
  )
  SELECT count(*)::int FROM forgotten;
$$;

-- Closes a family that is locked, for everyone who is still in it. Nobody can see who was in
-- it after that, so no name of someone who left stays.
CREATE FUNCTION app.end_family(family_id text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.end_membership(family_id, m."userId") FROM public."FamilyMember" m
  WHERE m."familyId" = family_id AND m.state <> 'ended';
  UPDATE public."FamilyMember" SET "leftFirstName" = NULL, "leftLastName" = NULL
  WHERE "familyId" = family_id AND "leftFirstName" IS NOT NULL;
  UPDATE public."FamilyLink" SET "endedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND "endedAt" IS NULL;
  UPDATE public."FamilyJoinRequest" SET state = 'ended', "decidedAt" = timezone('UTC', now())
  WHERE "familyId" = family_id AND state = 'waiting';
  UPDATE public."Family" SET state = 'closed', "closedAt" = timezone('UTC', now())
  WHERE id = family_id;
$$;

-- The version of the sharing rules, for the audit entries that a function writes itself. The
-- same as POLICY_VERSION in @familia/consent-engine: a test compares them, and a later
-- migration replaces this function.
CREATE FUNCTION app.policy_version() RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$ SELECT '2026-04-26' $$;

-- Revokes every sharing grant between two people that is not already over. The caller holds the
-- lock on the two. Each one gets an audit entry here, for both people, so the caller writes
-- none. It has no actor, and always the same reason: another one would tell a person that they
-- were blocked, or who left or was removed, and by whom.
--
-- Returns the grants, with the state each had.
CREATE FUNCTION app.revoke_between(one text, other text) RETURNS jsonb
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  WITH between_them AS (
    SELECT id, state FROM public."ConsentGrant"
    WHERE state NOT IN ('expired', 'revoked', 'superseded', 'declined')
      AND ("grantorUserId", "recipientUserId") IN ((one, other), (other, one))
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
    FROM now_revoked CROSS JOIN unnest(ARRAY[one, other]) person
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'state', state)), '[]') FROM now_revoked;
$$;

-- After people have left: for each of them and each of the others who now share no family,
-- deletes what the two said about each other, and revokes the grants between them.
--
-- Two people can end their last two families at the same moment. Neither sees yet what the
-- other did, but the one who gets the lock on the pair last does, and cleans up.
--
-- Returns the revoked grants that I gave or received, with the state each had. Those
-- between two others are not mine to know about.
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

    ended := app.revoke_between(pair.one, pair.other);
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

-- The family that I made with this draft: its ID if I am still in it, and 'ended' if I am not,
-- or it is closed. NULL if there is none. Two at the same moment take turns, and the second one
-- finds what the first one made.
CREATE FUNCTION app.family_of_draft(draft_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  IF me IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM app.lock_person(me);
  RETURN (
    SELECT CASE WHEN app.is_family_member(m."familyId", me) THEN m."familyId" ELSE 'ended' END
    FROM public."FamilyMember" m WHERE m."userId" = me AND m."draftId" = draft_id
  );
END;
$$;

-- Returns the new family's ID, or NULL if the name is refused by app.family_name(), or I am in
-- 10 families already. With a draft, call app.family_of_draft() before this.
CREATE FUNCTION app.create_family(name text, draft_id uuid DEFAULT NULL) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp;
  family_id text := gen_random_uuid()::text;
  clean_name text := app.family_name(name);
BEGIN
  -- Checked here too, as the error of the table's own check would quote the name.
  IF me IS NULL OR clean_name IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM app.lock_person(me);
  IF app.count_families(me) >= 10 THEN
    RETURN NULL;
  END IF;

  utc_now := timezone('UTC', clock_timestamp());
  INSERT INTO public."Family" (id, name, "creatorUserId", state, "createdAt")
  VALUES (family_id, clean_name, me, 'open', utc_now);
  INSERT INTO public."FamilyMember" (id, "familyId", "userId", state, "joinedAt", "draftId")
  VALUES (gen_random_uuid()::text, family_id, me, 'member', utc_now, draft_id);
  RETURN family_id;
END;
$$;

-- "openRequests" is NULL if I am not the creator. So is "offeredToUserId", which is whom I have
-- asked to take over, until they answer or leave. It is the same whether or not one of us has
-- blocked the other, as is what comes of a no: only then can nobody learn of a block from it.
CREATE FUNCTION app.my_families()
RETURNS TABLE (
  id text,
  name text,
  "isCreator" boolean,
  "creatorFirstName" text,
  "openRequests" integer,
  "offeredToUserId" text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT f.id, f.name, f."creatorUserId" = m."userId", creator."firstName",
    CASE WHEN f."creatorUserId" = m."userId" THEN app.count_open_requests(f.id) END,
    CASE WHEN f."creatorUserId" = m."userId" THEN (
      SELECT h."toUserId" FROM public."FamilyHandover" h
      WHERE h."familyId" = f.id AND h.state = 'offered'
    ) END
  FROM public."FamilyMember" m
  JOIN public."Family" f ON f.id = m."familyId"
  JOIN public."User" creator ON creator.id = f."creatorUserId"
  WHERE m."userId" = app.current_user_id() AND m.state = 'member' AND f.state = 'open'
  ORDER BY m."joinedAt", f.id;
$$;

-- The other people in a family of mine, without those that a block hides. Those who are no
-- longer in it stay for 30 days, without an age, for whoever was in it with them, and by the
-- name that they had when they left.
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
  SELECT u.id,
    CASE them.state WHEN 'member' THEN u."firstName" ELSE them."leftFirstName" END,
    CASE them.state WHEN 'member' THEN u."lastName" ELSE them."leftLastName" END,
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
          AND them."leftFirstName" IS NOT NULL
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
-- working, or NULL if this is not my family to manage or the hash is not one.
--
-- token_hash: SHA-256 of the token, in hex. token_encrypted: the token, encrypted with the
-- context 'familyLink:' || token_hash, as the link has no ID before this.
CREATE FUNCTION app.set_family_link(family_id text, token_hash text, token_encrypted text)
RETURNS timestamp(3)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  expires_at timestamp(3) := timezone('UTC', now()) + interval '7 days';
  new_link_id text;
BEGIN
  IF token_hash IS NULL OR token_hash !~ '^[0-9a-f]{64}$' OR token_encrypted IS NULL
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
  -- The rest is only kept for the requests that were made with it.
  DELETE FROM public."FamilyLink" l
  WHERE l."familyId" = family_id AND l.id <> new_link_id
    AND NOT EXISTS (SELECT 1 FROM public."FamilyJoinRequest" r WHERE r."linkId" = l.id);
  RETURN expires_at;
END;
$$;

-- The link that works now, if I manage the family. The hash is part of the context that the
-- token is encrypted with, see app.set_family_link().
CREATE FUNCTION app.family_link(family_id text)
RETURNS TABLE ("tokenHash" text, "tokenEncrypted" text, "expiresAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT l."tokenHash", l."tokenEncrypted", l."expiresAt"
  FROM public."FamilyLink" l CROSS JOIN LATERAL app.working_link(l."tokenHash")
  WHERE l."familyId" = family_link.family_id
    AND app.is_family_creator(family_link.family_id, app.current_user_id());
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

-- The family that a link is for, if I am in it: what app.ask_to_join() means by 'member'.
CREATE FUNCTION app.my_family_of_link(token_hash text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT link.family_id FROM app.working_link(token_hash) link
  WHERE app.is_family_member(link.family_id, app.current_user_id());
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

  -- One row for each person and family. It may forget a 'declined' with an earlier link: that
  -- one has ended, and never works again.
  INSERT INTO public."FamilyJoinRequest" (
    id, "familyId", "linkId", "userId", state, "createdAt", "expiresAt"
  ) VALUES (
    gen_random_uuid()::text, link.family_id, link.link_id, me, 'waiting', utc_now,
    utc_now + interval '30 days'
  )
  ON CONFLICT ("familyId", "userId") DO UPDATE
  SET "linkId" = EXCLUDED."linkId", state = 'waiting', "createdAt" = EXCLUDED."createdAt",
    "expiresAt" = EXCLUDED."expiresAt", "decidedAt" = NULL
  RETURNING id INTO request_id;
  PERFORM app.add_notice(f."creatorUserId", 'request_waiting', f.id)
  FROM public."Family" f WHERE f.id = link.family_id;
  RETURN request_id;
END;
$$;

-- My own requests that wait for an answer. The name is what the link showed me.
CREATE FUNCTION app.my_join_requests()
RETURNS TABLE (id text, "familyName" text, "expiresAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.id, f.name, r."expiresAt"
  FROM public."FamilyJoinRequest" r JOIN public."Family" f ON f.id = r."familyId"
  WHERE r."userId" = app.current_user_id() AND r.state = 'waiting' AND f.state = 'open'
    AND r."expiresAt" > timezone('UTC', now())
  ORDER BY r."createdAt", r.id;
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

-- Answers a request to join a family that I manage. Returns what became of it:
--   'approved', 'declined'
--   'full'   The family has 30 members. The request keeps waiting.
--   'ended'  The person cannot join: their account is not ready, or they are in 10 families.
--            Which of the two is not for the creator to know.
-- NULL if it was not waiting for me.
--
-- The versions are those of app.account_state(). Someone who withdraws at this moment is
-- approved or not, but does not stay: that transaction ends with app.leave_all_families(),
-- which waits for this one.
CREATE FUNCTION app.decide_join_request(
  request_id text, approve boolean, terms_versions text[], health_versions text[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  request record;
  person text;
  utc_now timestamp;
  must_warn boolean;
BEGIN
  SELECT r."familyId", r."userId" INTO request FROM public."FamilyJoinRequest" r
  WHERE r.id = request_id AND r.state = 'waiting';
  IF NOT FOUND OR approve IS NULL OR NOT app.is_family_creator(request."familyId", me) THEN
    RETURN NULL;
  END IF;
  person := request."userId";
  PERFORM app.lock_person(person);
  IF NOT app.lock_my_family(request."familyId", true) THEN
    RETURN NULL;
  END IF;
  utc_now := timezone('UTC', clock_timestamp());
  PERFORM 1 FROM public."FamilyJoinRequest" r
  WHERE r.id = request_id AND r.state = 'waiting' AND r."expiresAt" > utc_now;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT approve THEN
    UPDATE public."FamilyJoinRequest" SET state = 'declined', "decidedAt" = utc_now
    WHERE id = request_id;
    PERFORM app.add_notice(person, 'not_accepted', request."familyId");
    RETURN 'declined';
  END IF;

  IF app.count_families(person) >= 10
    OR app.account_state(person, terms_versions, health_versions) IS DISTINCT FROM 'ready' THEN
    UPDATE public."FamilyJoinRequest" SET state = 'ended', "decidedAt" = utc_now
    WHERE id = request_id;
    RETURN 'ended';
  END IF;
  IF app.count_members(request."familyId") >= 30 THEN
    RETURN 'full';
  END IF;

  -- Now, as it depends on whether they have been in the family before.
  must_warn := app.blocked_someone_in(request."familyId", person);
  INSERT INTO public."FamilyMember" AS m (id, "familyId", "userId", state, "joinedAt")
  VALUES (gen_random_uuid()::text, request."familyId", person, 'member', utc_now)
  ON CONFLICT ("familyId", "userId") DO UPDATE
  SET state = 'member', "joinedAt" = utc_now, "endedAt" = NULL,
    "pastPeriods" = app.member_periods(m), "leftFirstName" = NULL, "leftLastName" = NULL;
  UPDATE public."FamilyJoinRequest" SET state = 'approved', "decidedAt" = utc_now
  WHERE id = request_id;
  PERFORM app.add_notice(person, 'joined', request."familyId");
  -- The person they blocked may have got in after they looked at the link, or been blocked since.
  IF must_warn THEN
    PERFORM app.add_notice(person, 'blocked_person_joined', request."familyId");
  END IF;
  -- Not to me: the request told me.
  PERFORM app.warn_blockers(person, 'blocked_person_joined', request."familyId", me);
  RETURN 'approved';
END;
$$;

-- The address for the email about a request, only in the transaction that made or approved
-- it: then "xmin", the transaction that last wrote the row, is this one.
--   For the person who has just asked, the address of the creator.
--   For the creator who has just approved, the address of that person.
-- NULL otherwise, also if they had already asked. So nobody can collect addresses later with
-- the IDs of requests. The API sends the email, and never gives the address to a client.
CREATE FUNCTION app.address_for_request(request_id text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.email
  FROM public."FamilyJoinRequest" r
  JOIN public."Family" f ON f.id = r."familyId"
  JOIN public."User" u ON u.id = CASE
    WHEN r.state = 'waiting' AND r."userId" = app.current_user_id() THEN f."creatorUserId"
    WHEN r.state = 'approved' AND f."creatorUserId" = app.current_user_id() THEN r."userId"
  END
  WHERE r.id = request_id AND r.xmin = pg_current_xact_id_if_assigned()::xid;
$$;

-- Takes back my own request. True if it was waiting.
CREATE FUNCTION app.cancel_join_request(request_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  my_request public."FamilyJoinRequest";
BEGIN
  SELECT * INTO my_request FROM public."FamilyJoinRequest"
  WHERE id = request_id AND "userId" = app.current_user_id() AND state = 'waiting';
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
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN NULL;
  END IF;
  -- On its own: the condition above sees only what was saved before it waited.
  IF user_id = app.current_user_id() OR NOT app.is_family_member(family_id, user_id) THEN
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
      PERFORM app.warn_blockers(heir, 'blocked_person_creator', family.id, NULL);
    END IF;
  END LOOP;
  RETURN app.end_connections(ARRAY[me], others);
END;
$$;

-- Ends the open offer to take over a family, if there is one. Whoever was asked has nothing left
-- to answer, so a notice of it that they have not seen is not new any more.
CREATE FUNCTION app.end_offer(family_id text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  person text;
BEGIN
  UPDATE public."FamilyHandover" SET state = 'ended'
  WHERE "familyId" = family_id AND state = 'offered' RETURNING "toUserId" INTO person;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public."Notice" SET "seenAt" = timezone('UTC', now())
  WHERE "userId" = person AND kind = 'handover_offered'
    AND "familyId" = family_id AND "seenAt" IS NULL;
  RETURN true;
END;
$$;

-- Offers a member to take over a family that I manage, in place of any earlier offer. True
-- if they now have it.
CREATE FUNCTION app.offer_family(family_id text, to_user_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN false;
  END IF;
  -- On its own, as in app.remove_member().
  IF to_user_id = app.current_user_id() OR NOT app.is_family_member(family_id, to_user_id) THEN
    RETURN false;
  END IF;
  PERFORM app.end_offer(family_id);
  -- Otherwise a "no" from before, which I have not looked at, would seem to be about this one.
  UPDATE public."Notice" SET "seenAt" = timezone('UTC', now())
  WHERE "userId" = app.current_user_id() AND kind = 'handover_declined'
    AND "familyId" = family_id AND "seenAt" IS NULL;
  INSERT INTO public."FamilyHandover" (id, "familyId", "toUserId", state, "createdAt")
  VALUES (gen_random_uuid()::text, family_id, to_user_id, 'offered', timezone('UTC', now()))
  ON CONFLICT ("familyId", "toUserId") DO UPDATE
  SET state = 'offered', "createdAt" = EXCLUDED."createdAt";
  PERFORM app.add_notice(to_user_id, 'handover_offered', family_id);
  RETURN true;
END;
$$;

-- Takes back the open offer to take over a family that I manage. NULL if I don't manage it, also
-- because they have accepted, or else whether there was one. Nobody is told.
CREATE FUNCTION app.take_back_offer(family_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN NULL;
  END IF;
  RETURN app.end_offer(family_id);
END;
$$;

-- The families that I can take over now.
CREATE FUNCTION app.my_offers() RETURNS TABLE (id text, "familyId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT h.id, h."familyId" FROM public."FamilyHandover" h
  WHERE h."toUserId" = app.current_user_id() AND h.state = 'offered'
    AND app.is_family_member(h."familyId", h."toUserId")
  ORDER BY h."createdAt", h.id;
$$;

-- Answers an offer to me. True if it was still open. Accepting makes me the creator, and
-- the one before stays a member. The creator is told of a no.
CREATE FUNCTION app.answer_offer(offer_id text, accept boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  offer public."FamilyHandover";
BEGIN
  SELECT * INTO offer FROM public."FamilyHandover"
  WHERE id = offer_id AND "toUserId" = me AND state = 'offered';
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
    PERFORM app.warn_blockers(me, 'blocked_person_creator', offer."familyId", NULL);
  ELSE
    PERFORM app.add_notice(f."creatorUserId", 'handover_declined', f.id)
    FROM public."Family" f WHERE f.id = offer."familyId";
  END IF;
  RETURN true;
END;
$$;

-- Blocks someone I am or was in a family with. True if they are blocked now, also if they
-- already were. It never says whether they blocked me.
--
-- The block keeps the name that I can see at this moment in a family of mine, or none. It is
-- not refreshed: otherwise I could follow someone who left, by blocking them.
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
    AND f.state <> 'proposed' AND app.member_periods(mine) && app.member_periods(theirs);
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- An alert or an invite between us that is being saved at this moment comes first.
  PERFORM app.lock_two_people(me, user_id);
  INSERT INTO public."PersonBlock" (
    "blockerId", "blockedId", "firstName", "lastName", "createdAt"
  )
  SELECT me, user_id, seen."firstName", seen."lastName", timezone('UTC', now())
  FROM (SELECT) always LEFT JOIN (
    SELECT p."firstName", p."lastName"
    FROM public."FamilyMember" mine CROSS JOIN LATERAL app.family_people(mine."familyId") p
    WHERE mine."userId" = me AND mine.state = 'member' AND p."userId" = user_id
    LIMIT 1
  ) seen ON true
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

-- The people I have blocked, so that I can unblock them. The names are those that
-- app.block_person() kept, never those of today, and NULL if I could not see any then.
CREATE FUNCTION app.blocked_people()
RETURNS TABLE ("userId" text, "firstName" text, "lastName" text, "blockedAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT b."blockedId", b."firstName", b."lastName", b."createdAt"
  FROM public."PersonBlock" b
  WHERE b."blockerId" = app.current_user_id()
  ORDER BY b."createdAt", b."blockedId";
$$;

-- Whether someone I blocked is in the family that a link is for, to warn me before I ask to
-- join. It says nothing about people who blocked me. False if the link does not work.
CREATE FUNCTION app.blocked_in(token_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.working_link(token_hash) link
    WHERE app.blocked_someone_in(link.family_id, app.current_user_id())
  );
$$;

-- ─── Older functions and blocks ───────────────────────────────────────
-- As before, but a block keeps relatives from each other too, in both directions. The rule
-- on "AlertRecipient" uses app.relatives(), so it also stops new alerts. An alert from
-- before the block stays with both, as a letter would.

CREATE OR REPLACE FUNCTION app.relatives()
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
    )
    AND NOT app.has_block_between(app.current_user_id(), u.id);
$$;

CREATE OR REPLACE FUNCTION app.agreed_blood_relatives() RETURNS SETOF text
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
    )
    AND NOT app.has_block_between(mine."userId", mine."relatedUserId");
$$;

-- Accepting an invite would connect the two again.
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
    AND NOT app.has_block_between("senderUserId", app.current_user_id())
  RETURNING *;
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
  app.member_periods(public."FamilyMember"),
  app.family_name(text),
  app.age_in_years(date, text, timestamptz),
  app.working_link(text),
  app.add_notice(text, text, text),
  app.end_offer(text),
  app.warn_blockers(text, text, text, text),
  app.blocked_someone_in(text, text),
  app.end_membership(text, text),
  app.forget_names_of_former_members(integer),
  app.end_family(text),
  app.policy_version(),
  app.revoke_between(text, text),
  app.end_connections(text[], text[]),
  app.family_of_draft(uuid),
  app.create_family(text, uuid),
  app.my_families(),
  app.family_people(text),
  app.connected_people(),
  app.set_family_link(text, text, text),
  app.family_link(text),
  app.end_family_link(text),
  app.preview_family(text),
  app.my_family_of_link(text),
  app.ask_to_join(text),
  app.my_join_requests(),
  app.join_requests(text),
  app.decide_join_request(text, boolean, text[], text[]),
  app.address_for_request(text),
  app.cancel_join_request(text),
  app.leave_family(text),
  app.remove_member(text, text),
  app.close_family(text),
  app.leave_all_families(),
  app.offer_family(text, text),
  app.my_offers(),
  app.take_back_offer(text),
  app.answer_offer(text, boolean),
  app.block_person(text),
  app.unblock_person(text),
  app.blocked_people(),
  app.blocked_in(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.family_of_draft(uuid),
  app.create_family(text, uuid),
  app.my_families(),
  app.family_people(text),
  app.connected_people(),
  app.set_family_link(text, text, text),
  app.family_link(text),
  app.end_family_link(text),
  app.preview_family(text),
  app.my_family_of_link(text),
  app.ask_to_join(text),
  app.my_join_requests(),
  app.join_requests(text),
  app.decide_join_request(text, boolean, text[], text[]),
  app.address_for_request(text),
  app.cancel_join_request(text),
  app.leave_family(text),
  app.remove_member(text, text),
  app.close_family(text),
  app.leave_all_families(),
  app.offer_family(text, text),
  app.my_offers(),
  app.take_back_offer(text),
  app.answer_offer(text, boolean),
  app.block_person(text),
  app.unblock_person(text),
  app.blocked_people(),
  app.blocked_in(text)
TO familia_app;
-- A link can be opened before signing in.
GRANT EXECUTE ON FUNCTION app.preview_family(text) TO familia_system;
GRANT EXECUTE ON FUNCTION app.forget_names_of_former_members(integer) TO familia_system;
