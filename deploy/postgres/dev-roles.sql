-- LOCAL DEVELOPMENT ONLY. Login users for the URLs in apps/api/.env.example.
--
-- docker-compose runs this once, when it creates the Postgres volume. For a
-- volume that already exists, run it by hand (safe to repeat):
--   docker compose exec postgres \
--     psql -U familia -d familia_dev -f /docker-entrypoint-initdb.d/zz-dev-roles.sql
--
-- The group roles get their access from the 20261227000000_roles migration.

SELECT format('CREATE ROLE %I NOLOGIN', name)
FROM unnest(ARRAY['familia_app', 'familia_system', 'familia_worker']) AS name
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name)
\gexec

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L IN ROLE %I', name || '_dev', 'familia', name)
FROM unnest(ARRAY['familia_app', 'familia_system', 'familia_worker']) AS name
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name || '_dev')
\gexec
