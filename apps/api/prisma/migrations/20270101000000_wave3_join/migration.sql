-- Joins what was built side by side: a teen's guardian learns which kinds of records the teen
-- shares with them, by the teen's own choices for sharing in a family.
--
-- No function was replaced by two of those migrations. app.account_state() is the teen accounts'
-- one, and visit shares, reminders and sharing all ask it.

-- The kinds that my teen shares with me now, for the link with this ID. It decides nothing by
-- itself: app.sharing_between() does, as for everyone, so being the guardian gives no more. Empty
-- if they share nothing, have no family in common with me, one blocked the other, or if it is not
-- my teen any more.
CREATE FUNCTION app.my_teen_shares(
  link_id text, terms_versions text[], health_versions text[]
) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT coalesce(array_agg(s.kind ORDER BY s.kind), '{}')
  FROM public."GuardianLink" l
  CROSS JOIN LATERAL app.sharing_between(l."teenUserId", l."guardianUserId") s
  WHERE l.id = link_id AND l."guardianUserId" = app.current_user_id() AND l.state = 'active'
    AND app.age_group_of(l."teenUserId") = 'teen'
    AND app.age_group_of(l."guardianUserId") = 'adult'
    AND app.can_be_read(l."teenUserId", terms_versions, health_versions);
$$;

REVOKE EXECUTE ON FUNCTION app.my_teen_shares(text, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.my_teen_shares(text, text[], text[]) TO familia_app;
