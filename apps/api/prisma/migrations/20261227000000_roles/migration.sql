-- Restricted database roles.
--
-- Three group roles hold every privilege the running system has. None can log
-- in, bypass row-level security or own anything. Each environment creates its
-- own login users, with their own passwords, as members of one group:
--
--   familia_app     DATABASE_URL            requests from a signed-in user
--   familia_system  SYSTEM_DATABASE_URL     sign-in, before a user is known
--   familia_worker  WORKER_DATABASE_URL     document text extraction
--   (owner)         MIGRATION_DATABASE_URL  migrations only, never the app
--
-- Row-level security decides which rows a role sees; these grants decide which
-- tables it can touch at all.
--
-- CONVENTION FOR LATER MIGRATIONS. There are deliberately no ALTER DEFAULT
-- PRIVILEGES here: a new table is closed to all three roles. A migration that
-- creates a table must, in the same file:
--   1. GRANT each role exactly the access it needs (nothing on ALL TABLES);
--   2. ENABLE ROW LEVEL SECURITY and add its policies;
--   3. add the table to the access list in tests/roles.test.ts, which fails
--      for any table it does not know or that lacks row-level security. A
--      forgotten step is therefore a failed test, not a surprise in production.
-- The same goes for sequences, if a table ever uses one.
--
-- Safe to run again, and safe on a server where the roles already exist: roles
-- belong to the whole Postgres server, not to one database.

-- Roles are shared by every database on the server, so another database's
-- migration can create one between a check and a CREATE. Prisma's migration
-- lock covers one database only. Create first, and accept "already there".
DO $$
DECLARE
  role_name text;
  unsafe text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['familia_app', 'familia_system', 'familia_worker'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      BEGIN
        EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
      EXCEPTION WHEN duplicate_object OR unique_violation THEN
        NULL;
      END;
    END IF;
  END LOOP;

  -- A role that already existed may have more power than it should, either
  -- itself or through another role it belongs to. Stop rather than grant health
  -- data to it.
  SELECT string_agg(rolname, ', ') INTO unsafe
  FROM pg_roles
  WHERE rolname IN ('familia_app', 'familia_system', 'familia_worker')
    AND (
      rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
      OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = pg_roles.oid)
    );
  IF unsafe IS NOT NULL THEN
    RAISE EXCEPTION 'existing role(s) % must be NOLOGIN, with no special attributes and no memberships', unsafe;
  END IF;
END $$;

-- Before Postgres 15 everyone could create, and so own, tables in "public".
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- "app" holds app.current_user_id(), which the row-level security policies use.
GRANT USAGE ON SCHEMA public, app TO familia_app, familia_system, familia_worker;

-- ─── familia_app: user data ───────────────────────────────────────────
-- Nothing on "AuthChallenge" (sign-in codes), "Session" or "_prisma_migrations":
-- only sign-in uses those.
-- No DELETE on "User": it would cascade to the user's audit entries, which no
-- role may remove.
GRANT SELECT, INSERT, UPDATE ON "User" TO familia_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "Profile",
  "ProfileCoManager",
  "FamilyRelationship",
  "FamilyInvite",
  "ConsentGrant",
  "Alert",
  "AlertRecipient",
  "Condition",
  "Medication",
  "Allergy",
  "Immunization",
  "Encounter",
  "CheckIn",
  "WearableSample",
  "VaultDocument",
  "StagedExtraction"
TO familia_app;

-- ─── familia_system: sign-up, sign-in and sessions ────────────────────
-- No DELETE on "User" or "Profile": it would cascade to a user's health data.
GRANT SELECT, INSERT, UPDATE ON "User", "Profile" TO familia_system;
-- No DELETE on the rest: sessions are revoked and sign-in codes marked used.
GRANT SELECT, INSERT, UPDATE ON "Session", "AuthChallenge" TO familia_system;

-- ─── familia_worker: text extraction ──────────────────────────────────
-- Reads a document, stages what it found, marks the document. It never
-- creates or removes documents.
GRANT SELECT, UPDATE ON "VaultDocument" TO familia_worker;
GRANT SELECT, INSERT, UPDATE ON "StagedExtraction" TO familia_worker;

-- ─── Audit trail: add and read, never change ──────────────────────────
GRANT SELECT, INSERT ON "AuditEntry" TO familia_app, familia_system;
