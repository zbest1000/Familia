-- Families are now the only way to be connected. Two people whom an invite connected get a
-- proposed family of two, which opens once both agree to show their name and age. The
-- invites end, and so does everything that made or answered them.
--
-- Two people were connected if each has a row about the other in "FamilyRelationship". Those
-- rows stay, as what people in a family say about each other. Every other row moves to a table
-- of its own, "PrivateNote", as only whoever wrote it may ever see it.
--
-- The API from before this cannot work with it: stop that first. It runs as one transaction,
-- so a failure leaves everything as it was, and it can run again after one.

-- Rather fail, and be tried again, than wait while everyone else waits behind this.
SET LOCAL lock_timeout = '5s';

-- Nobody can connect or part until this is done.
LOCK TABLE "FamilyInvite", "FamilyRelationship" IN SHARE ROW EXCLUSIVE MODE;

-- ─── Invites ──────────────────────────────────────────────────────────
-- The table stays until a later release drops it. The app has no more business there.

UPDATE "FamilyInvite" SET state = 'expired'
WHERE state IN ('created', 'pending', 'consumed_pending_acceptance');

-- ─── Connections ──────────────────────────────────────────────────────

-- Not for two people who are in one family already, or have a proposal; nor if one blocked
-- the other, or can never use their account again. Then what they said becomes private notes.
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
    WHERE u.id IN (pair.one, pair.other)
      AND (u."restrictedReason" IS NOT NULL OR u."deletedAt" IS NOT NULL)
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
-- about blood. Whoever turned off alerts in one row keeps them off. Nothing else of the older
-- rows is lost.
CREATE TEMPORARY TABLE answer ON COMMIT DROP AS
SELECT (array_agg(r.id ORDER BY r.type IS NULL, r."updatedAt" DESC, r.id))[1] AS kept,
  array_agg(r.id) AS ids,
  bool_and(r."biologicalLink") AS blood,
  bool_or(r."doNotAlert") AS muted,
  string_agg(r.notes, E'\n' ORDER BY r."createdAt", r.id) AS notes,
  bool_or(r.deceased) AS deceased,
  (array_agg(r."deceasedAt" ORDER BY r."deceasedAt" IS NULL, r."updatedAt" DESC, r.id))[1]
    AS deceased_at,
  (array_agg(r."relatedProfileGhostId"
    ORDER BY r."relatedProfileGhostId" IS NULL, r."updatedAt" DESC, r.id))[1] AS ghost,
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
  "doNotAlert" = answer.muted, notes = answer.notes, "createdAt" = answer.since,
  deceased = answer.deceased, "deceasedAt" = answer.deceased_at,
  "relatedProfileGhostId" = answer.ghost
FROM answer WHERE r.id = answer.kept;

-- ─── Private notes ────────────────────────────────────────────────────
-- What someone once said about a person who never said anything about them, or about someone
-- whom they are not connected with any more. Not in "FamilyRelationship": if the two ever share
-- a family, that table tells the other person the type, decides about alerts, and is emptied
-- when one of them leaves. So no function may read this table, and only its author can.

CREATE TABLE IF NOT EXISTS "PrivateNote" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  -- Only for going back to the release before. The app never tells the author who it was, as
  -- today's name would let them follow someone who has gone.
  "relatedUserId" TEXT,
  "relatedProfileGhostId" TEXT,
  "type" TEXT NOT NULL,
  "biologicalLink" BOOLEAN,
  "doNotAlert" BOOLEAN NOT NULL DEFAULT false,
  "deceased" BOOLEAN NOT NULL DEFAULT false,
  "deceasedAt" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PrivateNote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PrivateNote_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PrivateNote_relatedUserId_fkey"
    FOREIGN KEY ("relatedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "PrivateNote_userId_idx" ON "PrivateNote"("userId");
CREATE INDEX IF NOT EXISTS "PrivateNote_relatedUserId_idx" ON "PrivateNote"("relatedUserId");

ALTER TABLE "PrivateNote" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON "PrivateNote" TO familia_app;
DROP POLICY IF EXISTS private_note_author_select ON "PrivateNote";
CREATE POLICY private_note_author_select ON "PrivateNote" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id());
DROP POLICY IF EXISTS private_note_author_delete ON "PrivateNote";
CREATE POLICY private_note_author_delete ON "PrivateNote" FOR DELETE TO familia_app
  USING ("userId" = app.current_user_id());

-- Every row but those of two people who each have one about the other, and a family that is
-- open or proposed. One-sided rows of people in one family too: they are from before it. A row
-- without a type only turns off alerts, which nobody could do outside a family.
INSERT INTO "PrivateNote" (
  id, "userId", "relatedUserId", "relatedProfileGhostId", type, "biologicalLink", "doNotAlert",
  deceased, "deceasedAt", notes, "createdAt"
)
SELECT r.id, r."userId", r."relatedUserId", r."relatedProfileGhostId", r.type,
  r."biologicalLink", r."doNotAlert", r.deceased, r."deceasedAt", r.notes, r."createdAt"
FROM "FamilyRelationship" r
WHERE r.type IS NOT NULL AND (
  r."userId" <> r."relatedUserId"
  AND EXISTS (
    SELECT 1 FROM "FamilyRelationship" back
    WHERE back."userId" = r."relatedUserId" AND back."relatedUserId" = r."userId"
  )
  AND EXISTS (
    SELECT 1 FROM "Family" f
    JOIN "FamilyMember" a ON a."familyId" = f.id AND a."userId" = r."userId"
    JOIN "FamilyMember" b ON b."familyId" = f.id AND b."userId" = r."relatedUserId"
    WHERE f.state <> 'closed' AND a.state <> 'ended' AND b.state <> 'ended'
  )
) IS NOT TRUE;
DELETE FROM "FamilyRelationship" r USING "PrivateNote" n WHERE r.id = n.id;

-- ─── Proposed families ────────────────────────────────────────────────
-- A member of a proposed family is 'proposed' until they agree and 'member' from then on, but
-- "joinedAt" stays NULL until the family opens. Every function that counts, lists or connects
-- members looks at open families only, so nothing comes of having agreed alone.

-- When they agreed, in a family that has not opened.
ALTER TABLE "FamilyMember" ADD COLUMN IF NOT EXISTS "agreedAt" TIMESTAMP(3);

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

-- Whether this person agreed to a proposed family, and still agrees to all the texts that they
-- agreed to then. If one of them has a newer version that asks again, they have to agree to the
-- family again as well, also after they agreed to the newer text elsewhere. So this changes
-- only by what they do and by our texts, and never tells what the other person did.
CREATE OR REPLACE FUNCTION app.still_agrees(
  member public."FamilyMember",
  terms_versions text[], health_versions text[], name_age_versions text[]
) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT member.state = 'member' AND (
    SELECT count(DISTINCT c.kind) = 3 FROM public."ConsentRecord" c
    WHERE c."userId" = member."userId" AND c."withdrawnAt" IS NULL
      AND c."acceptedAt" <= member."agreedAt"
      AND c.version = ANY (CASE c.kind
        WHEN 'terms' THEN terms_versions
        WHEN 'health_data' THEN health_versions
        WHEN 'family_name_age' THEN name_age_versions
      END)
  );
$$;

-- Someone who gets into their tenth family cannot join another, so what they agreed to before
-- is over at that moment, and they can agree again once they have left one. Not later, when the
-- other person agrees: they could tell from it that this happened. Whoever puts someone into a
-- family holds app.lock_person() for them.
CREATE OR REPLACE FUNCTION app.forget_agreements() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF app.count_families(NEW."userId") >= 10 THEN
    UPDATE public."FamilyMember" SET state = 'proposed', "agreedAt" = NULL
    WHERE "userId" = NEW."userId" AND state = 'member' AND "joinedAt" IS NULL;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS family_member_forget_agreements ON "FamilyMember";
CREATE TRIGGER family_member_forget_agreements
  AFTER INSERT OR UPDATE OF state, "joinedAt" ON "FamilyMember"
  FOR EACH ROW WHEN (NEW.state = 'member' AND NEW."joinedAt" IS NOT NULL)
  EXECUTE FUNCTION app.forget_agreements();

-- The families that I can agree to, with the other person's name, as we saw each other's
-- before. No age, and not whether they agreed: that shows when the family opens.
CREATE OR REPLACE FUNCTION app.my_proposed_families(
  terms_versions text[], health_versions text[], name_age_versions text[]
)
RETURNS TABLE (
  id text, name text, "userId" text, "firstName" text, "lastName" text, "iAgreed" boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT f.id, f.name, u.id, u."firstName", u."lastName",
    app.still_agrees(mine, terms_versions, health_versions, name_age_versions)
  FROM public."FamilyMember" mine
  JOIN public."Family" f ON f.id = mine."familyId"
  JOIN public."User" u ON u.id = app.proposed_with(f.id)
  WHERE mine."userId" = app.current_user_id() AND mine.state <> 'ended' AND f.state = 'proposed'
  ORDER BY u."firstName", u."lastName", f.id;
$$;

-- Agrees to a proposed family. The caller has checked that my account is ready, and saves my
-- agreement to show my name and age in the same transaction. Returns what became of it:
--   'open'     Both agreed, and we are connected.
--   'waiting'  The other person has yet to agree. Also if they did, but no longer count as
--              having agreed: see app.still_agrees(). I am not told that.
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
  theirs public."FamilyMember";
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
  utc_now := timezone('UTC', clock_timestamp());
  UPDATE public."FamilyMember" SET state = 'member', "agreedAt" = utc_now
  WHERE "familyId" = family_id AND "userId" = me;

  SELECT * INTO theirs FROM public."FamilyMember" m
  WHERE m."familyId" = family_id AND m."userId" = other;
  IF NOT app.still_agrees(theirs, terms_versions, health_versions, name_age_versions)
    OR app.count_families(other) >= 10
    OR app.account_state(other, terms_versions, health_versions) IS DISTINCT FROM 'ready' THEN
    RETURN 'waiting';
  END IF;

  -- In this order, so that app.forget_agreements() counts this family too.
  UPDATE public."Family" SET state = 'open' WHERE id = family_id;
  UPDATE public."FamilyMember" SET "joinedAt" = utc_now, "agreedAt" = NULL
  WHERE "familyId" = family_id;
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

-- The proposed families of me and this person: one, unless something went wrong.
CREATE OR REPLACE FUNCTION app.proposals_with(user_id text) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT ARRAY(
    SELECT m."familyId" FROM public."FamilyMember" m
    WHERE m."userId" = app.current_user_id() AND app.proposed_with(m."familyId") = user_id
  );
$$;

-- As before, and also for someone whom an old invite had connected me with: the two of us have
-- a proposed family, or had one that never opened. Only those have members without "joinedAt".
-- The block ends the proposed family, and keeps the name that I see there.
--
-- It also ends all sharing between us, for good and in both directions. The log says of it what
-- it says when someone leaves, and there is nothing left to end, or to notice, when one of us
-- leaves later.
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
  proposed := app.proposals_with(user_id);
  PERFORM app.lock_families(proposed);
  -- An alert between us that is being saved at this moment comes first.
  PERFORM app.lock_two_people(me, user_id);
  INSERT INTO public."PersonBlock" (
    "blockerId", "blockedId", "firstName", "lastName", "createdAt"
  )
  SELECT me, user_id, seen."firstName", seen."lastName", timezone('UTC', now())
  FROM (SELECT) always LEFT JOIN (
    -- Today's name only while I can see it somewhere, or else the one that they left with.
    SELECT p."firstName", p."lastName", p.state = 'member' AS today, p."joinedAt"
    FROM public."FamilyMember" mine CROSS JOIN LATERAL app.family_people(mine."familyId") p
    WHERE mine."userId" = me AND mine.state = 'member' AND p."userId" = block_person.user_id
    UNION ALL
    SELECT u."firstName", u."lastName", true, NULL FROM public."User" u
    WHERE u.id = block_person.user_id AND app.proposals_with(u.id) <> '{}'
    ORDER BY today DESC, "joinedAt" DESC NULLS LAST
    LIMIT 1
  ) seen ON true
  ON CONFLICT DO NOTHING;
  PERFORM app.revoke_between(me, user_id);

  -- Again, as one may have opened or ended while this waited.
  proposed := app.proposals_with(user_id);
  IF proposed <> '{}' THEN
    PERFORM app.end_family(id) FROM unnest(proposed) id;
    PERFORM app.end_connections(ARRAY[me], ARRAY[user_id]);
  END IF;
  RETURN true;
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
  app.proposed_with(text),
  app.still_agrees(public."FamilyMember", text[], text[], text[]),
  app.forget_agreements(),
  app.proposals_with(text),
  app.my_proposed_families(text[], text[], text[]),
  app.agree_to_family(text, text[], text[], text[]),
  app.decline_proposed_family(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.my_proposed_families(text[], text[], text[]),
  app.agree_to_family(text, text[], text[], text[]),
  app.decline_proposed_family(text)
TO familia_app;
