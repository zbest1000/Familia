-- Audit entries used to hold the name of the condition or medication they were
-- about. The app no longer writes it. Remove it from the entries that exist.
--
-- Audit entries are otherwise never changed, and no role of the running system
-- may update them. This runs once, as the owner, and touches only that key.
-- Safe to run again.
DO $$
BEGIN
  -- If row-level security ever applies to the owner too, fail instead of
  -- silently skipping the entries it hides.
  PERFORM set_config('row_security', 'off', true);

  -- "?" also matches a list or text value, which has no such key.
  UPDATE "AuditEntry" SET metadata = metadata - 'name'
  WHERE jsonb_typeof(metadata) = 'object' AND metadata ? 'name';
END $$;
