-- Audit entries used to say things about someone's health: the name and status of a
-- condition or medication, the kind of a document, the reason for an export, what was
-- measured, and that an alert was about a risk that runs in families. The app no longer
-- writes any of it. Remove it from the entries that exist.
--
-- Audit entries are otherwise never changed, and no role of the running system
-- may update them. This runs once, as the owner, and touches only what is listed here.
-- Safe to run again.
DO $$
BEGIN
  -- If row-level security ever applies to the owner too, fail instead of
  -- silently skipping the entries it hides.
  PERFORM set_config('row_security', 'off', true);

  -- "?" also matches a list or text value, which has no such key.
  UPDATE "AuditEntry" SET metadata = metadata - 'name'
  WHERE jsonb_typeof(metadata) = 'object' AND metadata ? 'name';

  UPDATE "AuditEntry" e SET metadata = e.metadata - removed.keys
  FROM (VALUES
    ('document.uploaded', ARRAY['kind']),
    ('document.downloaded', ARRAY['kind']),
    ('document.reviewed', ARRAY['kind']),
    ('export.generated', ARRAY['reason', 'counts']),
    ('record.created', ARRAY['metrics']),
    ('alert.created', ARRAY['type']),
    ('alert.previewed', ARRAY['type']),
    ('alert.approved', ARRAY['type']),
    ('alert.sent', ARRAY['type']),
    ('alert.delivered', ARRAY['variantKey', 'relationshipClass'])
  ) AS removed (event, keys)
  WHERE e."eventType" = removed.event
    AND jsonb_typeof(e.metadata) = 'object' AND e.metadata ?| removed.keys;

  -- The status, such as "in_remission". These are the words that the app uses now.
  UPDATE "AuditEntry" SET
    "fromState" = CASE WHEN "fromState" IS NOT NULL THEN 'saved' END,
    "toState" = CASE
      WHEN "toState" IS NULL THEN NULL
      WHEN "eventType" = 'record.soft_deleted' THEN 'removed'
      ELSE 'saved' END
  WHERE "eventType" IN ('record.created', 'record.updated', 'record.soft_deleted')
    AND jsonb_typeof(metadata) = 'object' AND metadata ->> 'kind' IN ('condition', 'medication');
END $$;
