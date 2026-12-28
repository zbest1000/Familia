-- What an account needs before it can be used: the person's birth date and country, and
-- their agreement to the terms and to keeping health data. Existing accounts get none of
-- it here, because nobody was asked. See apps/api/src/account/account-state.ts.

ALTER TABLE "User"
  ADD COLUMN "country" TEXT,
  -- Why the person can only sign in and out, or NULL. The birth date itself is not kept.
  ADD COLUMN "restrictedReason" TEXT,
  ADD CONSTRAINT "User_country_code" CHECK ("country" ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT "User_restricted_reason"
    CHECK ("restrictedReason" IN ('under_18', 'country_closed'));

-- One row for each time that someone agreed to a text. Agreeing again after withdrawing
-- adds a row, so the history stays.
CREATE TABLE "ConsentRecord" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMP(3),

  CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConsentRecord_kind" CHECK ("kind" IN ('terms', 'health_data', 'family_name_age'))
);
CREATE INDEX "ConsentRecord_userId_idx" ON "ConsentRecord"("userId");
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Read only: only the functions below write here, and nothing deletes. Sign-in reads
-- everyone's, because it checks each request before it is known what the person may do.
ALTER TABLE "ConsentRecord" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON "ConsentRecord" TO familia_app, familia_system;
CREATE POLICY consent_record_self ON "ConsentRecord" FOR SELECT TO familia_app
  USING ("userId" = app.current_user_id());
CREATE POLICY consent_record_system_select ON "ConsentRecord" FOR SELECT TO familia_system
  USING (true);

-- Both functions act for app.current_user_id(), and lock that person's row, so that
-- agreeing and withdrawing at the same moment happen one after the other. See
-- 20261227010000_rls_complete for how such functions are written.

-- Saves that I agree to this version now. False if I already do. Fails without a user.
CREATE FUNCTION app.accept_consent(consent_kind text, consent_version text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  PERFORM 1 FROM public."User" WHERE id = me FOR NO KEY UPDATE;
  INSERT INTO public."ConsentRecord" (id, "userId", kind, version, "acceptedAt")
  SELECT gen_random_uuid()::text, me, consent_kind, consent_version,
    timezone('UTC', clock_timestamp())
  WHERE NOT EXISTS (
    SELECT 1 FROM public."ConsentRecord" c
    WHERE c."userId" = me AND c.kind = consent_kind AND c.version = consent_version
      AND c."withdrawnAt" IS NULL
  );
  RETURN FOUND;
END;
$$;

-- Withdraws my agreement to every version of this kind. False if there was none.
CREATE FUNCTION app.withdraw_consent(consent_kind text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
BEGIN
  PERFORM 1 FROM public."User" WHERE id = me FOR NO KEY UPDATE;
  UPDATE public."ConsentRecord" c SET "withdrawnAt" = timezone('UTC', clock_timestamp())
  WHERE c."userId" = me AND c.kind = consent_kind AND c."withdrawnAt" IS NULL;
  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  app.accept_consent(text, text),
  app.withdraw_consent(text)
FROM PUBLIC;
-- Sign-up creates an account together with its first agreements, on the sign-in connection.
GRANT EXECUTE ON FUNCTION app.accept_consent(text, text) TO familia_app, familia_system;
GRANT EXECUTE ON FUNCTION app.withdraw_consent(text) TO familia_app;
