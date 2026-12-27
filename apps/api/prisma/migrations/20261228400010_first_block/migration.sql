-- Of two people who blocked each other, only the one who did it first is warned about the
-- other. Otherwise someone who is blocked could block back, and learn from the warning that
-- the other is still there and only hidden.

-- The order in which blocks were saved. Not "createdAt": that is when the transaction
-- started, and two can start at the same moment. app.block_person() takes the lock on the two
-- people before it saves, so this says who was first.
ALTER TABLE "PersonBlock" ADD COLUMN "position" BIGSERIAL NOT NULL;

-- Whether this person blocked the other, and was not blocked by them before that. Only for
-- the functions below: nobody may learn the answer.
CREATE FUNCTION app.blocked_first(blocker text, blocked text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."PersonBlock" b
    WHERE b."blockerId" = blocker AND b."blockedId" = blocked
      AND NOT EXISTS (
        SELECT 1 FROM public."PersonBlock" earlier
        WHERE earlier."blockerId" = blocked AND earlier."blockedId" = blocker
          AND earlier."position" < b."position"
      )
  );
$$;

-- As before, but false for a member, who could otherwise look for someone hidden from them,
-- and nothing about people who blocked me before I blocked them.
CREATE OR REPLACE FUNCTION app.blocked_in(token_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.working_link(token_hash) link
    JOIN public."PersonBlock" b ON b."blockerId" = app.current_user_id()
    WHERE app.is_family_member(link.family_id, b."blockedId")
      AND NOT app.is_family_member(link.family_id, b."blockerId")
      AND app.blocked_first(b."blockerId", b."blockedId")
  );
$$;

-- As before, but only the first of two is told that the other joined. That the other manages
-- the family now is for both: they see the name of whoever manages it in any case.
CREATE OR REPLACE FUNCTION app.warn_blockers(
  person text, about text, family_id text, but_not text
)
RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.add_notice(b."blockerId", about, family_id)
  FROM public."PersonBlock" b
  WHERE b."blockedId" = person AND b."blockerId" IS DISTINCT FROM but_not
    AND app.is_family_member(family_id, b."blockerId")
    AND (about = 'blocked_person_creator' OR app.blocked_first(b."blockerId", person));
$$;

-- As before, but not an alert from someone I had muted: I never got it, and the sender would
-- see that I acknowledged it.
CREATE OR REPLACE FUNCTION app.acknowledge_alert(alert_id text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  previous public."AlertRecipient";
BEGIN
  SELECT * INTO previous FROM public."AlertRecipient"
  WHERE "alertId" = alert_id AND "recipientUserId" = app.current_user_id() AND NOT muted
  LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public."AlertRecipient"
  SET state = 'acknowledged',
    "acknowledgedAt" = timezone('UTC', now()),
    "openedAt" = coalesce("openedAt", timezone('UTC', now()))
  WHERE id = previous.id;
  RETURN previous.state;
END;
$$;

REVOKE EXECUTE ON FUNCTION app.blocked_first(text, text) FROM PUBLIC;
