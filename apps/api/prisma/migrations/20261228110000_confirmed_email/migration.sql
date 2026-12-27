-- A sign-up whose email is confirmed is an "AuthChallenge" with the purpose
-- 'signup_confirmed', and the hash of a cookie as its "codeHash".

-- Found by that hash.
CREATE INDEX "AuthChallenge_codeHash_idx" ON "AuthChallenge"("codeHash");

-- It is deleted once it is used, and when the person can't have an account, because then
-- nothing about them may stay. The emailed codes are never deleted: wrong guesses are
-- counted over all of them.
GRANT DELETE ON "AuthChallenge" TO familia_system;
CREATE POLICY auth_challenge_system_delete ON "AuthChallenge" FOR DELETE
  TO familia_system USING (purpose = 'signup_confirmed');
