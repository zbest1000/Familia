-- Email addresses are now trimmed and lower case everywhere. Change the ones
-- that exist, and refuse any others from now on, so that the unique index on
-- "User".email holds however an address is typed.
--
-- Two accounts may have addresses that differ only in case. Which one is right,
-- and what happens to the other's health records, is a decision for a person:
-- this stops before changing anything, and never merges.
--
-- "FamilyInvite" holds no email address. Safe to run again.
DO $$
DECLARE
  colliding text;
  accounts int;
BEGIN
  -- If row-level security ever applies to the owner too, fail instead of
  -- silently skipping the rows it hides.
  PERFORM set_config('row_security', 'off', true);
  -- No new accounts between the check and the constraint.
  LOCK TABLE "User", "AuthChallenge" IN ACCESS EXCLUSIVE MODE;

  -- IDs only: addresses do not belong in a deployment log.
  SELECT count(*), string_agg(id, ', ' ORDER BY email, id) INTO accounts, colliding
  FROM (
    SELECT id, lower(regexp_replace(email, '^\s+|\s+$', '', 'g')) AS email,
      count(*) OVER (PARTITION BY lower(regexp_replace(email, '^\s+|\s+$', '', 'g'))) AS sharing
    FROM "User" WHERE email IS NOT NULL
  ) u
  WHERE sharing > 1;
  IF accounts > 0 THEN
    RAISE EXCEPTION '% accounts would share an email address with another once case and spaces are ignored. Nothing was changed. Change or remove the address of all but one in each group, then migrate again. User IDs: %', accounts, colliding;
  END IF;

  UPDATE "User" SET email = lower(regexp_replace(email, '^\s+|\s+$', '', 'g'))
  WHERE email <> lower(regexp_replace(email, '^\s+|\s+$', '', 'g'));
  UPDATE "AuthChallenge" SET email = lower(regexp_replace(email, '^\s+|\s+$', '', 'g'))
  WHERE email <> lower(regexp_replace(email, '^\s+|\s+$', '', 'g'));

  ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_email_normalised";
  ALTER TABLE "User" ADD CONSTRAINT "User_email_normalised"
    CHECK (email = lower(email) AND email !~ '^\s|\s$');
  ALTER TABLE "AuthChallenge" DROP CONSTRAINT IF EXISTS "AuthChallenge_email_normalised";
  ALTER TABLE "AuthChallenge" ADD CONSTRAINT "AuthChallenge_email_normalised"
    CHECK (email = lower(email) AND email !~ '^\s|\s$');
END $$;
