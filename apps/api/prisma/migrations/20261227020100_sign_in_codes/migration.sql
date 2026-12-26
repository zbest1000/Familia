-- Every sign-in counts the recent codes and wrong guesses for its address.
CREATE INDEX "AuthChallenge_email_createdAt_idx" ON "AuthChallenge"("email", "createdAt");
