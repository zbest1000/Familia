-- Deleting an account, which people can ask support for. The operator runs it by hand as the
-- owner of the tables: see "Deleting an account" in deploy/k8s/README.md. The app has no way
-- to do it, and none of its database roles may.

-- Rather fail, and be tried again, than wait while everyone else waits behind this.
SET LOCAL lock_timeout = '5s';

-- ─── A person's own profile goes with them ────────────────────────────
-- The foreign key only takes the owner off a profile, which is right for one that someone else
-- also looks after. For a person's own it would leave their health answers and the illnesses
-- of their relatives behind, with nobody to see or delete them.

CREATE FUNCTION app.delete_own_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  DELETE FROM public."Profile" WHERE "ownerUserId" = OLD.id AND kind = 'self';
  RETURN OLD;
END;
$$;
CREATE TRIGGER user_delete_own_profile BEFORE DELETE ON "User"
  FOR EACH ROW EXECUTE FUNCTION app.delete_own_profile();

-- ─── Closed families without a creator ────────────────────────────────
-- A closed family stays for the others who were in it: only its rows say that they were once in
-- one together, which they need to block each other. So it can lose its creator, but an open or
-- proposed one can't: someone has to manage it.

ALTER TABLE "Family" ALTER COLUMN "creatorUserId" DROP NOT NULL;
ALTER TABLE "Family" ADD CONSTRAINT "Family_creator_check"
  CHECK ("creatorUserId" IS NOT NULL OR "state" = 'closed');

-- ─── The deletion ─────────────────────────────────────────────────────

-- Deletes an account and all that belongs to it, in one transaction. Both the ID and the email
-- address must fit, so that a slip deletes nobody. Returns the number of their stored files. The
-- API's sweep deletes those within minutes, and tries again if it can't: until then their
-- names are in "PendingUpload".
--
-- Their families go on without them by the usual rules: see app.leave_all_families(). What stays
-- on purpose is in the README. Locks are taken in the order that apps/api/README.md gives.
CREATE FUNCTION app.delete_account(person text, address text) RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me_before text := current_setting('app.current_user_id', true);
  profiles text[];
  files integer;
BEGIN
  -- Not FOR UPDATE yet: whoever lets them into a family at this moment has to finish first.
  PERFORM 1 FROM public."User" WHERE id = person AND email = address FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no account has this ID and this email address';
  END IF;

  -- That function works for whoever is signed in.
  PERFORM set_config('app.current_user_id', person, true);
  PERFORM app.leave_all_families();
  PERFORM set_config('app.current_user_id', coalesce(me_before, ''), true);

  -- Closed families that they created. Nobody sees the name any more, and it can be theirs.
  DELETE FROM public."Family" f
  WHERE f."creatorUserId" = person AND f.state = 'closed'
    AND NOT EXISTS (SELECT 1 FROM public."FamilyMember" m
      WHERE m."familyId" = f.id AND m."userId" <> person)
    AND NOT EXISTS (SELECT 1 FROM public."FamilyJoinRequest" r
      WHERE r."familyId" = f.id AND r."userId" <> person)
    AND NOT EXISTS (SELECT 1 FROM public."Notice" n
      WHERE n."familyId" = f.id AND n."userId" <> person);
  UPDATE public."Family" SET "creatorUserId" = NULL, name = 'Family'
  WHERE "creatorUserId" = person AND state = 'closed';

  -- What others said about them, if any is left. A private note is its author's, and only
  -- forgets who it was about.
  DELETE FROM public."FamilyRelationship" WHERE "relatedUserId" = person;
  UPDATE public."FamilyInvite" SET "endedForUserIds" = array_remove("endedForUserIds", person)
  WHERE person = ANY ("endedForUserIds");

  -- Their own profile, and any other of theirs that nobody else looks after too.
  profiles := ARRAY(
    SELECT p.id FROM public."Profile" p
    WHERE p."ownerUserId" = person AND (p.kind = 'self' OR NOT EXISTS (
      SELECT 1 FROM public."ProfileCoManager" c
      WHERE c."profileId" = p.id AND c."userId" <> person AND c.status = 'active'
    ))
  );

  -- As if each had been left over from an upload two days ago: then the sweep deletes the file.
  INSERT INTO public."PendingUpload" ("storageKey", "userId", "createdAt")
  SELECT DISTINCT d."storageKey", person, timezone('UTC', now()) - interval '2 days'
  FROM public."VaultDocument" d WHERE d."userId" = person OR d."profileId" = ANY (profiles)
  ON CONFLICT ("storageKey") DO UPDATE SET "createdAt" = EXCLUDED."createdAt";
  GET DIAGNOSTICS files = ROW_COUNT;

  DELETE FROM public."Profile" WHERE id = ANY (profiles);
  -- Emailed codes have an address and no account.
  DELETE FROM public."AuthChallenge" WHERE email = address;
  -- The rest goes with the account.
  DELETE FROM public."User" WHERE id = person;
  RETURN files;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  app.delete_own_profile(),
  app.delete_account(text, text)
FROM PUBLIC;
