# Step 2: Layout, Sign-up, Families and Health Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new adult can join on a phone browser in one guided flow, create or join a family by link or QR code, answer the health questions, and keep correct health records.

**Architecture:** The API's sign-in guard also checks that an account is finished and has agreed, and refuses by default; the few routes that work earlier say so. Families are their own tables, and everything one person may learn about another comes from narrow database functions that apply membership and blocks. Screening answers are one validated document per profile, kept apart from health records.

**Tech Stack:** as in step 1 (NestJS 11, Prisma 5.22, Postgres 16, Next.js 15.5, React 19, Expo SDK 57, zod 4, Vitest 4 after Task 0, Playwright 1.63), plus `jsqr` for reading a QR code inside the page.

**Spec:** [step 2 design](../specs/2026-12-26-step-2-shell-profile-family-design.md), which wins over the [part 1 design](../specs/2026-12-26-personal-health-core-design.md) and the [family requirements](../specs/2026-12-26-family-sharing-requirements.md) for this step. Section numbers below refer to it.

**Starts after** step 1 has passed its final review. Written against commit `8914a87`; check the names in "What exists" again before Task 1.

## Global Constraints

- Everything in step 1's Global Constraints still holds: Node >= 22.15, pnpm 9.12.0, `@familia/*` names, FHIR R4 (4.0.1) with US Core, missing user context fails closed, synthetic data only, texts in `packages/copy` by `docs/04_VOICE_AND_TONE.md`.
- No birth date, health answer, record name, family name, person's name, email or link secret in logs, audit metadata, addresses sent to a server, or emails.
- Not answered, "I don't know", "I'd rather not say" and "no" are four different answers. Nothing is saved that the person did not say.
- Members of a family see each other's name and age in years, and nothing else. No screen, text or email suggests that they see health records.
- Family link: 7 days. Join request: 30 days. Confirmed sign-up email: 30 minutes. "No longer in this family": 30 days. Family name: 1 to 40 characters. Limits: 30 members, 10 families a person, 20 open requests a family.
- Every new table has row-level security, an entry in `apps/api/tests/invariants/{isolation,policies}.test.ts`, and rights only for the roles that need it. Functions that run as the owner have `SET search_path = pg_catalog, pg_temp`, `REVOKE ... FROM PUBLIC`, and an entry in `shared-rows.test.ts`.
- `FAMILY_ENABLED=0` removes the Family tab, the family step of sign-up and every family route. Both states are tested.
- WCAG 2.2 AA; usable at 375px, by keyboard and at 200% text size. The site stays light only.
- The phone app keeps compiling, signing in and showing records.
- No code from other companies in the browser, and no request to another service.

## Review Focus

1. **The phone reloads the tab while the person reads the email with the code:** sign-up continues where it was, and a family link they came from is still known. (Tasks 4, 11)
2. **Someone types a wrong birth year at sign-up and looks under 18:** they get a clear text and a way to start again with a new code; nothing about them is kept. (Tasks 3, 4)
3. **Two people share two families and leave both at the same moment, or one leaves while the other is approved elsewhere:** afterwards no name, relationship answer or sharing grant remains between two people without a shared family. (Tasks 7, 9)
4. **"No known allergies", and an allergy added later, perhaps in another tab:** the statement ends in the same step, and the doctor PDF never shows both. (Tasks 12, 14, 16)
5. **The person removes a record that is open for editing in another tab:** saving there says that the record is gone; it does not come back. (Tasks 12, 13)

## What exists

- `AuthGuard` (`apps/api/src/auth/auth.guard.ts`) is used by every signed-in route; `UserDbService.run(userId, fn)` is the only way to query as a person; `SystemDbService` serves sign-in. `FreshAuthGuard` asks for a code again. `encryptField(plain, context)`, `decryptField`, `sha256` and `generateToken` are in `@familia/crypto`.
- `AuthGuard` also refuses a request with a cookie that does not name the person the page was opened for (`X-Familia-Person`); routes without it say `@PersonMayBeUnknown()`, and `web-session.test.ts` lists them. On the website, `lib/session.tsx` sets a page's person once and hides the page while it asks who is signed in.
- Text limits are in `packages/domain/src/limits.ts`, for the API, the website and the phone.
- `POST web/auth/signup/verify` creates the account with name and optional birth date **in the same request as the code**. The phone uses `auth/signup/verify`.
- `FamilyRelationship` is both the connection and what each person calls the other. Alerts, `app.relatives()` and `app.agreed_blood_relatives()` read it.
- Removing a condition sets `resolved`, and removing a medication sets `completed`. The audit event is `record.soft_deleted`.
- `Allergy`, `Immunization` and `Encounter` have tables, domain types and FHIR mappings, but no routes or screens. `sensitivity` is always saved as `standard`, and the doctor PDF does not look at it.
- `FHIR_REGION` is the constant `"us"` in `health-records/fhir-region.ts`; `Region` is `"us" | "international"`.
- The website's 26 links are plain `<a>`: each loads a whole new page, so nothing in memory survives one.
- The camera is already allowed for our own pages only (`Permissions-Policy` in `apps/web/next.config.mjs`).

---

## Part 2a: Layout and account

### Task 0: Update the test and build tools

At the end of step 1, `pnpm audit --prod --audit-level high` is clean, but `pnpm audit` lists critical and high holes in tools that only developers and CI run: `vitest` 2 with `vite` 5 and `tinypool`, `fast-uri` (through the Nest CLI), `browserslist`, and `form-data` (through test types).

**Files:** `package.json` files, `pnpm-lock.yaml`, `vitest.config.ts` files, `.github/workflows/security.yml`

- [x] **Step 1: Update** `vitest` to a 3.x or later version without known holes, `vite` with it, and the others by an update or a pnpm override. Read each upgrade guide. No test loses an assertion, and the number of tests per package is the same before and after.
- [x] **Step 2: Let CI see it.** `security.yml` runs `pnpm audit --audit-level high` for everything, not only for what ships. Expected: exit 0.
- [x] **Step 3: Run all checks, browser tests and `deploy/check-images.sh`, then commit** `chore: update the test and build tools`.

### Task 1: Countries, legal texts and settings

**Files:**

- Create: `packages/domain/src/country.ts`, `packages/copy/src/legal.ts`, tests beside each package's others
- Modify: `packages/domain/src/settings.ts`, API and web start-up checks, `.env.example` files, `docker-compose.app.yml`, `deploy/k8s/01-configmap.yaml`, `turbo.json`, READMEs

**Interfaces:**

- Produces, in `@familia/domain`:
  - `CountryCode` (zod, ISO 3166-1 alpha-2, all assigned codes); `usualUnits(country): "imperial" | "metric"` (imperial for US, LR, MM)
  - `openCountries(value: string | undefined): CountryCode[]` from `OPEN_COUNTRIES`, default `["US"]`; an unknown code stops the start
  - `testersOnly(value: string | undefined): boolean` from `TESTERS_ONLY`, off by default; `supportEmail(value: string | undefined): EmailAddress` from `SUPPORT_EMAIL`
  - `ageOn(dateOfBirth: string, today: string): number`, both `YYYY-MM-DD`; born on 29 February counts from 1 March in other years
- Produces, in `@familia/copy`: `ConsentKind = "terms" | "health_data" | "family_name_age"` and `LEGAL: Record<ConsentKind, { version: string; draft: boolean; asksAgain: boolean; title: string; body: string[] }>`; `currentConsents(accepted: { kind: ConsentKind; version: string }[]): Record<ConsentKind, "current" | "missing">`, where an older version is still current if no later one has `asksAgain`. Earlier versions stay in the file as `{ version, asksAgain }` only.

- [x] **Step 1: Write the failing tests.** `ageOn("2008-02-29", "2026-02-28")` is 17 and on `"2026-03-01"` 18. `usualUnits("DE")` is metric. `openCountries("US,XX")` throws. `openCountries("")` is `["US"]`. `testersOnly("yes")` throws. An accepted `terms` version stays current after a new version with `asksAgain: false`, and is missing after one with `asksAgain: true`.
- [x] **Step 2: Run them.** `pnpm --filter @familia/domain --filter @familia/copy test`. Expected: FAIL, not exported.
- [x] **Step 3: Implement.** Draft texts cover sections 5.1 and 8 of the part 1 design: what is kept and why, that HIPAA generally does not cover it here, that a court can order data to be handed over, no sale and no ads. All three have `draft: true`.
- [x] **Step 4: Start-up test** (`apps/api/tests/startup.test.ts`): outside development, the API refuses to start without `SUPPORT_EMAIL`, and with any `draft: true` unless `TESTERS_ONLY=1`. The web server does the same. The k8s config has `SUPPORT_EMAIL: ""` with a comment that the owner supplies it, and never `TESTERS_ONLY`.
- [x] **Step 5: Banner.** With `TESTERS_ONLY=1` every website page shows "For testers only. Use made-up data." It is announced once, cannot be dismissed, and does not cover anything at 200% text size.
- [x] **Step 6: Run all checks, then commit** `feat: countries, legal texts and the settings they need`.

### Task 2: Account state and consent

**Files:**

- Create: migration `<timestamp>_account_state`, `apps/api/src/account/{account.module,account-state,allow-unfinished.decorator}.ts`, `apps/api/tests/account-state.test.ts`
- Modify: `apps/api/prisma/schema.prisma`, `auth.guard.ts`, `users.controller.ts`, `packages/domain/src/user.ts`, invariants tests, test helper `tests/support/sign-in.ts` (makes finished accounts)

**Interfaces:**

- `User` gains `country String?` and `restrictedReason String?` (`under_18` | `country_closed`). New `ConsentRecord { id, userId, kind, version, acceptedAt, withdrawnAt? }`. A person reads their own rows; only the API's functions below write them; nothing deletes them.
- `AccountState = "ready" | "needs_details" | "needs_consent" | "consent_withdrawn" | "restricted"` in `@familia/domain`; `accountState(tx, userId): Promise<AccountState>` in `account-state.ts`. Order: restricted, details, withdrawn, consent, ready. `family_name_age` does not count here.
- `AuthGuard` refuses anything but `ready` with 403 `{ error: "account_not_ready", state }`, unless the route or controller has `@AllowUnfinished()`.
- `GET /users/me` returns `accountState`, `country`, and `consents`. The SDK's `me()` type follows.

- [x] **Step 1: Write the failing test that lists every route** from the running app (as `isolation.test.ts` does) and calls each with an account in each unfinished state. Only this list may answer without `account_not_ready`: `GET /users/me`, sign-out, `/auth/sessions`, `/auth/totp*`, `/auth/fresh*`, and the account routes of Task 3. A new route is refused until someone adds it to the list on purpose.
- [x] **Step 2: Run it.** Expected: FAIL, health routes answer 200.
- [x] **Step 3: Migration, state and guard.** Existing accounts get no country and no consent, so they become `needs_details`.
- [x] **Step 4: Run it and the invariants.** Expected: PASS. Run every API test; they use finished accounts through the helper, and no expectation changes.
- [x] **Step 5: Commit** `feat: refuse every route until the account is finished`.

### Task 3: Sign-up in two steps, and changing an account

**Files:**

- Create: `apps/api/src/account/{account.controller,account.service,dto}.ts`, `apps/api/tests/{sign-up,account}.test.ts`
- Modify: `auth.controller.ts`, `web-session.controller.ts`, `auth.service.ts`, `session-cookie.ts`, `otp.service.ts`, `packages/sdk/src/index.ts`, `packages/domain/src/audit.ts`

**Interfaces:**

- `POST web/auth/signup/confirm { challengeId, code }` → 204 and cookie `__Host-signup` (random token, stored hashed on a new challenge with purpose `signup_confirmed`, 30 minutes). An address that has an account: 409 `account_exists`, only after a correct code.
- `GET web/auth/signup` → `{ email }`, or 404 when there is none. `DELETE web/auth/signup` forgets it.
- `POST web/auth/signup/complete { firstName, lastName?, dateOfBirth, country, timezone?, accept: { terms: string; health_data: string } }` → 201, session cookie, sign-up cookie cleared. 403 `adults_only` or `country_closed`: the confirmation is deleted and the cookie cleared. 409 `text_changed` if an accepted version is not the newest.
- `POST account/setup` with the same body minus names that are known, for `needs_details` and `needs_consent`. Under 18 or closed country: sets `restrictedReason`, removes the birth date from `User` and `Profile`, answers 403 with the same errors.
- `PATCH account { firstName?, lastName?, dateOfBirth?, country?, preferredUnits?, sexAtBirth?, genderIdentity?, timezone? }`. A birth date under 18: 422 `adults_only`, nothing changes. Any country is accepted here. `Profile.displayName` and `Profile.dateOfBirth` follow.
- `POST account/consents { kind, version }`, `DELETE account/consents/health_data`. Withdrawing calls `leaveAllFamilies(tx, userId)`, a no-op until Task 8.
- `POST auth/signup/*` for the phone is removed (Task 6 removes its screen first in the same release); the SDK methods go with it.
- Audit events: `account.details_changed` (names of fields only), `consent.accepted`, `consent.withdrawn` (kind and version only), `account.restricted` (no reason).

- [x] **Step 1: Write the failing tests.** Turning 18 today is accepted, tomorrow refused. After `adults_only`, the cookie is gone, the same challenge gives 404, and no `User`, `Profile`, `ConsentRecord` or audit row holds anything of the attempt. `complete` twice at once makes one account. `confirm` twice at once makes one confirmation. A confirmation older than 30 minutes gives 404. An account completed for US that changes to DE stays `ready`.
- [x] **Step 2: Run them.** Expected: FAIL.
- [x] **Step 3: Implement.** The account, profile, consents, audit entries and first session are one transaction, as `signUp` is today.
- [x] **Step 4: Units and FHIR region.** `fhirRegion(country: CountryCode): Region` replaces `FHIR_REGION`: `us` for US, else `international`. Setting a country at sign-up sets `preferredUnits` to `usualUnits(country)`; changing it later does not touch chosen units.
- [x] **Step 5: Run tests, invariants and lint. Commit** `feat: create the account only after details and consent`. The website's sign-up does not work again until Task 4, so browser tests run there and not here.

### Task 4: Sign-up pages, stage "Your account"

**Files:**

- Create: `apps/web/src/app/(auth)/signup/{details,privacy}/page.tsx`, `apps/web/src/app/(setup)/{layout.tsx,setup/account/page.tsx}`, `apps/web/src/app/legal/[kind]/page.tsx`, `apps/web/src/lib/progress.tsx`, `apps/web/e2e/sign-up.spec.ts`
- Modify: `(auth)/signup/page.tsx`, `lib/session.tsx`, `apps/web/e2e/people.ts`

**Interfaces:**

- `RequireSession` sends `needs_details` and `needs_consent` to `/setup/account`, shows "You withdrew your agreement" with Agree again and Support for `consent_withdrawn`, and the restricted page for `restricted`. A 403 `account_not_ready` on any later request does the same.
- `<Progress stage step of>`: visible text such as "Your account, step 2 of 4", and the same for screen readers.
- After `complete`, goes to `/setup/family` when family is on, otherwise `/setup/health/1`; until Tasks 11 and 15 exist, to `/home`.

- [x] **Step 1: Write the failing browser tests.** The whole path at 375px by keyboard. Reload after the code, and again after the details: the person is still in the same sign-up, though typed details are asked again. Both boxes start empty, and Continue says which is missing. Country starts at "Choose your country". Under 18 and a closed country show their texts, and Back does not lead to the form with the old sign-up. An account without a country is led through and lands where it was going. A new version of the health-data text with `asksAgain` shows that step on the next request, without signing out; one without it shows a notice once, with a link to the text.
- [x] **Step 2: Run them. Expected: FAIL. Implement. Run. Expected: PASS.**
- [x] **Step 3: Measure.** The test completes the account stage in at most 4 screens. Contrast, policy and wording specs cover the new pages (`e2e/pages.ts`).
- [x] **Step 4: Commit** `feat: guided sign-up, stage one`.

### Task 5: Layout, drafts and Me

**Files:**

- Create: `apps/web/src/lib/{navigation,drafts}.tsx`, `apps/web/src/app/(app)/{records,add}/page.tsx`, `(app)/me/page.tsx`, `(app)/me/{profile,privacy}/page.tsx`, `apps/web/e2e/{layout,drafts,me}.spec.ts`
- Modify: `(app)/layout.tsx`, `(gated)/layout.tsx`, `home/page.tsx`, `checkin/page.tsx`, `packet/page.tsx`, `lib/session.tsx`, every plain `<a>` to our own pages, `packages/copy/src/en.ts`

**Interfaces:**

- `<AppFrame>`: bottom bar below 768px, sidebar from there. Items: Home `/home`, Records `/records`, Add `/add`, Family `/family` (only when on), Me `/me`; `aria-current="page"`; one landmark named "Main"; the page can always scroll past the bar.
- `useDraft<T>(key: string, empty: T): [T, (next: T) => void, () => void]`, kept in a provider in the signed-in layout. Never in browser storage. Cleared on save, sign-out and session end. While any draft differs from empty, closing or reloading the tab asks first.
- `/health` and `/vault` redirect to `/records/conditions` and `/records/documents`; until Task 13 `/records` links to today's pages.

- [ ] **Step 1: Write the failing browser tests.** The bar at 375px and the sidebar at 1280px show the same names, and with family off no Family. At 200% text size on 375px nothing overlaps or runs out. By keyboard, focus goes to the new page's heading. Text typed in the check-in and the doctor PDF is still there after going to Home and back, and `localStorage`, `sessionStorage` and IndexedDB hold none of it. After sign-out and sign-in as someone else it is gone. With the network off, Save says that it needs a connection and the text stays.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Replace every own link with `next/link`** and add a lint rule that refuses a plain `<a href="/...">`. `RequireSession` still empties a page kept by the Back button; today's `back-button.spec.ts` passes unchanged.
- [ ] **Step 4: Home:** check-in, "My health" with counts of current records that link to the lists, Family. The five-item lists go.
- [ ] **Step 5: Me:** Profile (names, birth date, country, units, sex at birth, gender), Privacy choices (each text with version and date, withdraw with one confirmation), Sign-in security, Devices, Activity log, Support, Sign out.
- [ ] **Step 6: Run all browser tests** and update only those that name the old layout. Commit `feat: one layout with five places, and typed text that survives`.

### Task 6: Phone app follows

**Files:** `apps/mobile/src/{navigation,screens,lib}`, `apps/mobile/tests/screens.test.tsx`, `apps/mobile/README.md`

- [ ] **Step 1: Failing tests:** the sign-up button opens the website's sign-up in the browser; any `account_not_ready` shows "Finish setting up on the website" with a button and Sign out, not an error; a `ready` account sees its records as before.
- [ ] **Step 2: Implement, remove `SignUpScreen`, run mobile tests, typecheck and lint.** Commit `feat(mobile): sign-up and setup happen on the website`.

**Part 2a gate:** merge, all checks, browser tests, pull request updated. The owner can try the layout and the sign-up.

---

## Part 2b: Families

### Task 7: Family tables and functions

**Files:**

- Create: migration `<timestamp>_families`, `packages/domain/src/family-group.ts`, `apps/api/tests/invariants/families.test.ts`
- Modify: `schema.prisma`, invariants tests

**Interfaces:**

- Tables: `Family { id, name, creatorUserId, state: proposed | open | closed, createdAt, closedAt? }`; `FamilyMember { id, familyId, userId, state: proposed | member | ended, joinedAt?, endedAt? }`, unique per family and person; `FamilyLink { id, familyId, tokenHash unique, tokenEncrypted, expiresAt, endedAt? }`; `FamilyJoinRequest { id, familyId, linkId, userId, state: waiting | approved | declined | cancelled | ended, createdAt, expiresAt, decidedAt? }`; `FamilyHandover { id, familyId, toUserId, state }`; `PersonBlock { blockerId, blockedId, createdAt }`; `Notice { id, userId, kind, familyId?, createdAt, seenAt? }` with kinds `request_waiting`, `joined`, `not_accepted`, `now_creator`, `handover_offered`, `blocked_person_joined`, `family_closed`. A notice holds no name; the page looks up what the person may see now.
- The app role has no direct rights on these tables, except reading one's own `PersonBlock` and `Notice` rows and marking a notice as seen. Functions, all in schema `app`, all acting for `current_user_id()`:

| Function                                                          | Returns                                                                                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `create_family(name)`                                             | family id                                                                                       |
| `my_families()`                                                   | id, name, am I the creator, creator's first name, open requests if creator                      |
| `family_people(family_id)`                                        | user id, names, age, state (`member`, `ended`), joined; visible people only                     |
| `connected_people()`                                              | distinct people from `family_people` over all my families, `member` only                        |
| `set_family_link(family_id, hash, encrypted)`, `end_family_link`  | creator only; setting one ends the one before                                                   |
| `preview_family(hash)`                                            | name, creator's first name, number of members. Callable by the sign-in role too, no user needed |
| `ask_to_join(hash)`                                               | request id, or `member` / `declined` / `full` / nothing                                         |
| `join_requests(family_id)`                                        | request id, names, age, `i_blocked_them`; creator only                                          |
| `decide_join_request(request_id, approve)`, `cancel_join_request` | true if it was waiting                                                                          |
| `leave_family`, `remove_member`, `close_family`                   | grants revoked, as `remove_family_relationship` does                                            |
| `offer_family(family_id, to)`, `answer_offer(id, accept)`         | true if it applied                                                                              |
| `block_person(id)`, `unblock_person(id)`, `blocked_in(hash)`      | the last: whether someone I blocked is in that family                                           |

- `family_people` leaves out both people of a block, except that the creator and a member see each other's name with `age` NULL.
- **Locks:** a change to a family first locks its `Family` row, several in ID order. Then, for ending a connection, `app.lock_two_people` per pair, in ID order. No function takes them the other way round.
- **When the last shared family of two people ends:** delete both `FamilyRelationship` answers between them and revoke open grants, in the same transaction.
- Age is counted for the viewer's time zone (`User.timezone`, else UTC).

- [ ] **Step 1: Write the failing invariants.** For three people in two families: nobody reads a name or age before approval, after leaving, across families, or through a block in either direction, by any function. Each function refuses a stranger, a former member and, where it applies, a member who is not the creator, with the same answer as for a family that does not exist. A person known from an ended family can be blocked; a stranger's ID cannot, with the same answer as an unknown one.
- [ ] **Step 2: Same-moment tests,** 30 rounds each, no deadlock and one consistent result: approve twice; approve and cancel; approve and withdraw consent; two people leaving two shared families in opposite order; leave and approve elsewhere; the 30th and 31st member approved together; accept a handover while the creator closes.
- [ ] **Step 3: Run. Expected: FAIL. Write the migration. Run. Expected: PASS,** with `policies.test.ts` listing every new policy and function right.
- [ ] **Step 4: Commit** `feat: families in the database`.

### Task 8: Family API and emails

**Files:**

- Create: `apps/api/src/family/{families.controller,families.service,family-links.service}.ts`, `apps/api/tests/families.test.ts`
- Modify: `family.module.ts`, `email.service.ts`, `account.service.ts` (`leaveAllFamilies`), `packages/sdk`, `packages/domain/src/{audit,activity}.ts`, `packages/copy`

**Interfaces:**

- Routes under `families`: `POST /` `{ name }`; `GET /`; `GET /:id/people`; `POST /:id/link` → `{ url, expiresAt }`; `GET /:id/link`; `DELETE /:id/link`; `POST /preview` `{ token }` (no sign-in); `POST /requests` `{ token, accept: { family_name_age: string } }`; `GET /requests/mine`; `DELETE /requests/:id`; `GET /:id/requests`; `POST /:id/requests/:requestId` `{ approve }`; `DELETE /:id/me`; `DELETE /:id/people/:userId`; `POST /:id/handover` `{ userId }`; `POST /handovers/:id` `{ accept }`; `DELETE /:id`. Also `GET notices` and `POST notices/:id/seen`; the Family tab shows how many are unseen. SDK methods have the same names as the actions.
- Address: `<web origin>/join#<token>`, token from `generateToken(32)`. Stored as `sha256(token)` and `encryptField(token, "familyLink:" + linkId)`.
- `EmailService.sendReviewNotice({ to })` and `sendJoinedNotice({ to })`. No name, family or health word; sent after the transaction; a failed email changes nothing and is logged without the address.
- Withdrawing or restriction ends all memberships and requests. If the person was the creator, the longest-standing member becomes the creator and is told in the app; with nobody left the family closes.

- [ ] **Step 1: Failing tests:** the approved five steps end to end; a wrong, old, replaced and ended link give identical answers, also in time taken within the test's tolerance; 20 previews a minute per address, then 429; the token is in no log line, audit row, error or `Location` header (search the captured logs); declined people cannot ask again with that link but can with a new one; removing someone replaces the link; approving someone who is no longer `ready` returns 409 and ends the request; every email body equals the fixed text.
- [ ] **Step 2: Run, implement, run. Commit** `feat: create, join and leave families`.

### Task 9: How we are related, blocks and alerts

**Files:** `apps/api/src/family/{people.service,blocks.controller,alerts.service}.ts`, migration `<timestamp>_family_answers`, `packages/domain/src/family.ts`, tests `apps/api/tests/{related,blocks,family}.test.ts`

**Interfaces:**

- `PUT families/people/:userId/relationship { type: RelationshipType | "not_sure" | null, biologicalLink?: boolean | null }`; `GET families/people/:userId` → mine, theirs (type only), `suggested` (the inverse of theirs, never saved by itself). One row per direction; both people must be connected now.
- `PUT families/people/:userId/mute { muted }`: works without a relationship.
- `POST blocks { userId }`, `GET blocks`, `DELETE blocks/:userId`. `POST families/preview` adds `someoneYouBlocked: boolean` for a signed-in person. After an approval, a member who blocked the new person gets the notice `blocked_person_joined`.
- Alerts: recipients come from `connected_people()`. Relationship wording only when both types are each other's inverse, otherwise the `general_family` wording. The rules on blood relation from step 1 (never learnable by the other person) stay as they are.

- [ ] **Step 1: Failing tests:** two members without an answer can alert each other and read "a family member"; "my mother" one-sided uses the general wording, confirmed uses the named one; a blocked person cannot be alerted, with the same answer as a stranger; compare every answer each person receives before and after a block: the blocked person's answers differ only by the missing person; unblocking restores.
- [ ] **Step 2: Run, implement, run. Commit** `feat: relationships by agreement, blocking, and alerts within families`.

### Task 10: Move old connections, remove one-to-one invites

**Files:** migration `<timestamp>_connections_to_families`, `apps/api/tests/family-migration.test.ts`; delete the invite routes, service parts, functions, SDK methods, `apps/web/src/app/accept/**`; `apps/mobile/src/screens/FamilyScreen.tsx`

- [ ] **Step 1: Failing migration tests** on old data of every kind: a two-way pair becomes one `proposed` family named "Family" with two `proposed` members, created by the invite's sender or, if unknown, the person of the older row; one-sided rows stay as notes; a pair with two relationship types becomes one family and keeps one answer each; open invites end; grants are unchanged and give nothing.
- [ ] **Step 2: Agreeing:** a `proposed` member sees the family's name and the other's name only, as before, and "Agree" (with the `family_name_age` text) or "Decline". Ages appear, and the family opens, when both have agreed.
- [ ] **Step 3: `/accept/<token>`** shows "This kind of invite has ended. Ask for a family link." The phone's Family screen says the same feature is on the website, with a button.
- [ ] **Step 4: No leftovers:** a test fails if `FamilyInvite` is read anywhere but the migration. The table stays, empty of open invites, until a later release drops it. Commit `feat: one way to connect`.

### Task 11: Family pages, scanning and the family step

**Files:**

- Create: `apps/web/src/app/(gated)/family/[id]/page.tsx`, `(gated)/family/new/page.tsx`, `apps/web/src/app/join/page.tsx`, `apps/web/src/app/(setup)/setup/family/page.tsx`, `apps/web/src/lib/{join-link,scan-code}.tsx`, `apps/web/e2e/{families,scan,family-block}.spec.ts`
- Modify: `(gated)/family/page.tsx`, `home/page.tsx`, `apps/web/package.json` (`jsqr`), `packages/copy`

**Interfaces:**

- `takeJoinToken(): string | null` reads `location.hash`, clears it with `history.replaceState`, and keeps it in `sessionStorage` under `familia.join`. `forgetJoinToken()` runs on use, decline, "Not now" and sign-out. `RemoveOldTokens` must not remove it.
- `readJoinLink(text: string): string | null` accepts only this site's own origin, path `/join` and a well-formed token.
- `<ScanCode onLink>` asks for the camera after a tap, decodes in the page, and stops the camera when it closes, finds a code or the page is hidden. The paste field is always there.

- [ ] **Step 1: Failing browser tests:** create, show the QR code, and join from another browser that has no account: preview, sign-up with a reload in between, back at the Family step, agree, wait; the creator approves; both see name and age, and nothing else. The same by scanning, with Chromium's fake camera playing a drawn code. A code from another site is refused by name of the problem. Camera refused: the paste field works. The token appears in no request address (record all requests of the context). Leave, remove, hand over, close, block, each with its confirmation. "Not now" leads on.
- [ ] **Step 2: Run, implement, run.** The Family page shows families, requests, alerts and inbox; a family's page shows people, "How are you related?", the link and QR code for the creator, and Leave. Home shows "Someone asked to join" and the other notices.
- [ ] **Step 3: Wording test:** no family text contains a promise about seeing records; the block text states both limits of section 6.3.
- [ ] **Step 4: Run with `FAMILY_ENABLED=0`:** no tab, no step, `/join` says that families are not available. Commit `feat: create and join families by link or code`.

**Part 2b gate:** merge, all checks, browser tests, a security review of the whole part, pull request updated. The owner can create a family and join it from a phone.

---

## Part 2c: Records and health questions

### Task 12: Records API

**Files:**

- Create: `apps/api/src/health-records/{allergies,immunizations,visits}.{controller,service}.ts`, `record-changes.ts`, `packages/domain/src/sensitive-words.ts`, migration `<timestamp>_record_editing`, `apps/api/tests/{records-new,record-editing,sensitive}.test.ts`
- Modify: `dto.ts`, `record-rows.ts`, `{conditions,medications}.service.ts`, `vault` DTO, `packages/sdk`, isolation tests

**Interfaces:**

- `health/{allergies,immunizations,visits}`: list, get, create, change, delete, shaped like `health/conditions`. Domain types unchanged, except `Allergy.severity` becomes nullable: empty is "not said".
- The five record types gain `originalValues Json?` and `changedByUserAt DateTime?`. The first change of a record whose `source` is not `manual` stores the old values of the changed fields. Lists return `changedByUser: boolean`, never the values; `GET /:id` returns them.
- `sensitivity` accepted on create and change: `standard` or `sensitive`; `highly_sensitive` records from elsewhere are not lowered by accident. Status has no default any more: creating without one is 400, and "Not sure" is `unknown`.
- `looksSensitive(...texts: (string | null | undefined)[]): boolean`: whole words, no matter the case or accents.
- `DELETE` removes the row. `record.deleted` in the audit trail has ID and kind only.

- Every optional field can be cleared: `null` in a change empties it, a missing key leaves it.
- A visit's time keeps the offset it was given: `Encounter` gains `startOffsetMinutes Int?` and `endOffsetMinutes Int?`, because the time column drops it and a late visit could move to another day.

- [ ] **Step 1: Failing tests:** each new type through create, list, change, delete and FHIR and back; a removed record gives 404 on change (Review Focus 5); year-only dates stay year-only; a change of an imported record keeps its first original through a second change; `looksSensitive("Sertraline 50 mg")`, `("HIV")`, `("Dépression")` are true and `("archive")`, `("shiver")` false; person B cannot reach any of it.
- [ ] **Step 2: Migration:** delete conditions and medications whose last `record.soft_deleted` audit entry is not followed by a `record.updated` one; mark existing records with `looksSensitive` as `sensitive`, through a one-off script that the release notes name, because the word list is code; `User.sensitiveNoticeAt` lets the website tell the person once. Tests for a removed, a removed and edited, and an untouched record.
- [ ] **Step 3: Run, implement, run. Commit** `feat: allergies, vaccines and visits, and records that can be corrected`.

### Task 13: Record pages

**Files:** `apps/web/src/app/(app)/records/[kind]/{page,new/page,[id]/page,[id]/edit/page}.tsx`, `apps/web/src/lib/records/{fields,record-form,partial-date,sensitive-switch}.tsx`, `apps/web/e2e/records-pages.spec.ts`; `/health` page removed

**Interfaces:** `RECORD_FIELDS: Record<RecordKind, FieldSpec[]>` with `RecordKind = "conditions" | "medications" | "allergies" | "vaccines" | "visits"` drives one form for add and edit. `<PartialDate>` gives year, month, day or "I don't know". Forms use `useDraft("record:" + kind + ":" + (id ?? "new"))`.

- [ ] **Step 1: Failing browser tests,** for every kind at 375px: add with only the name (and the type for an allergy), correct, remove with confirmation; nothing unsaid is shown or stored; current and past are apart, and "Not sure" is among the current ones, marked; going back to the list and into the form keeps the text; typing "HIV" turns the switch on visibly, turning it off stays off while typing on; a sensitive record is "Sensitive condition" in the list until tapped, and only counted on Home; saving a record that was removed in another tab says so.
- [ ] **Step 2: Run, implement, run. Commit** `feat: pages for every health record`.

### Task 14: Health profile and FHIR

**Files:**

- Create: `packages/domain/src/health-profile.ts`, `packages/fhir/src/{family-history,observation,screening-answers,no-known}.ts`, `apps/api/src/health-profile/*`, migration `<timestamp>_health_profile`, tests in each
- Modify: `packages/fhir/src/{bundle,index}.ts`, CI validator samples, invariants tests

**Interfaces:**

- `Answer<T> = { state: "answered"; value: T; at: string } | { state: "unknown" | "declined"; at: string }`; a missing key is "not answered".
- `HealthAnswers` (zod): `sexAtBirth`, `organs: Organ[]` (`cervix`, `uterus`, `ovaries`, `breasts`, `prostate`), `heightCm`, `weightKg`, `noAllergies`, `noMedications`, `noConditions` (`true` only), `smoking { status: "never" | "former" | "current"; perDay?; years?; stopped?: PartialDate }`, `hadCancer { had: boolean; which?: string[] }`, `riskGene { has: boolean; which?: string }`, `familyHistoryNone`. Typed units are kept beside height and weight as `{ value, unit }`.
- `HealthProfile { profileId unique, answers Json, seenScreens Int[], promptDismissedAt? }`; `FamilyHistoryEntry { id, profileId, relative, condition: "breast" | "ovarian" | "colorectal", ageAtDiagnosis? }`. `sexAtBirth` is stored on `User` only, as today.
- `GET health-profile`; `PATCH health-profile { answers?, clear?: Key[], seen?: number, dismissPrompt?: true }`; `family-history` create, change, delete.
- Saving `noAllergies` while a current allergy exists: 409 `has_records`. Creating an allergy removes `noAllergies` in the same transaction; same for the other two.
- FHIR both ways: `FamilyMemberHistory`; `Observation` for smoking, height, weight; `AllergyIntolerance` "No known allergy"; `QuestionnaireResponse` for the rest, with "unknown" and "declined" kept apart. Families are not in any export.

- A record read from a document that nobody has checked yet is left out of every FHIR export.

- [ ] **Step 1: Failing tests:** every state of every answer through API, FHIR and back; the bundle passes the validator; a statement and an allergy created at the same moment never both remain; an answer of cancer creates no condition; no answer reaches a log or audit row.
- [ ] **Step 2: Run, implement, run. Commit** `feat: health profile`.

### Task 15: Sign-up stage "Your health"

**Files:** `apps/web/src/app/(setup)/setup/health/[screen]/page.tsx`, `(setup)/setup/done/page.tsx`, `apps/web/src/lib/health-screens.tsx`, `(app)/me/health/page.tsx`, `home/page.tsx`, `apps/web/e2e/health-setup.spec.ts`

**Interfaces:** `HEALTH_SCREENS` lists the seven screens of section 5.2 in order, each with `answered(profile, records): boolean`. `nextScreen(profile): number | "done"`: the first not seen, then the first skipped, else done.

- [ ] **Step 1: Failing browser tests:** all seven answered; all skipped, then the database holds no answer and Home says "0 of 7"; Finish later on screen 3, continue on another browser at screen 4, then the skipped ones; Back keeps typed text; organs are filled in from sex at birth, editable, and saved only on Continue; each screen shows why it asks; "Add this to your conditions too" opens the filled form and saves nothing by itself; the last screen offers the second sign-in step; dismissing the Home card leaves the questions in Me.
- [ ] **Step 2: Run, implement, run.** The full flow with a few answers takes under five minutes at 375px by the test's count of screens and fields, and by one manual run that is timed in the report.
- [ ] **Step 3: Commit** `feat: guided sign-up, stage two`.

### Task 16: Doctor PDF

**Files:** `apps/api/src/exports/{packet.service,dto}.ts`, `apps/web/src/app/(app)/packet/page.tsx`, their tests

**Interfaces:** `POST exports/doctor-packet { reason?, sections, includeSensitive: { kind, id }[] }`; `GET exports/doctor-packet/sensitive` → the sensitive items a person may add, cancer and gene answers among them.

- [ ] **Step 1: Failing tests** that read the PDF's text: allergies, vaccines, visits, smoking and family history are there; "No known allergies, said by the patient on <date>"; with nothing said about allergies, "Allergies: not recorded"; sensitive items only when chosen one by one; if any are left out, the page tells the person, and the PDF says "This summary may not be complete." That sentence is also there when a whole section was left out, so it does not hint at sensitive items; nothing about families.
- [ ] **Step 2: Run, implement, run.** The note at the top of `packet.service.ts` about missing sections goes. Commit `feat: a doctor summary that is complete, or says that it is not`.

**Part 2c gate:** merge, all checks, browser tests, FHIR validator, then the final review of the whole step against sections 2 and 13 of the design.

## What the owner supplies

| What                                     | Needed before         |
| ---------------------------------------- | --------------------- |
| Support email address                    | Testers use part 2a   |
| Whether anyone has a real account today  | Any of this goes live |
| Legal texts approved by a privacy lawyer | Real users            |
