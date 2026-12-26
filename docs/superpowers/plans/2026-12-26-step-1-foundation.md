# Step 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing app safe to build on: checks that pass, data isolation that works, safe sign-in, and records that speak FHIR.

**Architecture:** Every user-data query runs inside one transaction that first sets the user ID, over a restricted Postgres role. Sign-in uses a second, narrow role. The web app uses an opaque cookie session through a same-origin path; mobile keeps bearer tokens. FHIR conversion lives in a pure shared package.

**Tech Stack:** NestJS 11, Prisma 5.22, Postgres 16, Next.js 15.5 (upgraded from 14 in Task 1b), Vitest 2, Playwright, `otplib`, `ajv`, `@types/fhir`.

**Spec:** `docs/superpowers/specs/2026-12-26-personal-health-core-design.md` (sections 6, 8, 9)

## Global Constraints

- Node >= 22.15 (raised in Task 1b), pnpm 9.12.0. Internal package names stay `@familia/*`.
- No sign-in codes, tokens, email bodies or health content in logs or audit metadata, except the local-development code setting in Task 5.
- Missing user context fails closed: zero rows, never all rows.
- Mobile code must keep compiling and signing in with bearer tokens.
- FHIR version is R4 (4.0.1), US Core profiles.
- Web sessions last 30 days from last use.
- A fresh identity check lasts 5 minutes.
- Synthetic data only.
- User-facing text follows `docs/04_VOICE_AND_TONE.md` and lives in `packages/copy`.

## Review Focus

1. **Two tabs or a double-click during sign-in:** the same code submitted twice at once creates one session, and the second gets a clear error. (Task 5)
2. **Phone lost with the authenticator on it:** a recovery code signs the user in once and cannot be reused. (Task 7)
3. **A date known only by year ("2019"):** it is still "2019" after saving, export and re-import, not 1 January 2019. (Task 8)
4. **Email service down at sign-in:** the user sees "We couldn't send your code. Try again." and not a screen waiting for a code that never comes. (Task 5)
5. **Session revoked on another device while a page is open:** the next action returns to sign-in without an endless loop. (Task 6)

## Verified starting point (2026-12-26)

- `prisma migrate deploy` fails on an empty database: `20260427013000_rls_per_user` alters `WearableSample`, which `20260427021704_wearable_samples` creates later.
- With migrations applied in a working order and the current `PrismaService` approach, a restricted role sees **no** rows and the owner role sees **everyone's**. Setting the ID and querying in the same transaction returned only the user's rows.
- `pnpm typecheck` fails until `prisma generate` runs. `pnpm test` fails in packages with no tests. `pnpm lint` fails: packages have no ESLint config, and `apps/api` alone has 124 errors, nearly all auto-fixable import order. 118 files are unformatted.
- The first real CI run (2026-12-26, commit `3347542`) passed gitleaks and Semgrep. It failed the format check, and the dependency audit reported 9 critical and 130 high advisories. Lint, types, build and tests were skipped after the format failure.

---

### Task 1: Working checks and a database that can be created

**Files:**

- Rename: `apps/api/prisma/migrations/20260427013000_rls_per_user/` to `20260427030000_rls_per_user/`
- Create: `.eslintrc.cjs` in each `packages/*` and `services/*` with a `lint` script (same shape as `apps/api/.eslintrc.cjs`)
- Modify: `turbo.json`, `apps/api/package.json`, `package.json` of each package with no tests, `.github/workflows/ci.yml`

**Interfaces:**

- Produces: `pnpm lint`, `typecheck`, `build`, `test`, `format:check` all exit 0 on a clean clone; turbo task `prisma:generate`.

- [ ] **Step 1: Show the migration failure.** On an empty database run `pnpm --filter @familia/api exec prisma migrate deploy`. Expected: `P3018 ... relation "WearableSample" does not exist`.
- [ ] **Step 2: Rename the migration folder.** Contents unchanged. It drops and recreates each policy, so a database that already ran it can run it again under the new name.
- [ ] **Step 3: Rerun on a new empty database.** Expected: 4 migrations applied. Then `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <empty db> --exit-code`. Expected: exit 0. If it reports a difference, add a corrective migration.
- [ ] **Step 4: Generate the client before it is needed.** Add turbo task `prisma:generate` (`cache: false`) and make `build`, `typecheck` and `test` depend on `@familia/api#prisma:generate`.
- [ ] **Step 5: Format only.** Run `pnpm format`. Commit alone as `style: format repository`.
- [ ] **Step 6: Lint.** Add the configs, run ESLint with `--fix`, then fix the rest by hand. Do not turn a rule off for the whole repo; a line-level exception needs a reason in a comment.
- [ ] **Step 7: Empty test suites.** Use `vitest run --passWithNoTests` only in packages with no tests. Remove the flag when a package gains one.
- [ ] **Step 8: CI.** Add a `prisma migrate deploy` step against the CI Postgres before tests.
- [ ] **Step 9: Verify from a clean clone** in a temporary folder: install, then all five commands. Expected: exit 0 each.
- [ ] **Step 10: Commit** `fix: make migrations and repository checks work from a clean clone`.

### Task 1b: Patched dependencies

**Files:**

- Modify: `apps/{web,api,mobile}/package.json`, root `package.json` (`pnpm.overrides`), `pnpm-lock.yaml`, and code the upgrades break

**Interfaces:**

- Produces: `pnpm audit --prod --audit-level high` exits 0. Next.js is at least 15.5.28.

- [ ] **Step 1: Record the failure.** Run the audit. Expected: exit 1. Save the package list for comparison.
- [ ] **Step 2: Web.** Upgrade Next.js from 14.2.13 to the newest 15.5.x, following its official upgrade guide. Dynamic route `params` are now asynchronous (`accept/[token]`). Build, then open every page at 375px and 1280px and check the browser console is clean.
- [ ] **Step 3: API.** Update direct packages first, then use an override only where a parent pins an old version (`multer` >= 2.5.0, `proxy-addr` >= 2.0.8, `body-parser` >= 1.20.9). `zod` needs >= 4.6.6, a major upgrade: follow its migration guide in `packages/domain` and every API schema, and check error responses keep their shape. Test a document upload and an oversized upload.
- [ ] **Step 4: Mobile.** Most remaining findings come from Expo 51's build tools. Upgrade Expo one SDK at a time to a release that clears them. Type check, and bundle with `expo export`.
- [ ] **Step 5: Run** the audit and all Task 1 commands. Expected: exit 0. If an advisory has no compatible fix, stop and bring it to the owner; do not lower the audit level or ignore it silently.
- [ ] **Step 6: Commit** each app separately, `fix: upgrade <app> dependencies with known vulnerabilities`.

### Task 2: Test harness against real Postgres

**Files:**

- Create: `apps/api/vitest.config.ts`, `apps/api/tests/support/db.ts`, `apps/api/tests/support/app.ts`, `apps/api/tests/health.test.ts`
- Create: `apps/api/prisma/migrations/20261227000000_roles/migration.sql`
- Modify: `apps/api/prisma/schema.prisma`, `apps/api/.env.example`, `docker-compose.yml`, `deploy/k8s/10-migrate-job.yaml`, `deploy/k8s/02-external-secrets.yaml`

**Interfaces:**

- Produces: group roles `familia_app`, `familia_system`, `familia_worker` (all `NOLOGIN`, no `BYPASSRLS`, own nothing); environment variables `DATABASE_URL` (app), `SYSTEM_DATABASE_URL` (system), `WORKER_DATABASE_URL` (worker), `MIGRATION_DATABASE_URL` (owner, set as Prisma `directUrl`).
- Produces: `createTestDb(): Promise<TestDb>` with `{ appUrl, systemUrl, workerUrl, ownerUrl, drop(): Promise<void> }`; `createTestApp(db: TestDb): Promise<INestApplication>`; `createUser(db: TestDb, email: string): Promise<{ userId: string; profileId: string; bearer: string }>`.

- [ ] **Step 1: Write the failing test** in `health.test.ts`:

```ts
it("connects as a restricted role", async () => {
  const [r] = await appClient.$queryRaw<
    { su: boolean; bypass: boolean; owned: bigint }[]
  >`
    SELECT rolsuper AS su, rolbypassrls AS bypass,
      (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tableowner=current_user) AS owned
    FROM pg_roles WHERE rolname = current_user`;
  expect(r).toEqual({ su: false, bypass: false, owned: 0n });
});
it("reports ready", () =>
  request(app.getHttpServer()).get("/health/ready").expect(200));
```

- [ ] **Step 2: Run** `pnpm --filter @familia/api test`. Expected: FAIL, helpers missing.
- [ ] **Step 3: Write the roles migration.** Create each role if absent. `familia_app`: read and write on user-data tables, none on `AuthChallenge`. `familia_system`: `User`, `Session`, `AuthChallenge`, `Profile`, `AuditEntry` only. `familia_worker`: `VaultDocument`, `StagedExtraction` only. `AuditEntry` is insert and select only for every role.
- [ ] **Step 4: Write the helpers.** `createTestDb` makes a uniquely named database, migrates it as owner, and creates login users that are members of the group roles.
- [ ] **Step 5: Run the tests.** Expected: PASS.
- [ ] **Step 6: Commit** `test: run API tests on Postgres with restricted roles`.

### Task 3: User-scoped database access

**Files:**

- Create: `apps/api/src/common/user-db.service.ts`, `apps/api/src/common/system-db.service.ts`, `apps/api/tests/user-db.test.ts`
- Modify: `apps/api/src/common/prisma.module.ts`, `audit/audit.service.ts`, every service in `users`, `health-records`, `wearables`, `vault`, `exports`, `audit`, `family`; `auth/*`; `services/ocr-pipeline/src/index.ts`
- Delete: `apps/api/src/common/prisma.service.ts`, `apps/api/src/common/user-context.interceptor.ts`

**Interfaces:**

- Produces: `UserDbService.run<T>(userId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>`. It exposes no other way to query.
- Produces: `SystemDbService extends PrismaClient`, imported only by `auth/` and `health/`.
- Produces: `AuditService.write(entry, tx: Prisma.TransactionClient): Promise<void>`. The change and its audit entry succeed or fail together.

- [ ] **Step 1: Write the failing tests:**

```ts
it("sees only the current user's rows", async () => {
  const rows = await userDb.run(a.userId, (tx) => tx.condition.findMany());
  expect(rows.map((r) => r.userId)).toEqual([a.userId]);
});
it("does not leak the user between calls on one connection", async () => {
  await userDb.run(a.userId, (tx) => tx.condition.findMany());
  await expect(rawAppClient.condition.findMany()).resolves.toEqual([]);
});
it("keeps 50 parallel requests separate", async () => {
  const out = await Promise.all(
    Array.from({ length: 50 }, (_, i) =>
      userDb.run(i % 2 ? a.userId : b.userId, (tx) => tx.condition.findMany()),
    ),
  );
  out.forEach((rows, i) =>
    expect(rows.map((r) => r.userId)).toEqual([i % 2 ? a.userId : b.userId]),
  );
});
it("rejects a blank user id", () =>
  expect(userDb.run("", async () => 1)).rejects.toThrow("user id required"));
it("rolls back the change when the audit write fails", async () => {
  await expect(createConditionWithFailingAudit(a)).rejects.toThrow();
  expect(await userDb.run(a.userId, (tx) => tx.condition.count())).toBe(1);
});
```

- [ ] **Step 2: Run** `pnpm --filter @familia/api test user-db`. Expected: FAIL.
- [ ] **Step 3: Implement `run`** with an interactive `$transaction` whose first statement is `SELECT set_config('app.current_user_id', ${userId}, true)`.
- [ ] **Step 4: Move every service to `run`.** File storage, queue and email calls happen outside the transaction. The OCR worker uses `WORKER_DATABASE_URL`.
- [ ] **Step 5: Add an ESLint `no-restricted-imports` rule:** `@prisma/client`'s `PrismaClient` only in the two new services, `SystemDbService` only in `auth/` and `health/`.
- [ ] **Step 6: Run** `pnpm --filter @familia/api test` and `pnpm lint`. Expected: PASS.
- [ ] **Step 7: Commit** `fix: enforce per-user access inside the query transaction`.

### Task 4: Isolation proven for every table

**Files:**

- Create: `apps/api/prisma/migrations/20261227010000_rls_complete/migration.sql`, `apps/api/tests/invariants/isolation.test.ts`

**Interfaces:**

- Consumes: Task 2 helpers, Task 3 `UserDbService`.
- Produces: `ISOLATION_FIXTURES: Record<Prisma.ModelName, (owner: TestUser) => Promise<string>>`. Because it is keyed by every model, adding a table without a fixture fails to compile.

- [ ] **Step 1: Write the failing test.** For each model, create a row for user B, then as user A assert: `findMany` does not contain it; `updateMany` and `deleteMany` by its ID return `{ count: 0 }`; `create` with B's user ID rejects. Also assert that every table in `public` except `_prisma_migrations` has `relrowsecurity = true`.
- [ ] **Step 2: Run** `pnpm --filter @familia/api test:invariants`. Expected: FAIL for `Alert`, `AlertRecipient`, `ConsentGrant`, `AuditEntry`, `FamilyInvite`, `AuthChallenge`.
- [ ] **Step 3: Write the policies.** `ConsentGrant`: read for grantor or recipient, write for grantor. `Alert`: sender. `AlertRecipient`: recipient, or sender through its alert. `FamilyInvite`: inviter. `AuditEntry`: read as target, insert as actor. `AuthChallenge`: system role only. Add matching `TO familia_system` and `TO familia_worker` policies for the tables granted in Task 2. For policies that refer to each other, use a `SECURITY DEFINER` helper with a fixed `search_path` to avoid recursion.
- [ ] **Step 4: Add an HTTP check:** for every `GET`, `PATCH` and `DELETE` route with `:id`, user A requesting B's record gets 404 or 403, and the body does not contain B's data.
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit** `fix: isolate every user table and prove it`.

### Task 5: Clean logs and dependable sign-in codes

**Files:**

- Modify: `apps/api/src/auth/otp.service.ts`, `auth/auth.service.ts`, `email/email.service.ts`, `common/throttler.guard.ts`, `main.ts`, `health-records/{conditions,medications}.service.ts`, all controllers with a local `reqMeta`
- Create: `apps/api/src/common/request-meta.ts`, `apps/api/tests/{logging,otp}.test.ts`, `apps/api/prisma/migrations/20261227020000_scrub_audit_names/migration.sql`

**Interfaces:**

- Produces: `requestMeta(req: Request): { ipAddress: string | null; userAgent: string | null }`; `EmailService.send(input): Promise<void>`, which throws `EmailUnavailableError`.
- Produces: settings `DEV_PRINT_OTP` (default off) and `TRUSTED_PROXY_HOPS` (default 0).

- [ ] **Step 1: Write the failing tests:**

```ts
it("never logs the code, email body or a condition name", async () => {
  const logs = await captureLogs(() => signUpAndAddCondition({ name: "Zebra-condition" }));
  expect(logs).not.toMatch(/\b\d{4}-?\d{4}\b/);
  expect(logs).not.toContain("Zebra-condition");
  expect(JSON.stringify(await allAuditEntries())).not.toContain("Zebra-condition");
});
it("refuses to start in production with DEV_PRINT_OTP=1", () =>
  expect(startWith({ NODE_ENV: "production", DEV_PRINT_OTP: "1" })).rejects.toThrow("DEV_PRINT_OTP"));
it("refuses to start in production without email configured", () =>
  expect(startWith({ NODE_ENV: "production", SES_REGION: "" })).rejects.toThrow("email"));
it("returns 503 email_unavailable when sending fails", ...);      // POST /auth/signin/start; web shows "We couldn't send your code. Try again."
it("lets a code be used once when submitted twice at the same time", async () => {
  const s = (await Promise.all([verify(code), verify(code)])).map((r) => r.status).sort();
  expect(s).toEqual([200, 401]);
});
it("blocks after 5 wrong codes even when sent in parallel", ...); // 20 parallel wrong, then the right one: 401
it("rejects a signup code used for signin", ...);                 // 401
it("ignores a forged X-Forwarded-For when TRUSTED_PROXY_HOPS=0", ...); // 11th auth call in 60s: 429
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Claim a code with one conditional update (`consumedAt` is null, not expired, attempts below 5, purpose matches) and check the affected count. Count each attempt before comparing. Compare hashes with `timingSafeEqual`. Hash the code with HMAC-SHA-256 keyed by `OTP_SECRET` and the challenge ID, because a plain hash of eight digits is easily reversed.
- [ ] **Step 4: Sign-in for an unknown email** sends that address a short "There is no account for this email" message instead of a code, limited to 3 an hour per address. Both cases return the same body and do the same amount of work, so neither the response nor its timing reveals who has an account.
- [ ] **Step 5: Audit metadata** keeps record kind and changed field names only. The migration removes the `name` key from existing `AuditEntry.metadata`.
- [ ] **Step 6: Run.** Expected: PASS.
- [ ] **Step 7: Commit** `fix: keep health data and codes out of logs and harden sign-in codes`.

### Task 6: Web sessions in secure cookies

**Files:**

- Create: `apps/api/src/auth/web-session.controller.ts`, `apps/api/src/auth/csrf.guard.ts`, `apps/api/tests/web-session.test.ts`, `apps/web/src/lib/session.tsx`, `apps/web/src/app/(app)/me/sessions/page.tsx`, `apps/web/playwright.config.ts`, `apps/web/e2e/session.spec.ts`
- Modify: `auth.guard.ts`, `apps/web/next.config.mjs`, `apps/web/src/lib/api.ts`, `packages/sdk/src/index.ts`, all pages that import `getAccessToken` or `setSession`

**Interfaces:**

- Produces: `POST /web/auth/{signup,signin}/verify` (sets the cookie, returns `{ userId }`), `DELETE /web/auth/session`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`.
- Produces: cookie `__Host-session` (`HttpOnly; Secure; SameSite=Lax; Path=/`), an opaque 32-byte token stored as SHA-256. No JWT reaches the browser.
- Produces: the web app calls `/api/*` on its own origin; Next.js forwards it to the API. `RequireSession` component guards the `(app)` pages.

- [ ] **Step 1: Write the failing API tests:** the cookie has exactly the attributes above and the response body contains no token; a cookie request without header `X-Requested-With: familia` or with a foreign `Origin` gets 403 on `POST`, `PATCH` and `DELETE`; a bearer request needs neither; use on day 29 extends expiry to day 59; unused for 30 days gives 401; a revoked session gives 401; a user cannot revoke someone else's session (404).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement the API side.** `AuthGuard` accepts a bearer token or the cookie, never both. Write `lastSeenAt` at most once every 5 minutes, and handle its errors.
- [ ] **Step 4: Write the failing browser tests:** sign in, close the page, reopen `/home`, still signed in; `localStorage` and `sessionStorage` contain nothing starting with `familia.`; revoke the session from a second browser, click a link in the first, and land on `/signin` once with "You've been signed out."; `/signin?next=//evil.example` goes to `/home`.
- [ ] **Step 5: Implement the web side** and remove all browser token storage.
- [ ] **Step 6: Run** the API tests, `pnpm --filter @familia/web exec playwright test --trace off`, and `pnpm --filter @familia/mobile typecheck`. Expected: PASS.
- [ ] **Step 7: Commit** `feat: keep web sign-in in secure cookies`.

### Task 7: Second step, fresh checks and new-device email

An authenticator app now; passkeys later. Passkeys are tied to the website's domain, and the final name is not chosen.

**Files:**

- Create: `apps/api/src/auth/{totp.service,totp.controller,fresh-auth.guard}.ts`, `packages/crypto/src/field.ts`, `apps/api/prisma/migrations/20261227030000_second_step/migration.sql`, `apps/web/src/app/(app)/me/security/page.tsx`, tests `apps/api/tests/{totp,fresh-auth}.test.ts`, `packages/crypto/tests/field.test.ts`

**Interfaces:**

- Produces: models `TotpCredential` (`userId` unique, `secretEnc`, `confirmedAt`, `lastUsedStep`) and `RecoveryCode` (`userId`, `codeHash`, `usedAt`); `Session.freshAuthAt`, `Session.deviceIdHash`.
- Produces: `encryptField(plain: string, context: string): string` and `decryptField(value: string, context: string): string`, AES-256-GCM, format `v1.<keyId>.<iv>.<tag>.<data>`, `context` bound as associated data, keys from `FIELD_KEYS`.
- Produces: `@RequireFreshAuth()`, returning 403 `{ error: "fresh_auth_required", methods: ("totp" | "email")[] }`; `POST /auth/fresh`.
- Produces: verify endpoints return `{ secondStep: true, challengeId }` and **no session** when the second step is on. Mobile handles this response too.

- [ ] **Step 1: Write the failing tests.** Encryption: round trip; changed data, wrong context and unknown key each throw; an old key still decrypts after a new one is added. Second step: setup is not active until one code is confirmed; no session exists between steps; a code cannot be used twice in its 30-second window; codes one step early or late work, two steps do not; 5 wrong attempts end the challenge; 10 recovery codes are shown once, each works once, and are stored hashed. Fresh check: passes at 4 min 59 s, fails at 5 min 1 s; required to turn the second step off, regenerate recovery codes and call `POST /exports/doctor-packet`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with `otplib` (SHA-1, 6 digits, 30 seconds). A long-lived `__Host-device` cookie identifies a known browser; mobile sends `X-Device-Id`.
- [ ] **Step 4: New-device email** on first sign-in from an unknown device, except at signup. It contains time, browser type and a link to active sessions. No health data, no location guess. If it cannot be sent, sign-in still succeeds.
- [ ] **Step 5: Build the security page:** QR and text key, confirm, recovery codes with download and "I saved these", turn off.
- [ ] **Step 6: Run** API, crypto, browser and mobile type checks. Expected: PASS.
- [ ] **Step 7: Commit** `feat: add second sign-in step and fresh identity checks`.

### Task 8: Records that speak FHIR

**Files:**

- Create: `packages/fhir/` with `src/{condition,medication,allergy,immunization,encounter,check-in,patient,bundle,dates,index}.ts`, `tests/*.test.ts`, `tests/schema/fhir.schema.json` (from `https://hl7.org/fhir/R4/fhir.schema.json.zip`, CC0)
- Create: `packages/domain/src/layers.ts`, `apps/api/prisma/migrations/20261227040000_fhir_fields/migration.sql`
- Modify: `apps/api/prisma/schema.prisma`, `packages/domain/src/{health,common}.ts`, `apps/api/src/health-records/*`, `.github/workflows/ci.yml`

**Interfaces:**

- Produces: `toFhirX(record, ref: { patientId: string }): fhir4.X` and `fromFhirX(resource: fhir4.X): XInput` for `Condition`, `MedicationStatement`, `AllergyIntolerance`, `Immunization`, `Encounter`, `QuestionnaireResponse` (check-in) and `Patient`; `toBundle(input): fhir4.Bundle` (type `collection`).
- Produces: `type RecordLayer = "health_record" | "daily_journal"` and `RECORD_LAYER: Record<ClinicalModel | JournalModel, RecordLayer>`. `CheckIn` and `WearableSample` are `daily_journal`; all others `health_record`.
- Produces: `PartialDate = { value: string; precision: "year" | "month" | "day" } | null`, stored as a date plus a precision column.

New columns:

| Table                       | Columns                                                                                                                                                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Condition`, `Allergy`      | `verificationStatus` default `unconfirmed`                                                                                                                                                                                                |
| `Allergy`                   | `status` default `active`                                                                                                                                                                                                                 |
| `Immunization`              | `status` default `completed`                                                                                                                                                                                                              |
| `Encounter`                 | `status` default `finished`, `setting` default `unknown`                                                                                                                                                                                  |
| Those four and `Medication` | `codeSystem`, `code` where missing, `sensitivity` where missing, `sourceSystem`, `sourceRecordId`, `sourceUpdatedAt`, `fhirOriginal` (JSON), a precision column per user-entered date; unique on `(userId, sourceSystem, sourceRecordId)` |

- [ ] **Step 1: Write the failing tests.** For each type: `from(to(record))` equals the record's user-entered fields; output passes the R4 schema with `ajv`. Exact mappings:

```ts
expect(toFhirMedication({ ...med, status: "paused" }, ref).status).toBe(
  "on-hold",
);
expect(
  toFhirCondition({ ...c, status: "in_remission" }, ref).clinicalStatus
    ?.coding?.[0]?.code,
).toBe("remission");
expect(
  toFhirCondition({ ...c, status: "unknown" }, ref).clinicalStatus,
).toBeUndefined();
expect(
  toFhirCondition({ ...c, onset: { value: "2019", precision: "year" } }, ref)
    .onsetDateTime,
).toBe("2019");
expect(
  toFhirImmunization({ ...v, administeredAt: null }, ref).occurrenceString,
).toBe("unknown");
expect(toFhirMedication(med, ref).informationSource?.reference).toBe(
  "Patient/" + ref.patientId,
);
```

Also: a status value FHIR does not define throws in `toFhir`; a FHIR status we do not know becomes `unknown` in `fromFhir`; a name with emoji, quotes and accents survives; a random-record round trip using `fast-check`.

- [ ] **Step 2: Run** `pnpm --filter @familia/fhir test`. Expected: FAIL.
- [ ] **Step 3: Write the migration and mappers.** Existing dates get precision `day`. `Encounter.setting` maps to v3-ActCode: clinic `AMB`, emergency `EMER`, hospital `IMP`, virtual `VR`; `unknown` uses the data-absent-reason system. Check-ins become `QuestionnaireResponse`.
- [ ] **Step 4: Update the API** so a client can send a `PartialDate`; the old date string is still accepted as precision `day`, so mobile keeps working. `fhirOriginal` is never returned by list endpoints.
- [ ] **Step 5: Add a CI job** running the HL7 `validator_cli.jar` at a pinned version and checksum on a sample bundle with `-version 4.0.1 -ig hl7.fhir.us.core#6.1.0`. Errors fail the build; warnings are printed.
- [ ] **Step 6: Run** all tests including `test:invariants`. Expected: PASS.
- [ ] **Step 7: Commit** `feat: map health records to and from FHIR R4`.

### Task 9: Hide family, block trackers, one place for the name

**Files:**

- Modify: `apps/api/src/app.module.ts`, `packages/copy/src/en.ts`, `packages/copy/src/index.ts`, `apps/web/src/app/layout.tsx`, `(app)/home/page.tsx`, `accept/[token]/page.tsx`, `apps/web/next.config.mjs`, `apps/mobile/src/navigation/RootNavigator.tsx`, `apps/api/src/exports/packet.service.ts`, `email.service.ts`
- Create: `apps/web/src/middleware.ts`, `apps/web/e2e/{privacy,family-hidden}.spec.ts`

**Interfaces:**

- Produces: `APP_NAME: string` from `@familia/copy`; setting `FAMILY_ENABLED` (default off).

- [ ] **Step 1: Write the failing tests:** with the setting off, every `/family/*` API route returns 404, Home has no Family or Inbox link, `/family` and `/inbox` redirect to `/home`, and `/accept/x` shows "Sharing is not available yet." A visit to every page makes no request to another origin, and injecting `<img src="https://tracker.example/x">` is blocked. No user-visible string outside `packages/copy` contains "FAMILIA".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Register `FamilyModule` only when enabled. Send a Content-Security-Policy with `default-src 'self'`, a per-request script nonce, `connect-src 'self'`, `img-src 'self' blob: data:` and `frame-ancestors 'none'`. Document downloads are links, so storage needs no exception.
- [ ] **Step 4: Run** everything: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm build && pnpm test && pnpm test:invariants`, plus browser tests. Expected: PASS.
- [ ] **Step 5: Update** `README.md` and `apps/api/README.md` to describe the product and setup as they now are, including what is not built.
- [ ] **Step 6: Commit** `feat: refocus the app on personal health and block trackers`.

## Before deploying step 1

Rotate `JWT_SECRET`, delete existing logs that may hold codes, create the restricted database logins, and confirm with the owner that no one else has a real account. Deleting logs and changing live settings each need the owner's go-ahead.
