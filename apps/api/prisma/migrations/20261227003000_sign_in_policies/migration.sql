-- Row-level security for sign-up and sign-in.
--
-- The policies in 20260427030000_rls_per_user show a role only the rows of
-- app.current_user_id(). Sign-in runs before a user is known, so without these
-- it sees no accounts and no sessions. Which of the tables and verbs below
-- familia_system can use at all is decided by the grants in 20261227000000_roles.
--
-- familia_worker needs no policy here: the text-extraction worker sets
-- app.current_user_id to the document's owner, so the per-user policies on
-- "VaultDocument" and "StagedExtraction" let it reach that owner's documents
-- and no others.

-- Sign-in codes. No user ID exists yet, and no other role has any access.
ALTER TABLE "AuthChallenge" ENABLE ROW LEVEL SECURITY;
CREATE POLICY auth_challenge_system_select ON "AuthChallenge" FOR SELECT
  TO familia_system USING (true);
CREATE POLICY auth_challenge_system_insert ON "AuthChallenge" FOR INSERT
  TO familia_system WITH CHECK (true);
CREATE POLICY auth_challenge_system_update ON "AuthChallenge" FOR UPDATE
  TO familia_system USING (true) WITH CHECK (true);

-- Created at sign-in, looked up by token or ID, replaced and revoked. Never deleted.
CREATE POLICY session_system_select ON "Session" FOR SELECT
  TO familia_system USING (true);
CREATE POLICY session_system_insert ON "Session" FOR INSERT
  TO familia_system WITH CHECK (true);
CREATE POLICY session_system_update ON "Session" FOR UPDATE
  TO familia_system USING (true) WITH CHECK (true);

-- Looked up by email, and created at sign-up. Not changed.
CREATE POLICY user_system_select ON "User" FOR SELECT
  TO familia_system USING (true);
CREATE POLICY user_system_insert ON "User" FOR INSERT
  TO familia_system WITH CHECK (true);

-- The user's own profile is created with the account. Never read or changed.
CREATE POLICY profile_system_insert ON "Profile" FOR INSERT
  TO familia_system WITH CHECK (true);
