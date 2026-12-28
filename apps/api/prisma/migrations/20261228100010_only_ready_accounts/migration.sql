-- Whether an account is ready, for what does not go through the API's sign-in check: the
-- document worker, the sweep, and messages to other people.
--
-- Callers pass the versions of the legal texts that still count: countingVersions() in
-- @familia/copy, the only place that knows them.

-- The same as stateOf() in apps/api/src/account/account-state.ts, which says what the
-- states mean. Change both: account-state.test.ts compares them. NULL if nobody has this ID.
-- For the functions below; no role may run it.
CREATE FUNCTION app.account_state(person text, terms_versions text[], health_versions text[])
RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE
    WHEN u."restrictedReason" IS NOT NULL THEN 'restricted'
    WHEN u."dateOfBirth" IS NULL OR u.country IS NULL THEN 'needs_details'
    WHEN agreed.health_ever AND NOT agreed.health_open THEN 'consent_withdrawn'
    WHEN agreed.terms AND agreed.health THEN 'ready'
    ELSE 'needs_consent'
  END
  FROM public."User" u, LATERAL (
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

-- Whether my account is ready. It then stays so until this transaction ends: withdrawing
-- and restricting change the same row or lock it, so they wait. If one of them came first,
-- this waits for it. The second statement sees what was saved while the first one waited.
CREATE FUNCTION app.lock_my_account_if_ready(terms_versions text[], health_versions text[])
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  PERFORM 1 FROM public."User" WHERE id = me FOR SHARE;
  RETURN coalesce(app.account_state(me, terms_versions, health_versions) = 'ready', false);
END;
$$;

-- Who may get a message about an alert that I sent: the recipients whose accounts are ready,
-- and nobody if mine is not. For the queue only: the sender must not learn who is missing.
CREATE FUNCTION app.ready_recipients(alert_id text, terms_versions text[], health_versions text[])
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r."recipientUserId"
  FROM public."Alert" a JOIN public."AlertRecipient" r ON r."alertId" = a.id
  WHERE a.id = alert_id AND a."senderUserId" = app.current_user_id()
    AND app.account_state(a."senderUserId", terms_versions, health_versions) = 'ready'
    AND app.account_state(r."recipientUserId", terms_versions, health_versions) = 'ready';
$$;

-- ─── The sweep ────────────────────────────────────────────────────────
-- As in 20261227080000_document_sweep, but only for accounts that are ready. The document of
-- any other one waits, and uses no turn, until it is.
DROP FUNCTION app.waiting_documents(text, integer);
CREATE FUNCTION app.waiting_documents(
  after_id text, max_rows integer, terms_versions text[], health_versions text[]
)
RETURNS TABLE (id text, "userId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT d.id, d."userId" FROM public."VaultDocument" d
  WHERE d."extractionState" = 'ocr_pending' AND d.id > after_id
    AND app.waiting_since(d) < timezone('UTC', now()) - interval '10 minutes'
    AND app.account_state(d."userId", terms_versions, health_versions) = 'ready'
  ORDER BY d.id
  LIMIT max_rows;
$$;

DROP FUNCTION app.give_up_on_document(text, double precision);
CREATE FUNCTION app.give_up_on_document(
  document_id text, job_added_ms double precision, terms_versions text[], health_versions text[]
)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH given_up AS (
    UPDATE public."VaultDocument" d
    SET "extractionState" = 'extraction_unavailable', "updatedAt" = timezone('UTC', now())
    WHERE d.id = document_id AND d."extractionState" = 'ocr_pending'
      AND CASE WHEN job_added_ms IS NULL
        THEN d."requeueCount" >= 5
          AND app.waiting_since(d) < timezone('UTC', now()) - interval '10 minutes'
        ELSE to_timestamp(job_added_ms / 1000) < now() - interval '1 day'
      END
      AND app.account_state(d."userId", terms_versions, health_versions) = 'ready'
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM given_up);
$$;

REVOKE EXECUTE ON FUNCTION
  app.account_state(text, text[], text[]),
  app.lock_my_account_if_ready(text[], text[]),
  app.ready_recipients(text, text[], text[]),
  app.waiting_documents(text, integer, text[], text[]),
  app.give_up_on_document(text, double precision, text[], text[])
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.lock_my_account_if_ready(text[], text[]) TO familia_worker;
GRANT EXECUTE ON FUNCTION app.ready_recipients(text, text[], text[]) TO familia_app;
GRANT EXECUTE ON FUNCTION
  app.waiting_documents(text, integer, text[], text[]),
  app.give_up_on_document(text, double precision, text[], text[])
TO familia_system;
