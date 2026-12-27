-- For the API's regular sweep (apps/api/src/sweep): deletes the rows of "AuthChallenge" that
-- nothing needs any more, because they hold email and client addresses, also of people who
-- have no account. The limits on guesses and emails count these rows, so each stays as long
-- as the longest limit that counts it. How long is decided here, so that no caller can
-- delete one earlier.
--
-- The API's clock sets "createdAt" and this is the database's, so each time is a little
-- longer than the limit. Keep it longer if you change one of these:
--   emailed codes: EMAIL_GUESSES_COUNT_FOR_MS in otp.service.ts, 24 hours and 10 minutes
--   the others: APP_GUESSES_COUNT_FOR_MS in totp.service.ts, 7 days
-- No limit counts a confirmed email.

-- Returns how many it deleted. Several servers can do this at once: each skips the rows that
-- another one is deleting, or that a sign-in is using.
CREATE FUNCTION app.delete_old_codes(max_rows integer) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH old AS MATERIALIZED (
    SELECT c.id FROM public."AuthChallenge" c
    WHERE CASE
      WHEN c.purpose = 'signup_confirmed' THEN c."expiresAt" <= timezone('UTC', now())
      WHEN c.purpose IN ('signup', 'signin', 'fresh')
        THEN c."createdAt" < timezone('UTC', now()) - interval '25 hours'
      ELSE c."createdAt" < timezone('UTC', now()) - interval '8 days'
    END
    LIMIT max_rows
    FOR UPDATE SKIP LOCKED
  ), deleted AS (
    DELETE FROM public."AuthChallenge" c USING old WHERE c.id = old.id RETURNING 1
  )
  SELECT count(*)::int FROM deleted;
$$;

REVOKE EXECUTE ON FUNCTION app.delete_old_codes(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.delete_old_codes(integer) TO familia_system;
