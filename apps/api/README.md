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
- Steps that involve another person's rows, such as accepting an invite or reading a relative's name: a function in the `app` schema (`SELECT … FROM app.relatives()`). Each one runs as the owner of the tables, so it must check `app.current_user_id()` itself. See `prisma/migrations/20261227010000_rls_complete`.
- The tests in `tests/invariants` fail until every new table has a fixture, every new or changed policy is in the reviewed list, and every route that takes an ID, a query or a body has an entry. A new ID field in an existing query or body is not noticed, so add its check by hand.
- Before a user is known (`auth/`) and the readiness check (`health/`): `SystemDbService`. ESLint and Nest modules keep it out of the rest of the API.
- The API does not start if either database user is a superuser, can bypass row-level security or owns a table, itself or through a role it belongs to.
- Pass `tx` to `AuditService.write`, so the change and its audit entry succeed or fail together.
- Call file storage, queues and email outside `run`.

## Sessions

- Phones send bearer tokens. Browsers send the `__Host-session` cookie, which `/web/auth/*` sets. A request with both is refused, and neither kind of token works in place of the other.
- A web session ends 30 days after its last use. The API decides that. The cookie has the same 30 days and is sent again at each renewal, at most every 5 minutes.
- `AuthGuard` runs `CsrfGuard` for every change made with the cookie: it needs `X-Requested-With: familia` and an `Origin` from `WEB_ORIGINS`. A route that takes the cookie without `AuthGuard` must use `CsrfGuard` itself.
- The web server forwards only the routes listed in `apps/web/src/lib/api-proxy.ts`. Add a new route there if the website needs it.

## Sign-in codes and logs

- No log line may contain an email address, code, token, email body or health content. The same goes for audit metadata. `tests/logging.test.ts` checks the main flows.
- An unexpected error leaves one line, `request failed`, with its class and code, the pattern of the route and an ID, which the answer has in `X-Request-Id`. Never add its message, stack or `meta`: they can quote what a person entered.
- A request body that cannot be read (too large, broken, of the wrong kind) is the sender's mistake: a 4xx and no log line. `src/common/refused-body.ts` decides that right behind the parser. For a route with a file, use its `UploadInterceptor`.
- The database cannot store the character U+0000, or half of a surrogate pair, in a text. `src/common/storable-text.pipe.ts` refuses both in what a controller gets from `@Body()`, `@Query()` and `@Param()`, and `UploadInterceptor` in the name and type of a file. A value that a route reads in another way, such as from `@Req()`, does not pass through it.
- `DEV_PRINT_OTP=1` prints codes instead of emailing them, for local development. The API refuses to start with it in production.
- `NODE_ENV` must be `development` or `test` to relax the startup checks. Anything else, or nothing, counts as production, which needs working email settings, `WEB_ORIGINS`, `FIELD_KEYS`, and a `JWT_SECRET`, `OTP_SECRET` and `WEB_PROXY_SECRET` of at least 32 characters each. See `.env.example`.
- Store and compare email addresses only as `EmailAddress` (`@familia/domain`) returns them. The database refuses others.
- After 30 wrong guesses for one address in a day, its codes have 12 characters instead of eight digits. No response may show this.
- `TRUSTED_PROXY_HOPS` must match the number of proxies in front of the API on the way that phones take. The web server reports its visitors' addresses itself: see `src/common/web-proxy.ts`. Use `requestMeta(req)` for the client's address, never `X-Forwarded-For`.
- `@RequireFreshAuth()` on a route of a controller with `AuthGuard` needs the person to have proved who they are in the last five minutes. Otherwise it answers 403 `fresh_auth_required`, with `methods` to say how to ask. Use it for anything that hands out a lot of data or changes how someone signs in.
- With the second step on, the first step returns `{ secondStep: true, challengeId }` and no session. Everything that creates or ends a session, or changes the second step, takes `lockPerson` first. If that takes more than 3 seconds, or no database connection is free, the answer is 503 `try_again`. Do not answer that when the change may have been saved.
- To end something early, do not write the current time as its expiry: on a server whose clock is behind, that has yet to come. Delete it, set `revokedAt` or `consumedAt`, or use a time long ago.
- The recovery codes come with the setup, and work only once a code from the app has turned the step on. New codes likewise wait for `POST /auth/totp/recovery-codes/use`. So an answer that gets lost never leaves someone with codes they have not seen: `codeSetId` in the status says which ones work.
- The email that the step is on has a link that undoes it, for an owner whom someone else locked out. It works for 7 days, once, for that setup only. Only a hash of its token is stored. It ends every session and every emailed code. Anyone who reads the owner's email in that time can use it too, and the setup page says so.
- After 10 wrong codes from an authenticator app in a week, one code is no longer enough for that person: they enter two in a row, or a recovery code. The owner gets an email about it. Never lock the person out instead, because anyone who reads their email could cause it.
- Nobody can turn off the second step for someone who lost both the app and the recovery codes. Do not do it by hand in the database without a way to be sure who is asking.
- `X-Device-Id` and the `__Host-device` cookie only decide whether to send the new-device email. They never give access.
- `AuthService.startSignin` must do the same work for every address. If you add a step, add it for people with and without an account.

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
