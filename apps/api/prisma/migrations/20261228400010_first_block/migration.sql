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

-- As before, but nothing about people who blocked this person first.
CREATE OR REPLACE FUNCTION app.blocked_someone_in(family_id text, person text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT NOT app.is_family_member(family_id, person) AND EXISTS (
    SELECT 1 FROM public."PersonBlock" b
    WHERE b."blockerId" = person AND app.is_family_member(family_id, b."blockedId")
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

-- Once there is a block between the two, the sender learns nothing new of the recipient. What
-- they did before that stays, as it would give the block away if it went.
--
-- As before, but not an alert from someone I had muted: I never got it, and the sender would
-- see that I acknowledged it. With a block between us, only I see that I have read it, also
-- after the block is undone. The first time counts: a later one would move it for the sender.
CREATE OR REPLACE FUNCTION app.acknowledge_alert(alert_id text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  utc_now timestamp := timezone('UTC', now());
  sender text;
  previous public."AlertRecipient";
BEGIN
  SELECT a."senderUserId" INTO sender
  FROM public."AlertRecipient" r JOIN public."Alert" a ON a.id = r."alertId"
  WHERE r."alertId" = alert_id AND r."recipientUserId" = me AND NOT r.muted;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- A block that is being saved at this moment comes first, or waits for this.
  PERFORM app.lock_two_people(me, sender);
  SELECT * INTO previous FROM public."AlertRecipient"
  WHERE "alertId" = alert_id AND "recipientUserId" = me AND NOT muted
  LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF previous."acknowledgedAt" IS NOT NULL OR previous."readUnseenAt" IS NOT NULL THEN
    RETURN 'acknowledged';
  END IF;
  IF app.has_block_between(me, sender) THEN
    UPDATE public."AlertRecipient" SET "readUnseenAt" = utc_now WHERE id = previous.id;
  ELSE
    UPDATE public."AlertRecipient"
    SET state = 'acknowledged', "acknowledgedAt" = utc_now,
      "openedAt" = coalesce("openedAt", utc_now)
    WHERE id = previous.id;
  END IF;
  RETURN previous.state;
END;
$$;

REVOKE EXECUTE ON FUNCTION app.blocked_first(text, text) FROM PUBLIC;
