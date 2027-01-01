-- For the API's regular sweep (apps/api/src/sweep): deletes the rows of "LateAction" that are older
-- than 30 days, also of someone who no longer uses a watch or Siri. Until now they went only when
-- the same person sent another one. A device sends nothing that is older than 7 days, so no late
-- copy needs them. How long is decided here, so that no caller can delete one earlier.

-- Returns how many it deleted. Several servers can do this at once: each skips the rows that
-- another one is deleting, or that an action is using.
CREATE FUNCTION app.delete_old_late_actions(max_rows integer) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  WITH old AS MATERIALIZED (
    SELECT a."userId", a.id FROM public."LateAction" a
    WHERE a."receivedAt" < timezone('UTC', now()) - interval '30 days'
    LIMIT max_rows
    FOR UPDATE SKIP LOCKED
  ), deleted AS (
    DELETE FROM public."LateAction" a USING old
    WHERE a."userId" = old."userId" AND a.id = old.id RETURNING 1
  )
  SELECT count(*)::int FROM deleted;
$$;

REVOKE EXECUTE ON FUNCTION app.delete_old_late_actions(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.delete_old_late_actions(integer) TO familia_system;

-- Of everyone: the key begins with the person.
CREATE INDEX "LateAction_receivedAt_idx" ON "LateAction"("receivedAt");
