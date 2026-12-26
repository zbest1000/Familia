# @familia/api

The FAMILIA backend API. NestJS + Prisma + Postgres + Redis + BullMQ.

## Sprint-0 status

- Health endpoints (`/health/live`, `/health/ready`, `/health/startup`)
- Auth controller stub (`POST /auth/signup/start`) — full sign-up flow lands in Sprint 1
- Users controller stub (`GET /users/me` reads `X-User-Id` until auth lands)
- Modules: Auth, Users, Family, Consent, HealthRecords, Audit (most are placeholders that import the engine + state machines)
- Schema lives at `prisma/schema.prisma`
- Audit writer wired against an `audit_entries` Postgres table

## Database access

- A signed-in user: `UserDbService.run(userId, (tx) => …)`. It is the only way to query. Row-level security limits each query to that user's rows, and no user means no rows.
- Before a user is known (`auth/`) and the readiness check (`health/`): `SystemDbService`. ESLint and Nest modules keep it out of the rest of the API.
- The API does not start if either database user is a superuser, can bypass row-level security or owns a table, itself or through a role it belongs to.
- Pass `tx` to `AuditService.write`, so the change and its audit entry succeed or fail together.
- Call file storage, queues and email outside `run`.

## Resilience contract

- **Critical** (per `docs/16 §2`). Multi-AZ, ≥2 instances behind ALB.
- Embedded `@familia/consent-engine` — no network hop on the read critical path.
- Synchronous audit write inside the same DB transaction as the originating write; rolls back if audit fails.
- Helmet + global Zod exception filter; never leaks stack traces.
- `enableShutdownHooks()` for graceful drain.
- Prisma reads can fall back to a read replica (Sprint 12+).
- Redis cache for grant lookups (Sprint 6).

## Local

```bash
cp .env.example .env
pnpm prisma:migrate:dev
pnpm dev
```

## Tests

Tests run against real Postgres and Redis (`pnpm dev:up`). Each test file makes its own database, with its own restricted login users, on the server in `MIGRATION_DATABASE_URL` (the docker-compose server if unset), and drops it afterwards.

```bash
pnpm --filter "@familia/api^..." build   # once, and after changing a package
pnpm --filter @familia/api test
```

A migration that adds a table must also grant access to it: see `prisma/migrations/20261227000000_roles/migration.sql`.
