-- Requests per address in the last hour are counted for every sign-in.
CREATE INDEX "AuthChallenge_createdAt_idx" ON "AuthChallenge"("createdAt");
