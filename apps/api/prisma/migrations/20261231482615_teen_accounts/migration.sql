-- People from 13 to 17 can have an account once a grown-up confirms it. Until then, and after
-- the grown-up ends it, their account is not ready, so nothing reaches their health data.
--
-- The rules are in packages/domain/src/teen.ts. No lawyer has checked them.

-- ─── Ages ─────────────────────────────────────────────────────────────

-- The same as ageGroup() in @familia/domain. Change both: teen-accounts.test.ts compares them.
-- For the functions and triggers below.
CREATE FUNCTION app.age_group(date_of_birth date, time_zone text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE
    WHEN years.old >= 18 THEN 'adult'
    WHEN years.old >= 13 THEN 'teen'
    WHEN years.old IS NOT NULL THEN 'too_young'
  END
  FROM (SELECT app.age_in_years(date_of_birth, time_zone) AS old) years;
$$;

-- NULL if nobody has this ID, or they gave no birth date.
CREATE FUNCTION app.age_group_of(person text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.age_group(u."dateOfBirth", u.timezone) FROM public."User" u WHERE u.id = person;
$$;

-- ─── Tables ───────────────────────────────────────────────────────────

-- That a grown-up confirmed a teen's account. `active` until the grown-up ends it, or the teen
-- turns 18. Nobody has more than one at a time.
CREATE TABLE "GuardianLink" (
  "id" TEXT NOT NULL,
  "teenUserId" TEXT NOT NULL,
  "guardianUserId" TEXT NOT NULL,
  -- What the guardian is to the teen: GuardianRelationship in @familia/domain.
  "relationship" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'active',
  -- The version of what they said when they confirmed.
  "statement" TEXT NOT NULL,
  "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT timezone('UTC', now()),
  "endedAt" TIMESTAMP(3),
  -- When the guardian last opened the emergency card. The teen sees it.
  "cardOpenedAt" TIMESTAMP(3),
  -- The teen turned 18 while family features were off, so what comes of that has yet to be done.
  "familyDue" BOOLEAN NOT NULL DEFAULT false,

  CONSTRAINT "GuardianLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GuardianLink_state_check" CHECK ("state" IN ('active', 'ended', 'grown_up')),
  CONSTRAINT "GuardianLink_ended_check" CHECK (("state" = 'active') = ("endedAt" IS NULL)),
  CONSTRAINT "GuardianLink_relationship_check" CHECK ("relationship" IN (
    'parent', 'step_parent', 'adoptive_parent', 'foster_parent', 'grandparent', 'guardian'
  )),
  CONSTRAINT "GuardianLink_familyDue_check" CHECK ("state" = 'grown_up' OR NOT "familyDue"),
  CONSTRAINT "GuardianLink_people_check" CHECK ("teenUserId" <> "guardianUserId"),
  CONSTRAINT "GuardianLink_teenUserId_fkey"
    FOREIGN KEY ("teenUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GuardianLink_guardianUserId_fkey"
    FOREIGN KEY ("guardianUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GuardianLink_one_active" ON "GuardianLink"("teenUserId")
  WHERE "state" = 'active';
CREATE INDEX "GuardianLink_teenUserId_idx" ON "GuardianLink"("teenUserId");
CREATE INDEX "GuardianLink_guardianUserId_idx" ON "GuardianLink"("guardianUserId");

-- The link that a teen gives to a grown-up. One at a time, for 7 days, and it works once.
CREATE TABLE "GuardianInvite" (
  "id" TEXT NOT NULL,
  "teenUserId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  -- So that the teen can see the link again.
  "tokenEncrypted" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "GuardianInvite_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GuardianInvite_teenUserId_fkey"
    FOREIGN KEY ("teenUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GuardianInvite_teenUserId_key" ON "GuardianInvite"("teenUserId");
CREATE UNIQUE INDEX "GuardianInvite_tokenHash_key" ON "GuardianInvite"("tokenHash");

-- What happened to a link, for the person who did not do it. Apart from "Notice", which is only
-- there while family features are on.
CREATE TABLE "GuardianNotice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "otherUserId" TEXT,
  -- Their first name at the time. It goes when their account goes.
  "otherName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT timezone('UTC', now()),
  "seenAt" TIMESTAMP(3),
  -- That a family of the two was proposed as well.
  "familyProposed" BOOLEAN NOT NULL DEFAULT false,
  -- The sweep still has to send an email that says the same. For what no request of the API did.
  "emailDue" BOOLEAN NOT NULL DEFAULT false,

  CONSTRAINT "GuardianNotice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GuardianNotice_kind_check"
    CHECK ("kind" IN ('confirmed', 'ended', 'guardian_gone', 'grown_up', 'teen_grown_up')),
  CONSTRAINT "GuardianNotice_name_check" CHECK ("otherUserId" IS NOT NULL OR "otherName" IS NULL),
  CONSTRAINT "GuardianNotice_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GuardianNotice_otherUserId_fkey"
    FOREIGN KEY ("otherUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "GuardianNotice_userId_seenAt_idx" ON "GuardianNotice"("userId", "seenAt");
CREATE INDEX "GuardianNotice_otherUserId_idx" ON "GuardianNotice"("otherUserId");
CREATE INDEX "GuardianNotice_emailDue_idx" ON "GuardianNotice"("id") WHERE "emailDue";

ALTER TABLE "GuardianLink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GuardianInvite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GuardianNotice" ENABLE ROW LEVEL SECURITY;

-- Both sides may know of it. Only the functions below write, and only they reach the invites.
GRANT SELECT ON "GuardianLink", "GuardianNotice" TO familia_app;
CREATE POLICY guardian_link_either_side ON "GuardianLink" FOR SELECT TO familia_app
  USING ("teenUserId" = app.current_user_id() OR "guardianUserId" = app.current_user_id());
CREATE POLICY guardian_notice_self ON "GuardianNotice" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id());
-- The sign-in check reads the state of an account: see account-state.ts.
GRANT SELECT (id, "teenUserId", state) ON "GuardianLink" TO familia_system;
CREATE POLICY guardian_link_system_select ON "GuardianLink" FOR SELECT TO familia_system
  USING (true);

-- ─── The state of an account ──────────────────────────────────────────

-- As before, but someone under 13 can't use an account, and someone from 13 to 17 only while a
-- guardian has confirmed it. The birthday itself changes it, and nothing has to run for that.
CREATE OR REPLACE FUNCTION app.account_state(
  person text, terms_versions text[], health_versions text[]
)
RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE
    WHEN u."restrictedReason" IS NOT NULL THEN 'restricted'
    WHEN u."dateOfBirth" IS NULL OR u.country IS NULL THEN 'needs_details'
    WHEN age.grp = 'too_young' THEN 'restricted'
    WHEN agreed.health_ever AND NOT agreed.health_open THEN 'consent_withdrawn'
    WHEN NOT (agreed.terms AND agreed.health) THEN 'needs_consent'
    WHEN age.grp = 'teen' AND NOT EXISTS (
      SELECT 1 FROM public."GuardianLink" l WHERE l."teenUserId" = u.id AND l.state = 'active'
    ) THEN 'needs_guardian'
    ELSE 'ready'
  END
  FROM public."User" u, LATERAL (
    SELECT app.age_group(u."dateOfBirth", u.timezone) AS grp
  ) age, LATERAL (
    SELECT
      coalesce(bool_or(c.kind = 'health_data'), false) AS health_ever,
      coalesce(bool_or(c.kind = 'health_data' AND c."withdrawnAt" IS NULL), false) AS health_open,
      coalesce(bool_or(c.kind = 'terms' AND c."withdrawnAt" IS NULL
        AND c.version = ANY (terms_versions)), false) AS terms,
      coalesce(bool_or(c.kind = 'health_data' AND c."withdrawnAt" IS NULL
        AND c.version = ANY (health_versions)), false) AS health
    FROM public."ConsentRecord" c WHERE c."userId" = u.id
  ) agreed
  WHERE u.id = person;
$$;

-- As before, and a guardian who ends the link waits too, or this waits for them.
CREATE OR REPLACE FUNCTION app.lock_my_account_if_ready(
  terms_versions text[], health_versions text[]
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  PERFORM 1 FROM public."User" WHERE id = me FOR SHARE;
  PERFORM 1 FROM public."GuardianLink" WHERE "teenUserId" = me AND state = 'active' FOR SHARE;
  RETURN coalesce(app.account_state(me, terms_versions, health_versions) = 'ready', false);
END;
$$;

-- ─── What the app can't do for a teen ─────────────────────────────────

-- Or a teen could make themself an adult. They can still give it up, which closes the account.
CREATE FUNCTION app.keep_birth_date_of_minor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF OLD.id = app.current_user_id() AND NEW."dateOfBirth" IS NOT NULL
    AND app.age_group(OLD."dateOfBirth", OLD.timezone) <> 'adult' THEN
    RAISE EXCEPTION 'the birth date of someone under 18 stays as it is';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER user_keep_birth_date_of_minor BEFORE UPDATE OF "dateOfBirth" ON "User"
  FOR EACH ROW WHEN (OLD."dateOfBirth" IS DISTINCT FROM NEW."dateOfBirth")
  EXECUTE FUNCTION app.keep_birth_date_of_minor();

-- teenMay("connect_health_system") in @familia/domain is false.
CREATE FUNCTION app.refuse_connection_of_minor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF app.age_group_of(NEW."userId") <> 'adult' THEN
    RAISE EXCEPTION 'someone under 18 cannot connect a health system';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER connection_attempt_refuse_minor BEFORE INSERT ON "ConnectionAttempt"
  FOR EACH ROW EXECUTE FUNCTION app.refuse_connection_of_minor();
CREATE TRIGGER health_connection_refuse_minor BEFORE INSERT ON "HealthConnection"
  FOR EACH ROW EXECUTE FUNCTION app.refuse_connection_of_minor();

-- ─── Parts of the functions below ─────────────────────────────────────
-- For those functions only; no role may run these itself.

CREATE FUNCTION app.add_guardian_notice(person text, notice_kind text, other text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  INSERT INTO public."GuardianNotice" (id, "userId", kind, "otherUserId", "otherName")
  SELECT gen_random_uuid()::text, person, notice_kind, u.id, u."firstName"
  FROM public."User" u WHERE u.id = other;
$$;

-- In the log of the person whose data it is about, with who did it and no address.
CREATE FUNCTION app.log_guardian(event text, link_id text, person text, policy_version text)
RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  INSERT INTO public."AuditEntry" ("eventId", "eventType", "subjectId", "actorUserId",
    "targetUserId", metadata, "policyVersion", "requestSource", "createdAt")
  VALUES (gen_random_uuid()::text, event, link_id, app.current_user_id(), person, '{}',
    policy_version, 'api', timezone('UTC', clock_timestamp()));
$$;

-- Ends every link of this guardian. The teens are told that they can't be one any more. Returns
-- their email addresses.
CREATE FUNCTION app.end_links_of_guardian(guardian text, policy_version text)
RETURNS TABLE (teen text, tell text)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  link record;
BEGIN
  FOR link IN
    SELECT l.id, l."teenUserId" AS child FROM public."GuardianLink" l
    WHERE l."guardianUserId" = guardian AND l.state = 'active'
      AND app.age_group_of(l."teenUserId") = 'teen'
    ORDER BY l.id FOR UPDATE
  LOOP
    UPDATE public."GuardianLink" SET state = 'ended', "endedAt" = timezone('UTC', now())
    WHERE id = link.id;
    PERFORM app.add_guardian_notice(link.child, 'guardian_gone', guardian);
    PERFORM app.log_guardian('guardian.ended', link.id, person, policy_version)
    FROM unnest(ARRAY[link.child, guardian]) person;
    RETURN QUERY SELECT u.id, u.email FROM public."User" u WHERE u.id = link.child;
  END LOOP;
END;
$$;

-- What the two are to each other once the teen is grown up, as the guardian said it. Only if
-- neither has said anything themself. Both can change it. Someone who only muted the other
-- has a row without a type, and stays that way.
CREATE FUNCTION app.relate_grown_up(child text, guardian text, relationship text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  said record;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."FamilyRelationship" r
    WHERE (r."userId", r."relatedUserId") IN ((child, guardian), (guardian, child))
      AND r.type IS NOT NULL
  ) THEN
    RETURN;
  END IF;
  FOR said IN
    SELECT * FROM (VALUES
      (child, guardian, relationship),
      -- RELATIONSHIP_BACK in @familia/domain
      (guardian, child, CASE relationship
        WHEN 'parent' THEN 'child'
        WHEN 'step_parent' THEN 'step_child'
        WHEN 'adoptive_parent' THEN 'adopted_child'
        WHEN 'foster_parent' THEN 'foster_child'
        WHEN 'grandparent' THEN 'grandchild'
        WHEN 'guardian' THEN 'legal_dependent'
      END)
    ) both_ways (person, about, type)
  LOOP
    UPDATE public."FamilyRelationship"
    SET type = said.type, "updatedAt" = timezone('UTC', now())
    WHERE "userId" = said.person AND "relatedUserId" = said.about;
    CONTINUE WHEN FOUND;
    INSERT INTO public."FamilyRelationship"
      (id, "userId", "relatedUserId", type, visibility, "createdAt", "updatedAt")
    VALUES (gen_random_uuid()::text, said.person, said.about, said.type, 'visible_only_to_both',
      timezone('UTC', now()), timezone('UTC', now()));
  END LOOP;
END;
$$;

-- The invite with this token, if it works now for me: the teen still needs a guardian, neither
-- of us blocked the other, and it is not my own.
CREATE FUNCTION app.working_guardian_invite(token_hash text) RETURNS TABLE (id text, teen text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT i.id, u.id
  FROM public."GuardianInvite" i JOIN public."User" u ON u.id = i."teenUserId"
  WHERE i."tokenHash" = token_hash AND i."expiresAt" > timezone('UTC', now())
    AND u.id <> app.current_user_id()
    AND u."restrictedReason" IS NULL AND u."deletedAt" IS NULL
    AND app.age_group(u."dateOfBirth", u.timezone) = 'teen'
    AND NOT app.has_block_between(u.id, app.current_user_id())
    AND NOT EXISTS (
      SELECT 1 FROM public."GuardianLink" l WHERE l."teenUserId" = u.id AND l.state = 'active'
    );
$$;

-- ─── The teen's side ──────────────────────────────────────────────────

-- Makes my link for a guardian, and replaces the one before. NULL if I need none.
CREATE FUNCTION app.set_guardian_invite(token_hash text, token_encrypted text)
RETURNS timestamp
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  ends timestamp(3) := timezone('UTC', now()) + interval '7 days';
BEGIN
  PERFORM 1 FROM public."User" u WHERE u.id = me AND u."restrictedReason" IS NULL
    AND app.age_group(u."dateOfBirth", u.timezone) = 'teen' FOR SHARE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public."GuardianLink" l WHERE l."teenUserId" = me AND l.state = 'active'
  ) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public."GuardianInvite" AS i
    (id, "teenUserId", "tokenHash", "tokenEncrypted", "expiresAt")
  VALUES (gen_random_uuid()::text, me, token_hash, token_encrypted, ends)
  ON CONFLICT ("teenUserId") DO UPDATE SET id = EXCLUDED.id, "tokenHash" = EXCLUDED."tokenHash",
    "tokenEncrypted" = EXCLUDED."tokenEncrypted", "expiresAt" = EXCLUDED."expiresAt";
  RETURN ends;
END;
$$;

-- My link for a guardian, if it works now.
CREATE FUNCTION app.my_guardian_invite()
RETURNS TABLE ("tokenHash" text, "tokenEncrypted" text, "expiresAt" timestamp)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT i."tokenHash", i."tokenEncrypted", i."expiresAt" FROM public."GuardianInvite" i
  WHERE i."teenUserId" = app.current_user_id() AND i."expiresAt" > timezone('UTC', now())
    AND app.age_group_of(i."teenUserId") = 'teen';
$$;

-- Whether there was one that worked.
CREATE FUNCTION app.end_guardian_invite() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH ended AS (
    DELETE FROM public."GuardianInvite" WHERE "teenUserId" = app.current_user_id()
    RETURNING "expiresAt"
  )
  SELECT EXISTS (SELECT 1 FROM ended WHERE "expiresAt" > timezone('UTC', now()));
$$;

-- ─── Both sides ───────────────────────────────────────────────────────

-- The links that I am part of now. `side` is what the other person is. From the 18th birthday
-- there is none, also before the sweep has noticed it. A guardian sees a name and an age here,
-- and a teen only a name.
CREATE FUNCTION app.my_guardian_links()
RETURNS TABLE (
  id text, side text, "firstName" text, "lastName" text, age integer, relationship text,
  "confirmedAt" timestamp, "cardOpenedAt" timestamp
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT l.id, who.side, other."firstName", other."lastName",
    CASE WHEN who.side = 'teen' THEN app.age_in_years(other."dateOfBirth", other.timezone) END,
    l.relationship, l."confirmedAt", l."cardOpenedAt"
  FROM public."GuardianLink" l
  CROSS JOIN LATERAL (
    SELECT CASE WHEN l."teenUserId" = app.current_user_id() THEN 'guardian' ELSE 'teen' END AS side
  ) who
  JOIN public."User" other
    ON other.id = CASE who.side WHEN 'teen' THEN l."teenUserId" ELSE l."guardianUserId" END
  WHERE app.current_user_id() IN (l."teenUserId", l."guardianUserId")
    AND l.state = 'active' AND app.age_group_of(l."teenUserId") = 'teen'
    AND app.age_group_of(l."guardianUserId") = 'adult'
  ORDER BY l."confirmedAt", l.id;
$$;

CREATE FUNCTION app.see_guardian_notices() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE public."GuardianNotice" SET "seenAt" = timezone('UTC', now())
  WHERE "userId" = app.current_user_id() AND "seenAt" IS NULL;
$$;

-- ─── The guardian's side ──────────────────────────────────────────────

-- Who the link is about. No row if it doesn't work for me, whatever the reason.
CREATE FUNCTION app.preview_guardian_invite(token_hash text)
RETURNS TABLE ("firstName" text, "lastName" text, age integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u."firstName", u."lastName", app.age_in_years(u."dateOfBirth", u.timezone)
  FROM app.working_guardian_invite(token_hash) invite
  JOIN public."User" u ON u.id = invite.teen
  WHERE app.age_group_of(app.current_user_id()) = 'adult';
$$;

-- I say that I am this teen's guardian. NULL if the link doesn't work for me. Otherwise the ID of
-- what connects us, or 'full' if I am the guardian of 10 teens already.
CREATE FUNCTION app.confirm_guardian(
  token_hash text, relationship text, statement text, policy_version text,
  terms_versions text[], health_versions text[]
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  teen_id text;
  link_id text := gen_random_uuid()::text;
BEGIN
  -- Not FOR SHARE: two confirmations at once must not both count to 9.
  PERFORM 1 FROM public."User" WHERE id = me FOR NO KEY UPDATE;
  IF app.age_group_of(me) IS DISTINCT FROM 'adult'
    OR app.account_state(me, terms_versions, health_versions) IS DISTINCT FROM 'ready' THEN
    RETURN NULL;
  END IF;
  -- Two people with one link: the second waits here, and then finds it gone.
  PERFORM 1 FROM public."GuardianInvite" WHERE "tokenHash" = token_hash FOR UPDATE;
  SELECT invite.teen INTO teen_id FROM app.working_guardian_invite(token_hash) invite;
  IF teen_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF (
    SELECT count(*) FROM public."GuardianLink" l
    WHERE l."guardianUserId" = me AND l.state = 'active'
  ) >= 10 THEN
    RETURN 'full';
  END IF;

  DELETE FROM public."GuardianInvite" WHERE "tokenHash" = token_hash;
  INSERT INTO public."GuardianLink" (id, "teenUserId", "guardianUserId", relationship, statement)
  VALUES (link_id, teen_id, me, confirm_guardian.relationship, confirm_guardian.statement);
  PERFORM app.add_guardian_notice(teen_id, 'confirmed', me);
  PERFORM app.log_guardian('guardian.confirmed', link_id, person, policy_version)
  FROM unnest(ARRAY[teen_id, me]) person;
  RETURN link_id;
END;
$$;

-- Ends what I confirmed. The teen's account is paused from this moment, and they are told. No
-- row if it is not mine, or over. `tell` is their email address.
CREATE FUNCTION app.end_guardian_link(link_id text, policy_version text)
RETURNS TABLE (tell text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  teen_id text;
BEGIN
  UPDATE public."GuardianLink" l SET state = 'ended', "endedAt" = timezone('UTC', now())
  WHERE l.id = link_id AND l."guardianUserId" = me AND l.state = 'active'
    AND app.age_group_of(l."teenUserId") = 'teen'
  RETURNING l."teenUserId" INTO teen_id;
  IF teen_id IS NULL THEN RETURN; END IF;
  PERFORM app.add_guardian_notice(teen_id, 'ended', me);
  PERFORM app.log_guardian('guardian.ended', link_id, person, policy_version)
  FROM unnest(ARRAY[teen_id, me]) person;
  RETURN QUERY SELECT u.email FROM public."User" u WHERE u.id = teen_id;
END;
$$;

-- When I can't be a guardian any more: I withdrew my agreement, or my account is restricted.
-- The caller has locked my own row in "User". `tell` is the email address of each teen.
CREATE FUNCTION app.end_my_guardian_links(policy_version text) RETURNS TABLE (tell text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT ended.tell FROM app.end_links_of_guardian(app.current_user_id(), policy_version) ended;
$$;

-- A guardian is an adult, always. The API lets nobody make themself a minor, but the birth date
-- can also be put right by hand. Then the same happens here, and the sweep sends the emails.
CREATE FUNCTION app.end_links_of_minor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  teens text[];
BEGIN
  IF app.age_group(NEW."dateOfBirth", NEW.timezone) <> 'adult' THEN
    teens := ARRAY(
      SELECT ended.teen FROM app.end_links_of_guardian(NEW.id, app.policy_version()) ended
    );
    UPDATE public."GuardianNotice" SET "emailDue" = true
    WHERE "userId" = ANY (teens) AND "otherUserId" = NEW.id AND kind = 'guardian_gone'
      AND "createdAt" = timezone('UTC', now())::timestamp(3);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER user_end_links_of_minor AFTER UPDATE OF "dateOfBirth" ON "User"
  FOR EACH ROW WHEN (OLD."dateOfBirth" IS DISTINCT FROM NEW."dateOfBirth")
  EXECUTE FUNCTION app.end_links_of_minor();

-- The emergency card of a teen whom I confirmed, as a stranger with its code sees it. This is
-- all of a teen's health data that a guardian can reach. No row if it is not my teen, or not any
-- more, or they are 18. `card` is NULL if they saved none, or if their own account is not ready.
-- It is in the teen's log.
CREATE FUNCTION app.guardian_emergency_card(
  link_id text, policy_version text, terms_versions text[], health_versions text[]
) RETURNS TABLE (card jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  teen_id text;
  shown jsonb;
BEGIN
  SELECT l."teenUserId" INTO teen_id FROM public."GuardianLink" l
  WHERE l.id = link_id AND l."guardianUserId" = app.current_user_id() AND l.state = 'active'
    AND app.age_group_of(l."teenUserId") = 'teen'
    AND app.age_group_of(l."guardianUserId") = 'adult'
  FOR UPDATE;
  IF teen_id IS NULL THEN RETURN; END IF;

  IF app.account_state(teen_id, terms_versions, health_versions) = 'ready' THEN
    SELECT app.emergency_card_view(teen_id, c.choice, greatest(c."updatedAt", c."contentChangedAt"))
    INTO shown FROM public."EmergencyCard" c WHERE c."userId" = teen_id;
  END IF;
  IF shown IS NOT NULL THEN
    UPDATE public."GuardianLink" SET "cardOpenedAt" = timezone('UTC', now()) WHERE id = link_id;
    PERFORM app.log_guardian('guardian.card_viewed', link_id, teen_id, policy_version);
  END IF;
  RETURN QUERY SELECT shown;
END;
$$;

-- ─── The 18th birthday, and deleted accounts ──────────────────────────

-- For the sweep. From the birthday on, the account is as every adult's and the guardian sees
-- nothing any more, whether or not this has run. This tells both. With `make_families` it also
-- leaves them what they are to each other, and, unless they share a family, a proposed family of
-- two. That opens only if both agree: see app.agree_to_family(). They get none of it if one
-- blocked the other, or if one can't use their account. Without `make_families`, a later run
-- that has it does this part. Returns how many links it took.
CREATE FUNCTION app.finish_grown_up_links(
  max_rows integer, make_families boolean, policy_version text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  utc_now timestamp(3) := timezone('UTC', now());
  link record;
  family_id text;
  done integer := 0;
BEGIN
  FOR link IN
    SELECT l.id, l."teenUserId" AS child, l."guardianUserId" AS guardian, l.relationship, l.state
    FROM public."GuardianLink" l
    WHERE (l.state = 'active' AND app.age_group_of(l."teenUserId") = 'adult')
      OR (make_families AND l."familyDue")
    ORDER BY l.id LIMIT max_rows FOR UPDATE SKIP LOCKED
  LOOP
    done := done + 1;
    UPDATE public."GuardianLink" SET state = 'grown_up', "endedAt" = coalesce("endedAt", utc_now),
      "familyDue" = NOT make_families
    WHERE id = link.id;
    IF link.state = 'active' THEN
      PERFORM app.add_guardian_notice(link.child, 'grown_up', link.guardian);
      PERFORM app.add_guardian_notice(link.guardian, 'teen_grown_up', link.child);
      PERFORM app.log_guardian('guardian.grown_up', link.id, person, policy_version)
      FROM unnest(ARRAY[link.child, link.guardian]) person;
    END IF;
    CONTINUE WHEN NOT make_families;

    PERFORM app.lock_person(least(link.child, link.guardian));
    PERFORM app.lock_person(greatest(link.child, link.guardian));
    CONTINUE WHEN app.has_block_between(link.child, link.guardian)
      OR EXISTS (
        SELECT 1 FROM public."User" u WHERE u.id IN (link.child, link.guardian)
          AND (u."restrictedReason" IS NOT NULL OR u."deletedAt" IS NOT NULL)
      );
    PERFORM app.relate_grown_up(link.child, link.guardian, link.relationship);
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public."Family" f
      JOIN public."FamilyMember" a ON a."familyId" = f.id AND a."userId" = link.child
      JOIN public."FamilyMember" b ON b."familyId" = f.id AND b."userId" = link.guardian
      WHERE f.state <> 'closed' AND a.state <> 'ended' AND b.state <> 'ended'
    );
    family_id := gen_random_uuid()::text;
    INSERT INTO public."Family" (id, name, "creatorUserId", state, "createdAt")
    VALUES (family_id, 'Family', link.child, 'proposed', utc_now);
    INSERT INTO public."FamilyMember" (id, "familyId", "userId", state)
    SELECT gen_random_uuid()::text, family_id, person, 'proposed'
    FROM unnest(ARRAY[link.child, link.guardian]) person;
    -- The message about the birthday then also says that we ask them.
    UPDATE public."GuardianNotice" n SET "familyProposed" = true
    WHERE (n."userId", n."otherUserId", n.kind) IN (
      (link.child, link.guardian, 'grown_up'), (link.guardian, link.child, 'teen_grown_up')
    );
  END LOOP;
  RETURN done;
END;
$$;

-- The guardian's account is deleted, so the teen's is paused. They are told, without a name.
-- Accounts are deleted by hand, so the sweep sends the email.
CREATE FUNCTION app.guardian_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  INSERT INTO public."GuardianNotice" (id, "userId", kind, "emailDue")
  SELECT gen_random_uuid()::text, u.id, 'guardian_gone', true
  FROM public."User" u WHERE u.id = OLD."teenUserId"
    AND app.age_group(u."dateOfBirth", u.timezone) = 'teen';
  RETURN NULL;
END;
$$;
CREATE TRIGGER guardian_link_deleted AFTER DELETE ON "GuardianLink"
  FOR EACH ROW WHEN (OLD.state = 'active') EXECUTE FUNCTION app.guardian_deleted();

-- For the sweep: whom to tell by email that they have no guardian any more. Each notice comes
-- once, so two servers never send the same. NULL for someone who need not hear of it now, as
-- another guardian has confirmed them, or they turned 18.
CREATE FUNCTION app.take_guardian_emails(max_rows integer) RETURNS TABLE (tell text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH due AS MATERIALIZED (
    SELECT n.id FROM public."GuardianNotice" n WHERE n."emailDue"
    ORDER BY n.id LIMIT max_rows FOR UPDATE SKIP LOCKED
  ), taken AS (
    UPDATE public."GuardianNotice" n SET "emailDue" = false FROM due WHERE n.id = due.id
    RETURNING n."userId"
  )
  SELECT CASE WHEN app.age_group(u."dateOfBirth", u.timezone) = 'teen'
      AND u."restrictedReason" IS NULL AND u."deletedAt" IS NULL AND NOT EXISTS (
        SELECT 1 FROM public."GuardianLink" l WHERE l."teenUserId" = u.id AND l.state = 'active'
      ) THEN u.email END
  FROM taken JOIN public."User" u ON u.id = taken."userId";
$$;

CREATE FUNCTION app.forget_guardian_name() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  NEW."otherName" := NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guardian_notice_forget_name BEFORE UPDATE ON "GuardianNotice"
  FOR EACH ROW WHEN (NEW."otherUserId" IS NULL) EXECUTE FUNCTION app.forget_guardian_name();

REVOKE EXECUTE ON FUNCTION
  app.age_group(date, text),
  app.age_group_of(text),
  app.keep_birth_date_of_minor(),
  app.refuse_connection_of_minor(),
  app.add_guardian_notice(text, text, text),
  app.log_guardian(text, text, text, text),
  app.end_links_of_guardian(text, text),
  app.relate_grown_up(text, text, text),
  app.end_links_of_minor(),
  app.take_guardian_emails(integer),
  app.working_guardian_invite(text),
  app.set_guardian_invite(text, text),
  app.my_guardian_invite(),
  app.end_guardian_invite(),
  app.my_guardian_links(),
  app.see_guardian_notices(),
  app.preview_guardian_invite(text),
  app.confirm_guardian(text, text, text, text, text[], text[]),
  app.end_guardian_link(text, text),
  app.end_my_guardian_links(text),
  app.guardian_emergency_card(text, text, text[], text[]),
  app.finish_grown_up_links(integer, boolean, text),
  app.guardian_deleted(),
  app.forget_guardian_name()
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.set_guardian_invite(text, text),
  app.my_guardian_invite(),
  app.end_guardian_invite(),
  app.my_guardian_links(),
  app.see_guardian_notices(),
  app.preview_guardian_invite(text),
  app.confirm_guardian(text, text, text, text, text[], text[]),
  app.end_guardian_link(text, text),
  app.end_my_guardian_links(text),
  app.guardian_emergency_card(text, text, text[], text[])
TO familia_app;
GRANT EXECUTE ON FUNCTION
  app.finish_grown_up_links(integer, boolean, text),
  app.take_guardian_emails(integer)
TO familia_system;
