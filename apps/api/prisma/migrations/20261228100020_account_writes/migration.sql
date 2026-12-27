-- The API asks, in each transaction that saves health or family data, whether the person's
-- account is ready: see UserDbService. The document worker does so already.
GRANT EXECUTE ON FUNCTION app.lock_my_account_if_ready(text[], text[]) TO familia_app;

-- A version is the day of the text. A second one on the same day ends in -2. The functions
-- take what the API gives them, so this keeps out everything else.
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_version"
  CHECK (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-[1-9][0-9]?)?$');

-- Restricts my account, for good: the first reason stays. True if this call did it.
CREATE FUNCTION app.restrict_my_account(reason text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF reason IS NULL THEN
    RAISE EXCEPTION 'a reason is required';
  END IF;
  UPDATE public."User"
  SET "restrictedReason" = reason, "updatedAt" = timezone('UTC', now())
  WHERE id = app.current_user_id() AND "restrictedReason" IS NULL;
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.restrict_my_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.restrict_my_account(text) TO familia_app;
