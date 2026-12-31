# @familia/api

The backend API: NestJS, Prisma, Postgres, Redis and BullMQ.

| Routes                                                                                        | For                                                                         |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `/auth/*`                                                                                     | sign-up and sign-in codes, the second step, phone tokens, signed-in devices |
| `/web/auth/*`                                                                                 | the website's sign-up and session cookies                                   |
| `/users/me`                                                                                   | the signed-in person, `familyEnabled` and `testersOnly`                     |
| `/account`, `/account/setup`, `/account/consents`                                             | finishing and changing an account, and agreeing to our texts                |
| `/account/sensitive-notice`                                                                   | `DELETE`: the person has seen that records were marked as sensitive         |
| `/health/conditions`, `/medications`, `/allergies`, `/immunizations`, `/visits`, `/check-ins` | health records                                                              |
| `/health/measurements`                                                                        | weight, blood pressure and resting heart rate over time                     |
| `/health/care-team`                                                                           | the people and places that care for the person                              |
| `/health/insurance-plans`                                                                     | insurance plans, and `GET …/:id/photos/:side`: a photo of the card          |
| `/health/lab-results`                                                                         | results of laboratory tests, as the report says them                        |
| `/health-profile`, `/family-history`                                                          | answers to the health questions, and relatives' cancers                     |
| `/cycle`, `/cycle/settings`, `/cycle/days`                                                    | the period calendar, off until the person turns it on                       |
| `/medication-day`                                                                             | dose times, marks, the history of them, and refills                         |
| `/vault/documents`                                                                            | uploaded documents                                                          |
| `/exports/doctor-packet`                                                                      | PDF summary for a doctor, and `GET …/sensitive`: what to choose for it      |
| `/connections/*`                                                                              | connecting other health systems, bringing in records and checking them      |
| `/audit`                                                                                      | the person's activity log                                                   |
| `/checkups`, `/checkups/choices`, `/checkups/done`                                            | which checkups are due, why, and when each was done                         |
| `/wearables/*`                                                                                | what a phone brings in from its health app, and deleting all of it          |
| `/family/*`                                                                                   | relatives, private notes, alerts. Not with `FAMILY_ENABLED=0`.              |
| `/families/*`, `/blocks`, `/notices`                                                          | families, their people, blocks, news about them. Likewise.                  |
| `/sharing/*`                                                                                  | what people share of their health records with family. Likewise.            |
| `/weeks/*`                                                                                    | a pregnancy that a person follows, and its daily check-ins                  |
| `/reminders`, `/reminders/plan`, `/reminders/automatic`, `/reminders/settings`                | what to remind a person of, and when it is due next                         |
| `/guardians/*`                                                                                | teen accounts: a teen's link, a guardian's confirmation, both sides' view   |
| `/health/live`, `/health/ready`, `/health/startup`                                            | checks for the platform                                                     |

Not built: export of all data (also as FHIR), a way in the app to delete an account, push notifications. FHIR records come in only from a connected health system, and none is registered yet: see [Connected health systems](#connected-health-systems).

## Family features

`AppModule.forEnvironment()` adds `FamilyModule` unless `FAMILY_ENABLED` is 0. Off, its routes get the same 404 as any unknown route, signed in or not. Put anything new for families in that module, so that the setting covers it. Nothing is deleted while it is off. `ConsentService` finds no grants yet, so nobody can read another person's records either way. When it does, it must ignore them while the setting is off. Set it to the same value for the web server and the notifier, and restart all three.

## Sharing records with family

By choice, and nothing by default. `src/family/sharing.service.ts` calls the functions in `20261231264100_family_sharing`. The tables `SharingChoice`, `SharingIncluded` and `SharingItem` have no grants, so nothing else can read or write them.

- **Kinds.** Only those in `SHARED_KINDS` (`@familia/domain`), and a CHECK in the database has the same list. The period calendar, pregnancies, documents and health answers are not in it. For a new kind, add it to both lists, to `app.shared_records()` and to the activity log.
- **Who counts.** `app.sharing_between()` alone decides. A choice for one person counts instead of those for the families, also if it is empty. A choice for a family is for the members whom the page named (`SharingIncluded`), so someone who joins later, or comes back, sees nothing yet.
- **Sensitive records** are never part of a kind. `SharingItem` has those chosen one by one, for one person. One that is deleted, made standard or no longer current leaves the choice (`end_item_sharing`), so if it is sensitive or current again, it is hidden until they choose it anew. `app.can_be_shared()` is the one rule for what is current.
- **Notes**, and the reasons for visits and medications, only if the person chose notes too. The reader is not told that something was left out.
- **Ending.** A block, or no family in common any more, deletes what the two shared, in both directions (`app.revoke_between`). Nobody is told, and nothing brings it back.
- **Reading.** `app.read_shared()` gives one kind, only what is current and checked, without IDs, and writes `sharing.viewed` into the owner's log in the same transaction. A stranger, a block, a kind that isn't shared and a person who is gone all get the same 404. `preview` uses the same function for the records, so the owner sees exactly what the other one would. A record that nobody confirmed, or whose status nobody stated, has `marks` that say so (`recordMarks`), and the page shows them. So does one that a doctor wrote through a visit share, also a measurement (`measurementMarks`).
- Whom and what a request is about is in its body, never in its address.

## Settings

`.env.example` explains them. **Bold** ones are needed in production.

| Setting                                              | Default                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| `NODE_ENV`                                           | anything but `development` or `test` counts as production                      |
| `PORT`                                               | 3000                                                                           |
| **`DATABASE_URL`**, **`SYSTEM_DATABASE_URL`**        |                                                                                |
| **`REDIS_URL`**                                      | `redis://localhost:6379`, outside production                                   |
| **`WEB_ORIGINS`**, **`WEB_PROXY_SECRET`**            |                                                                                |
| `TRUSTED_PROXY_HOPS`                                 | 0                                                                              |
| **`FIELD_KEYS`**                                     | a new key at each start, outside production. See `packages/crypto/README.md`.  |
| **`JWT_SECRET`**, **`OTP_SECRET`**                   |                                                                                |
| `JWT_ACCESS_TTL_SECONDS`, `JWT_REFRESH_TTL_SECONDS`  | 15 minutes, 30 days                                                            |
| `DEV_PRINT_OTP`                                      | off. Not allowed in production.                                                |
| **`SES_REGION`**, **`SES_FROM_ADDRESS`**             | The address only: the name is `APP_NAME`.                                      |
| **`AWS_ACCESS_KEY_ID`**, **`AWS_SECRET_ACCESS_KEY`** | For SES and S3.                                                                |
| **`S3_REGION`**, **`S3_BUCKET`**                     | outside production, a local folder: `LOCAL_STORAGE_ROOT` or `./tmp/uploads`    |
| `S3_ENDPOINT`                                        | Amazon S3. Only for another service like it.                                   |
| `OCR_QUEUE_NAME`                                     | `ocr-extraction`                                                               |
| `REMINDER_QUEUE_NAME`                                | `reminders`                                                                    |
| `FAMILY_ENABLED`                                     | on                                                                             |
| **`SUPPORT_EMAIL`**                                  | The address that people write to for help.                                     |
| `OPEN_COUNTRIES`                                     | `US`. The countries where people can sign up, such as `US,DE`.                 |
| `CONNECT_SYSTEMS`, `CONNECT_<ID>_*`                  | none. See `docs/connecting-health-systems.md`.                                 |
| `GOOGLE_WALLET_*`, `APPLE_WALLET_*`                  | none. See `docs/wallet-cards.md`.                                              |
| `TESTERS_ONLY`                                       | off. On, this is a test version, and production starts with draft legal texts. |
| `LOG_LEVEL`                                          | `info`                                                                         |
| `MIGRATION_DATABASE_URL`                             | Migrations and tests only.                                                     |

The `OTEL_*`, `POD_*` and `NODE_NAME` settings for tracing are in the main README. `ANTHROPIC_API_KEY`, `APNS_*` and `FCM_*` in `.env.example` are not read yet.

## Database access

- A signed-in user: `UserDbService`, the only way to query. `run(userId, (tx) => …)` saves: it holds the account's state until the end of the transaction, and refuses with 403 `account_not_ready` if the person has withdrawn or was restricted since the request started. `read` only reads, without a lock. It can add audit entries, and the database refuses raw SQL in it that saves something. If raw SQL in it fails, so does the whole `read`, also if you catch the error, because its audit entries are gone. `runWithAccount` is `run` for a change of the person's own `User` row, which it locks for that. `runForAnyAccount` checks nothing, for an account that is not ready; `tests/account-state.test.ts` lists its uses. Row-level security limits each query to that user's rows, and no user means no rows.
- Steps that involve another person's rows, such as reading a relative's name: a function in the `app` schema (`SELECT … FROM app.connected_people()`). Each one runs as the owner of the tables, so it must check `app.current_user_id()` itself. See `prisma/migrations/20261227010000_rls_complete`.
- Families: only through the functions in `prisma/migrations/20261228200010_families` and the later migrations that replace or add some. They decide what one person learns about another, and refuse with the same answer whatever the reason. They write the audit entries for the grants they revoke, so the caller writes none.
- A block ends all sharing between the two at once, in both directions, and undoing it does not bring it back (`app.revoke_between`). The log then says the same as when someone leaves, and nothing is left to end when one of them leaves later. Whoever builds sharing must refuse it between two people with a block, with the answer for a stranger.
- Someone who left is shown for 30 days by the name that they had then, which `app.end_membership` keeps in `FamilyMember`. Never show or save their name of today: a block that is made later takes the kept one too. The sweep deletes it with `app.forget_names_of_former_members()`.
- Names of people and families have no line breaks, control or direction characters, or others that nobody can see. `hasHiddenCharacters` in `@familia/domain` has the rule and `app.family_name()` the same one, and a test compares them. Names from before that stay as they are and are shown as they are. Only a new alert leaves such characters out of the sender's name, as our words come after it.
- An offer to take over (`offeredToUserId`) is shown to the creator only, and a no gives them the notice `handover_declined`. Both are the same with a block between the two, because a missing one would show it. `DELETE /families/:id/handover` takes the offer back: whoever was asked is not told, and `app.end_offer` marks a notice of it that they have not seen as seen. It gives 204 also if no offer is open, and 404 once they have accepted.
- Old connections: `20261228500000_connections_to_families` made a `proposed` family of each two people whom an invite had connected. It connects nobody until both agree (`app.agree_to_family`). Until then they see each other's name only, and what they said about each other stays unused. Someone who agreed is a `member` there without a `joinedAt`, which the family gets when it opens. An agreement counts only while the texts that they agreed to then still do (`app.still_agrees`), and ends when they get into their tenth family. Neither depends on the other person, who could otherwise be found out.
- Private notes: what someone said before that about a person who said nothing about them, or whom they could not become a family with. They are in a table of their own, `PrivateNote`, which only their author can read. No function in the database may read it. `relatedUserId` there is for going back to the release before, and the API never returns it.
- Old invites: the table `FamilyInvite` is no longer read. A later release drops it.
- How two people are related, muting and blocks: only through `app.set_relationship`, `app.set_muted`, `app.block_person` and `app.unblock_person`. The other person gets the type of relationship and nothing else. A mute, a block and an answer about blood must not show in any answer, error, count, log or notice that they get. `FirstBlock` keeps who of two people ever blocked the other first. While that person has a block, the other is not warned about them, except as manager (`app.may_warn`), so that nobody can look for someone by blocking back. Nor is someone who was in the family before, so that nobody can by leaving it. `tests/blocks.test.ts` compares all that each person gets with and without a block, and fails for a family route that is not in its list.
- The family tree (`GET /families/:id/tree`) is each person's own view: only what they and each other person said about each other. Never show someone what two others said, and no blood answer or mute. Nobody with a block is in it, also not a manager whose name can still be seen elsewhere.
- Alerts go only to people from `app.alert_recipients()`. The API knows there who muted the sender: such an alert is saved as `muted`, and the recipient never sees it. The sender's answer, list and log are as for any other.
- An alert always has the sender's name. Old ones may have another `disclosureMode`, which the inbox still respects.
- `app.alert_limit` counts what someone sent in the last 24 hours: 5 alerts to one person and 20 in all, and apart from those 3 and 10 with the type `emergency` (`ALERT_LIMITS` in `@familia/domain`). `app.lock_my_alerts` first makes alerts of the same person wait for each other. If anyone is at their limit, nothing is sent, and 409 `too_many_alerts` has a `message`, `nextAt`, and in `recipientUserIds` who to leave out, or nobody if the limit is that for all. Muted alerts count too, and someone who can't get one is refused before anything is counted, so the answer shows neither a mute nor a block.
- The inbox has the newest 20 urgent and 20 other alerts of each sender, so nobody can push out what someone else sent.
- An alert that is read while there is a block is saved in `readUnseenAt`, which only the recipient sees, also after the block is undone.
- `POST /families` and `POST /family/alerts` take a `draftId`, a random UUID, as `POST /health/check-ins` does. The same one again from the same person gets the first answer and changes nothing: no second alert, notice, email or push, also when the limit is used up. The answer about an alert then has `repeated: true`, and `sentAt` is when it was sent. A family that is closed or left by then gives 409 `family_ended`. Look for the draft first, before anything that could refuse.
- Locks last until the transaction ends, and everyone takes them in this order. Otherwise two transactions can wait for each other, and Postgres ends one with an error.
  1. The person's own row in `User`. `run` locks it before `fn` starts, so that the account stays ready. Withdrawing and restricting take a stronger lock on it, in `runForAnyAccount`. No transaction locks another person's row.
  2. One person's families, and the alerts they send (`app.lock_person`). Agreeing to a proposed family locks both people's, in the order of their IDs.
  3. `Family` rows, in the order of their IDs.
  4. Pairs of people (`app.lock_two_people`), in the order of their IDs.
  5. The ID of a late action (`rememberAction`), and then the health record that changes, and after it the person's own `Profile` row, for what may not stand beside what in the health answers. The trigger on the records takes that one itself.

  The functions for families take 2 to 4 themselves. So a transaction calls at most one of those that change something, or several for the same family, and locks no pair before it. A transaction that withdraws a consent or restricts an account then calls `app.leave_all_families()`: an approval at the same moment does not see the withdrawal, and this waits for it.

- Deleting an account: only `app.delete_account(id, email)`, which the operator runs as the owner of the tables. No role of the API may, and there is no route for it. The steps are in `deploy/k8s/README.md`. A closed family whose creator is gone has no `creatorUserId`. **Everything that says something about a person must go with their `User` row**, by a foreign key or in that function. `tests/delete-account.test.ts` fills every table and fails for a new one until it has something of the person.
- `app.address_for_request()` gives an email address, and only in the transaction that made or approved the request. Send the email after that transaction, and never put the address in an answer or a log line.
- The tests in `tests/invariants` fail until every new table has a fixture, every new or changed policy is in the reviewed list, and every route that takes an ID, a query or a body has an entry. A new ID field in an existing query or body is not noticed, so add its check by hand.
- Before a user is known (`auth/`), the readiness check (`health/`) and the sweep, which works for nobody in particular (`sweep/`): `SystemDbService`. Its database role can't reach health data. The sweep gets the IDs of waiting documents from functions in the database that show nothing else. ESLint and Nest modules keep it out of the rest of the API.
- The API does not start if either database user is a superuser, can bypass row-level security or owns a table, itself or through a role it belongs to. Each user must belong to its own group role (`familia_app` or `familia_system`) and to no other one of ours.
- Pass `tx` to `AuditService.write`, so the change and its audit entry succeed or fail together.
- Call file storage, queues and email outside `run`.

## Sessions

- Phones send bearer tokens. Browsers send the `__Host-session` cookie, which `/web/auth/*` sets. A request with both is refused, and neither kind of token works in place of the other.
- A web session ends 30 days after its last use. The API decides that. The cookie has the same 30 days and is sent again at each renewal, at most every 5 minutes.
- `AuthGuard` runs `CsrfGuard` for every change made with the cookie: it needs `X-Requested-With: familia` and an `Origin` from `WEB_ORIGINS`. A route that takes the cookie without `AuthGuard` must use `CsrfGuard` itself.
- With the cookie, `AuthGuard` also needs `X-Familia-Person`, the ID of the person that the page was opened for. Without it the answer is 400 `person_required`, and with someone else's 409 `other_person`, before anything else happens. Only `GET /users/me` works without it, marked with `@PersonMayBeUnknown()`. A test goes through all routes.
- `AuthGuard` then refuses an account that is not ready with 403 `account_not_ready` and its `state`: `restricted`, `needs_details` (no birth date or country), `consent_withdrawn`, `needs_consent` or `needs_guardian`. `src/account/account-state.ts` decides, from what is read together with the session. A route is refused unless it, or its controller, says `@AllowUnfinished()` and `tests/account-state.test.ts` lists it. Only sign-in, sign-out, devices, `GET /users/me`, `POST /account/setup`, the agreements and the teen's side of `/guardians` do.
- Only `app.restrict_my_account(reason)` sets `User.restrictedReason`. The app's database role can't change that column, so it can't lift a restriction. A new column on `User` needs its own `GRANT UPDATE (column)`.
- `app.account_state()` says the same in the database, for the document worker, the sweep and messages about alerts. `tests/account-state.test.ts` compares the two in every combination. The versions of the legal texts that count come from `countingVersions()` in `@familia/copy` only.
- Agreements to our legal texts are in `ConsentRecord`. Only `app.accept_consent()` and `app.withdraw_consent()` write it, for the current user. On the sign-in connection, set `app.current_user_id` first, in the same transaction. They take any version, so call `requireNewest()` before them. `family_name_age` is saved only when someone creates a family, asks to join one or agrees to a proposed one, in the same transaction. `DELETE /account/consents/family_name_age` withdraws it, also while family features are off. Withdrawing it or `health_data`, and a restriction, leave all families.
- Someone signs up in the browser in two steps. `POST /web/auth/signup/confirm` takes the emailed code and sets the `__Host-signup` cookie for 30 minutes. Only its hash is stored, as an `AuthChallenge` with the purpose `signup_confirmed`. `POST /web/auth/signup/complete` takes the address that the page shows, the details and agreements, and makes the account, its profile, the agreements, the audit entries and the first session in one transaction. Until then there is no account. If the cookie is for another address, because another tab confirmed one, the answer is 409 `signup_replaced`, and that sign-up stays as it is.
- Someone who is under 18 or in a country that is not open gets 403 `adults_only` or `country_closed`. Nothing they entered is kept, and they need a new code to try again. Delete all confirmations of that address, and never set their `consumedAt`: that would allow one more wrong guess. In `POST /account/setup`, the same people get a `restrictedReason`, and their birth date is removed.
- The country is checked once. Someone who moves later keeps their account, and their units.
- Teen accounts (`src/guardian`). Someone from 13 to 17 signs up like anyone else, and their account is `needs_guardian` until an adult with a finished account confirms it with the link that the teen made. The ages, the countries and what is off for teens are in `teen.ts` of `@familia/domain`, and nowhere else. Until a lawyer has looked at them, teens can sign up only with `TESTERS_ONLY=1`. The migration `teen_accounts` checks both sides again, with the same ages.
- A guardian sees a teen's name, age and emergency card, and only the functions of that migration read those. Every opening of the card is in the teen's log. Anything more is what the teen chose to share with them in a family, as with anyone else. `GET /guardians` names those kinds in `shares` (`whatTeenSharesWithGuardian`, which asks `app.my_teen_shares()`), and the guardian reads them with `POST /sharing/read`. Never give a guardian more for being the guardian.
- When a guardian ends the link, withdraws, is restricted, deletes their account, or turns out to be under 18, the teen's account is `needs_guardian` again, and they get a notice and an email. For what no request did (an account deleted by hand, a birth date corrected by hand), the notice has `emailDue` and the sweep sends the email. On the 18th birthday, in the teen's own time zone, the sweep ends the link, both get a notice, and what they are to each other is saved if neither has said so. If they share no family, one is proposed. While family features are off, `GuardianLink.familyDue` keeps that part for later. The account does not wait for the sweep: its state is worked out from the date of birth each time.
- A pause does not end memberships: people in the teen's families still see their name and age, and the alerts they got. The teen can leave all families at once with `DELETE /account/consents/family_name_age`, and withdraw `health_data`, also while paused. The website opens `/me/privacy`, `/me/security` and `/me/sessions` for that.
- What stops an account that is not ready: `AuthGuard` for every request, and the database for everything that saves (`app.lock_my_account_if_ready()`), for emergency cards and for a guardian's view. **Reads are stopped by `AuthGuard` alone**: `UserDbService.read()` and `snapshot()` do not look at the state, for a teen without a guardian as for everyone else. So never let a route that reads health data say `@AllowUnfinished()`.
- A person's name and birth date are also on their own `Profile`. Change them only through `AccountService`, which locks the person's `User` row first and checks the state itself. `run` can't: two changes of that row would wait for each other.
- The web server forwards only the routes listed in `apps/web/src/lib/api-proxy.ts`. Add a new route there if the website needs it.

## Sign-in codes and logs

- An error of a Redis library can hold the password, and so can one of a queue. Give each connection, queue and worker an `error` listener that logs only the message.
- No log line may contain an email address, code, token, email body or health content. The same goes for audit metadata. `tests/logging.test.ts` checks the main flows.
- An unexpected error leaves one line, `request failed`, with its class and code, the pattern of the route and an ID, which the answer has in `X-Request-Id`. Never add its message, stack or `meta`: they can quote what a person entered.
- A request body that cannot be read (too large, broken, of the wrong kind) is the sender's mistake: a 4xx and no log line. `src/common/refused-body.ts` decides that right behind the parser. For a route with a file, use its `UploadInterceptor`.
- The database cannot store the character U+0000, or half of a surrogate pair, in a text. `src/common/storable-text.pipe.ts` refuses both in what a controller gets from `@Body()`, `@Query()` and `@Param()`, and `UploadInterceptor` in the name and type of a file. A value that a route reads in another way, such as from `@Req()`, does not pass through it.
- `DEV_PRINT_OTP=1` prints codes instead of emailing them, for local development. The API refuses to start with it in production.
- `NODE_ENV` must be `development` or `test` to relax the startup checks. Anything else, or nothing, counts as production, which needs settings for email and S3, `SUPPORT_EMAIL`, legal texts that are not drafts (or `TESTERS_ONLY=1`), `REDIS_URL`, `WEB_ORIGINS`, `FIELD_KEYS`, and a `JWT_SECRET`, `OTP_SECRET` and `WEB_PROXY_SECRET` of at least 32 characters each, all different. See `.env.example`.
- Store and compare email addresses only as `EmailAddress` (`@familia/domain`) returns them. The database refuses others.
- After 30 wrong guesses for one address in a day, its codes have 12 characters instead of eight digits. No response may show this.
- The sweep (`src/sweep`) deletes the rows of `AuthChallenge` once no limit counts them, because they hold addresses, also of people without an account: a confirmed email when its 30 minutes are over, an emailed code after 25 hours, anything else after 8 days. `app.delete_old_codes()` decides that. The sweep runs every 10 minutes, so they go at most that much later. If you make a limit count for longer, change the function too, or people get more guesses. The sweep also deletes what is kept of actions from a watch or Siri after 30 days, and the kept names of people who left a family 30 days ago.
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

## Records

- A new record needs a status, because nobody else can say it: `unknown` is "not sure". In a change, null empties a field and a missing one stays as it is.
- A form gives a new record a random `draftId` and sends the same one until it hears that the record is saved. So a lost answer never makes a second copy: the repeat gets the record that is there. If that says something else, nothing is changed: 409 `already_saved`, with the `id` of the saved one. It may be a correction, or another record typed over the first, and only the person knows. The ID is unique for each person, never returned, and ignored in a change.
- A change can say which version it was made from: `ifUpdatedAt`, the `updatedAt` of the record that the person looked at. If the record was changed since, nothing is saved: 409 `changed_since`, with the record as it is now in `current`. Every change makes `updatedAt` later, so it is exact. A change without `ifUpdatedAt` is always saved, for older clients.
- A check-in is corrected with the same `ifUpdatedAt`, and keeps `scoredAt`, when it was done. `POST /health/check-ins` with the `draftId` of a saved one is a correction too, by the form that made it, until it is corrected by ID. After that, other answers with that `draftId` change nothing: 409 `already_saved`, with the `id` and, as `current`, the saved check-in. The form may not know of the correction, and only the person knows which one to keep.
- A check-in from a watch says when it was done: `answeredAt`, only with a `draftId`, and at most 8 days ago. Up to 5 minutes ahead counts as now. Its `draftId` is kept in `LateAction` too (see [Doses](#doses)), so it does not come back after it was deleted: 409 `was_removed`.
- Lists have the sensitive records last, by when they were added. Among the others, their place in the order of names or dates would hint at what they hide.
- `DELETE /health/…/:id?permanent=true` removes the row for good. Without `permanent=true` it changes nothing and gets 400 `permanent_required`: older clients used `DELETE` to mark something as over, which is a change of its `status`. The activity log keeps the ID and kind.
- An end before the start gets 400: `resolved` and `onset` of a condition, `stopDate` and `startDate` of a medication, `endTime` and `startTime` of a visit. So does a date in the future for the `onset` of a condition, or for the `administeredAt` of a vaccine that is `completed`. Only what is known of a date counts, and the day may have begun anywhere on earth. What a source sent is not checked, unless the person changes it.
- An entry `record.updated` in the audit trail names the fields that changed, not those that were sent.
- The first change of a record that did not come from the person keeps what the changed fields said, in `originalValues`. This is as private as the record itself: only `GET /health/…/:id` returns it. Lists have `changedByUser` instead. It never goes into logs, the audit trail, FHIR or the doctor packet.
- A visit's time keeps the offset that it was given with, in `startOffsetMinutes` and `endOffsetMinutes`. The API returns both as one text, such as `2025-03-04T23:30:00.000-05:00`.
- `sensitivity` is `standard` or `sensitive`. A record can come from elsewhere as `highly_sensitive`. Sending `sensitive` leaves it so, and only `standard` lowers it. The original value then stays in `originalValues`, and `sensitive` brings it back. `changedByUser` does not count this switch.
- **Send `sensitivity` only from a form that shows the switch**, and then always, also if the person left it as it was. It means that they made the choice, which `sensitivityChosen` keeps and the API does not return. Any other change leaves the key out, such as "Mark as completed" or a form without the switch.
- The word list in `packages/domain/src/sensitive-words.ts` only suggests. `src/scripts/mark-sensitive.ts` uses it once, as the database owner, for the records without such a choice: see `deploy/k8s/README.md`.
- An insurance member ID that can't be decrypted, such as after its key was lost, is `null` with `memberIdUnreadable: true`, and the rest of the plan stays as it is. Leave `memberId` out of a change unless the person typed a new one: `null` deletes what is saved.

## Health answers

- `GET /health-profile` returns every answer, the family history and the screens that were shown. An answer is `answered`, `unknown` or `declined`. One that is missing was not answered. Never treat two of these as the same.
- `PATCH /health-profile` takes `answers`, `clear`, `seen` and `dismissPrompt`, saves all of it or nothing, and returns the whole. **Send only what the person changed**, or one tab undoes another. `since` has the `at` of the answers that the page knows, or null: if one is another by now, the answer is 409 `changed_since` and nothing is saved. More years of smoking than the person's age, or an end before their birth, is 422 `impossible`. Sending the same answer again does no harm: it gets the new date, because the person said it again.
- Height and weight are saved as typed (`typed`), with the metric value beside it. Show and export `typed`.
- Sex at birth is one of the answers here, but is on `User`, as before.
- "I have no known allergies" (and medications, conditions) can't stand beside a current record of that kind, nor can "I don't know" or "I'd rather not say". "None of my relatives had it" can't stand beside a relative's cancer either, but those two can: they are about the others. So the first relative that is added, and the last that is removed, take back one of those two, and the page asks again. The rule is `isCurrent` in `@familia/domain` and `app.is_against_none` in the database; a test compares them. The answer gets 409 `has_records`. A record that is added, imported or made current again ends the answer instead, in a trigger, whoever saves it. Deleting the record does not bring the answer back.
- **The person learns that an answer ended.** The request that saved the record gets `endedAnswers`. If the record came from elsewhere, `GET /health-profile` lists the answer in `endedAnswers` until `PATCH` names it in `endedSeen`, or it is answered again. A new route that saves such a record returns `withEndedAnswers(tx, record)`.
- `POST /family-history` takes a `draftId`, a random ID that the form keeps. Sent again, it changes nothing and returns the entry as it is now, or 409 `draft_used` if that was deleted. `usedDrafts` holds the last 200 numbers, from when they were saved. Every other change that the audit trail notes adds a random one, so neither a number nor how many there are says that there was an entry. There can be 50 entries (409 `too_many_entries`). Relatives have no name here and no link to family members in the app, and nobody else in a family can read this.
- The activity log says that health answers were viewed or changed, and not which. **Family history is written as a change of the answers**, also when an entry is added or deleted, because an entry exists only if there was a cancer. Nothing is written when a record ends an answer.
- **The activity log never says that someone has a period calendar.** Reading `/cycle` is `record.read`. Saving a day, deleting one or all, and changing the settings are all `record.updated`, with empty metadata. So the log, which is permanent, names neither the calendar, nor the day, nor a deletion. Keep it so.
- `HealthProfileService.importAnswers` keeps the dates that answers have elsewhere, and never replaces a newer one. A day stays a day (`at: "2020-05-04"`), and what the person typed on that day, anywhere on earth, wins over it. What was not saved is in `skipped`, with the reason `older`, `unclear` (a day that can be the same one or the next), `future`, `no_date`, `impossible` or `has_records`. Heights and weights keep all their decimals; two is the limit for typing only. It is for an importer. Never offer a date in a public route.
- The FHIR form is in `packages/fhir/README.md`.

## Connected health systems

`src/connect`: the person signs in at a hospital or laboratory (SMART on FHIR), and we read their records there. What to ask each company for is in `docs/connecting-health-systems.md`. Without `CONNECT_SYSTEMS` nothing is offered.

- Allergies, medications, conditions, vaccines, visits and laboratory results come in. `import-kinds.ts` has one entry for each kind. A new kind also needs its scope in `DEFAULT_SCOPES`.
- Each record is saved as `fhir_import_pending` until the person says that it is right. Anything that uses records must ask `isUncheckedSource`, and leave these out or mark them. One that changes there afterwards waits again.
- Whatever could not be read is counted by kind, and the page says so. Only what we did not ask for is left out without a word: an Observation of another category than `laboratory`.
- A laboratory result without a value can't be read, unless it was cancelled or taken back. The panel is not read, because only a DiagnosticReport has it.
- A connection from before a scope was added doesn't have it. That kind is then in `notRead` until the person signs in there again.

## Doses

`src/medication-day`, with the rules in `medication-day.ts` of `@familia/domain`.

- A dose has the day and the time that the clock shows, such as `2026-03-08T08:00`, without a time zone. So 8 o'clock stays 8 o'clock on a trip and when the clocks change. `timeZone` in a request is where the browser is, and says what day it is. If it is missing or unknown, that of the account counts.
- Doses are not saved, only marks. The doses of a day are worked out from the `MedicationSchedule` rows. New dose times end the old row and begin another, so past days stay as they were. If the old one began today and nothing was marked, it was a slip, and it is deleted.
- A schedule begins by the clock where the person is then (`timeZone`), and ends by the clock where they are at the end (`endedTimeZone`), which can be somewhere else. Without an `endedTimeZone`, that of the beginning counts.
- When a medication is not `active` or `unknown` any more, its schedule ends. `PATCH /health/medications/:id` does it with the `timeZone` in the request, or else that of the account. For any other change, a trigger does it with that of the account. The schedule does not come back by itself: the page offers the last one to save again.
- A dose without a mark is `open` on its day and `not_recorded` after it. Never call it missed: nobody knows. Nothing counts how many were taken.
- A mark is for a dose that there is, today or before, or for one taken as needed at the moment of the request. Its `draftId` makes a repeat harmless.
- The refill date is what the person entered, or an estimate from how many there were when they counted. In the estimate each dose counts as taken unless it is marked as skipped.
- `POST /medication-day/actions` marks all doses of one time that was pressed on a watch or said to Siri: `{ id, at, medicationIds, state, timeZone }`. It can arrive days later, so what is there stays: it only marks doses without a mark, and says for each what became of it (`LateDose` in `@familia/domain`). `timeZone` is where the device was at the press. Here it is required, and one that is unknown gets 400 before anything is remembered. The clock of the device may be up to 5 minutes ahead of ours, so a dose of the next day counts from 11:55 PM on.
- `LateAction` keeps the `id` of each of these for 30 days, and nothing about what it was. After that the sweep deletes it (`app.delete_old_late_actions()`). A second copy changes nothing and gets what is there now. `rememberAction` comes first in the transaction, so that a copy, or the undo, waits for the first one.
- `POST /medication-day/actions/undo` with that `id` deletes only the marks with this `actionId`. Whoever changes a mark clears it. `changed` says that nothing was left to undo. If only some of the doses were changed, `removed` is true and `changed` is not: we keep no number of doses, so ask for the doses to see them. An undo that comes before its mark is kept too, and then the mark saves nothing.
- `GET /medication-day/coming` has the doses with a time from yesterday on, without names, and today and the days after it (`days`, 3 without it, at most 7). There, and only there, a dose of yesterday without a mark is `open` until 4:00 AM (`firstOpenDoseDay`). Asking leaves no entry in the activity log, because a phone does it by itself.
- Marks are of the daily journal, like check-ins: only the person sees them, and they are not in the doctor packet or in FHIR.
- Nothing here sends a notification: see [Reminders](#reminders). Nothing checks medications against each other.

## Care team

- Visits and medications name people and places as text. Nothing in the database links them to `CareTeamMember`: the website shows those that say the same name, apart from spaces and capital letters. So removing someone changes no record.
- At most one is the primary one, by an index. Saving another one as that takes it from the first, in the same transaction. Adding and changing use `runWithAccount`, so two at once wait for each other.
- `portalUrl` becomes a link, so only `webAddress` in `@familia/domain` may make it, and the database refuses anything but `http` and `https`.

## Checkups

- The rules and the schedule are in `packages/checkups`. Nothing about what is due is saved: `GET /checkups` works it out each time from the health answers, the family history, the country and what the person said about each checkup.
- **A rule that no doctor has reviewed is sent only with `TESTERS_ONLY=1`**, and `hasUnreviewed`, and `isReviewed` of each checkup, tell the page to say so. `suggestions` says why there are none: `not_reviewed`, or `other_country` outside the US. What the person recorded is always there.
- Every route returns the whole list. Which checkup it is about is in the body, and never in an address, unless it is the random ID of a row.
- `POST /checkups` and `POST /checkups/done` take a `draftId`. Sent again with the same content, they add nothing. With other content the answer is 409 `already_saved`.
- Sexual health checkups are only in the list after `PATCH /checkups/choices` with `isOn`. Turned off, their dates are kept.
- The audit trail gets the same entry for every change, `record.updated` with the kind `checkups`. It never says which checkup it was, or that the choice about sexual health changed.

## Reminders

`src/reminders`, with the rules in `reminders.ts` of `@familia/domain`.

- A person makes reminders to walk, to stand, to drink water, to take a break, or with a text of their own, at set times or every so many minutes between two times. Three automatic ones take their times from the records: `dose`, `checkup` and `visit`. `PATCH /reminders/automatic` turns those on or off.
- Every change returns the whole list. The audit trail says that a reminder changed, and never which kind it was.
- Times are what the clock shows, like dose times. For the emails they become moments in the time zone of `ReminderSettings`, which comes from the browser with the first reminder. After that only `PATCH /reminders/settings` changes it. When the clocks change, a time that is skipped comes an hour later, and one that comes twice counts once.
- The other parts of the API don't know of the reminders: when one is due is worked out from the records each time. So a change of a dose time or a visit needs nothing here.
- Each checkup that is due or overdue comes once, at 9:00 on the first morning on which it is due, or on the next morning if it is due already. As it stays due, `checkupDays` in `ReminderSettings` keeps on which day each comes. The emails and the plan for the phone save it, for the checkups that are in the plan. The page doesn't. A checkup with a new date comes again, and turning the reminder on, or its email, begins anew.

### Emails

- The only delivery from the server. **Off until the person turns it on for each reminder** (`byEmail`). `PATCH /reminders/settings` with `emails: false` turns all of them off.
- An email names only the kinds, such as "Time for a dose.". Never put in what the person wrote, a medication, a checkup or a visit: `EmailService.sendReminder` takes kinds and nothing else.
- Every minute, each API server asks the database whose `lookAt` is over (`src/sweep/reminder-clock.service.ts`, `app.reminders_to_look_at()`) and adds a job for each to the queue `reminders`, at most one for each person. Any API server does the jobs (`ReminderMailService`), because `services/notifier` has neither the database nor email.
- The job moves `lookedUntil` on in the transaction that says what is due, and sends one email for all of it after that. So nothing is sent twice. **An email that fails is not tried again.**
- What is late is dropped: after 15 minutes, for a dose after 60, for a checkup or a visit after 12 hours (`LATEST_MINUTES`). Nothing from before a reminder was made, changed or turned on is sent.
- Without an email service (see `DEV_PRINT_OTP`) nothing is sent. The API doesn't print them.

### For the phone app

An app shows the reminders itself, as local notifications. It asks for what to plan:

```ts
const plan: ReminderPlan = await api.getReminderPlan({ timeZone: "America/New_York", days: 7 });
// GET /v1/reminders/plan?timeZone=America/New_York&days=7
{
  timeZone: "America/New_York",
  until: "2027-01-04T15:00:00.000Z",
  planned: [
    {
      id: "0b0e…@2026-12-29T08:00", // the same each time, for the ID of the notification
      reminderId: "0b0e…",
      kind: "water", // walk, stand, water, break, own, dose, checkup, visit
      text: null, // what the person wrote, for `own` only
      at: "2026-12-29T13:00:00.000Z",
      local: "2026-12-29T08:00",
    },
  ],
}
```

- `planned` is in order and has at most 64, which is all that iOS keeps. Nothing else is due before `until`, so ask again before that. `days` is 1 to 14, and 7 without it. `until` is null if no reminder is on.
- Checkups and visits are few and can be far ahead: `onceDays`, 1 to 365, is for them, and is `days` without it. Up to 20 of the 64 are kept for them, so they can be there for after `until`.
- Replace all that was planned with the answer. Ask when the app opens, when the time zone of the phone changes, and after any change of a reminder, a dose, a medication, a checkup or a visit.
- It has every reminder that is on, whether or not it is also emailed. Doses that are marked are not in it. It never says which medicine, checkup or visit it is.
- `text` can be about the person's health. Show it on a locked phone only if they chose that.
- Asking leaves no entry in the activity log.

## Pregnancy

`src/pregnancy` keeps the dates of a pregnancy and one check-in for each day. Only the person can
read them, and nothing else uses them: not the doctor packet, not the family pages. The routes are
called `/weeks`, and the activity log only says "a record", because addresses and log entries stay
in places where a pregnancy must not be named. Home gets the due date only if the person turned it
on. The weeks are worked out in `packages/domain/src/pregnancy.ts`. The lists of tests and warning
signs there have not been reviewed by a doctor, so the site shows them only with `TESTERS_ONLY`.

## Doctor packet

A doctor may decide by it. So it must never look as if there were nothing where something may be missing.

- `POST /exports/doctor-packet` takes `reason`, `sections` and `includeSensitive`. Sections that are missing from the list are left out, and the PDF names them. Any other key gets 400, so that an older client doesn't believe that something was left out.
- `GET /exports/doctor-packet/sensitive` lists what is sensitive, by kind and the day it was added, with the words that the PDF would have. Also among them are the answers about the person's own cancer and genes, and "I'd rather not say" about relatives. The ID of a record or an answer has its version, so it is another one after each change. This list also has the IDs of the records from a document that are unchecked, and tells if the name can't be printed.
- **A sensitive item is in the PDF only if its ID is in `includeSensitive`.** Any other leaves no trace: the PDF is the one that the person would get without that item, and says "This summary may not be complete." It says the same when a section was left out or a record is unchecked, so that nobody can tell which it was. Never add anything that differs between these, such as a number, a gap or a word in the file's properties.
- A chosen ID that isn't theirs, was changed, is gone or never was gets 409 `packet_choice_changed`, which doesn't say which one.
- **`leftOut` is exactly what the person was told is missing**: everything from that list, of the `sections` that they want, that they didn't choose. `nameByHand` is what the list said about the name. If the PDF would lack more or less than that, there is none, but the same 409: an allergy that was marked as sensitive in another tab would be missing without a word, and an item that isn't sensitive any more would be printed though the page calls it left out. Load the list again, show it, and let the person decide. The versions in `leftOut` don't matter. A client that sends no `leftOut` gets the 409 for any item.
- "Not recorded", "the patient doesn't know" and "the patient prefers not to say" are three lines, and none may read as "no". "No known allergies" has its date, and stands there only if there is no current allergy, also counting the hidden and the unchecked ones. If past allergies are printed, the line below says so. If some are left out, only the general sentence does. All of it is read with `UserDbService.snapshot`, as it was at one moment.
- A vaccine that nobody knows to have been given, and a visit with neither a known state nor a date, have a list of their own, as in the app. Among the others, they would look as if they had been given, or were still to come.
- A code has the name of its system, from `codeSystemName` in `@familia/domain`, which the app uses too. Without a known one, the PDF says so. It never shows an address.
- What it never has: check-ins, documents, gender identity, and anything about families. Who prescribed something or saw the patient is there, with its record.
- Everything that a person or another system wrote goes through `Printer` in `src/exports/printable.ts`. The font has Latin, Greek and Cyrillic letters and the usual medical signs. Other text is refused with 422 `packet_unprintable_text` and the `places` where it is: kind, ID, field, and whether it is sensitive, but never the text. A field that no form has says in the PDF that it can't be shown. For the person's own name there is a line to write it by hand. An emoji becomes "[emoji]". Notes keep their lines. Any other field has one line, where a semicolon stands for the end of a line: "Take 1" above "2 weeks" must not become "Take 1 2 weeks".
- Limits: 30 in an hour for each person, counted in the audit trail; one at a time for each person and two at a time on each server (429 `too_many_packets` with `Retry-After`); and 2,000 records (422 `packet_too_large`, never a shorter list). The request can have 256 KB, which is enough to name them all (`MOST_PACKET_REQUEST_BYTES`, for the API and the web server). Drawing gives way to other requests every 10 ms.
- The file has tags for screen readers. Every page has the name, the birth date and "Page 1 of 3", and no entry runs over two pages unless it is longer than one.
- Test it with the text of the finished file (`tests/support/pdf.ts`), not with what the code asked to print.

## Emergency card

- `emergency_cards` has what a person chose (`choice`), and only the IDs of their records. What the card shows is read anew each time, by `app.emergency_card_view` for its person and for a stranger alike. A record that became sensitive stays off until its person adds it again. One that is unchecked can't be chosen, and one that was chosen and has changed at the system that it came from is off until its person has checked it. `toCheck` counts both. The time "last updated" is the later of `updatedAt` (the person saved the card) and `contentChangedAt` (triggers set it when a chosen record, or the name, birth date or country on it, changes or goes). It never goes back.
- `POST /emergency/open` is public and answers everyone alike. The token comes in the body, never in an address, and we keep only its hash. `app.open_emergency_card` is the only way in: it checks the token and the person's agreements, and writes the opening to their activity in the same step. A token that is wrong, off or replaced always gives the same 404.
- `UserDbService.asNobody` runs a query without a person, so row-level security shows it nothing. It is for that function.
- `src/emergency/wallet` makes the cards for Google Wallet and Apple Wallet, only with the settings in `docs/wallet-cards.md`. Google keeps each card and both wallets sync, so **a card has nothing about health**: only the app's name, "Emergency information", the code with its link, and the first name if the person wants it. `wallet/card.ts` is all that may go in. We have only a hash of the code, so the page sends the code right after it was made, and the API takes no other than the person's own of now. Nothing asks Google or Apple anything.
- `GET /emergency/shown` is not in the activity log. A device that has a copy asks for it with each page, and that would bury everything else. `POST /emergency/device`, which begins it, is in the log. `hasSensitiveAllergy` stands beside the card, for the person's own widgets. Never put it into `EmergencyView`, which strangers get.

## Visit shares

What a person lets a doctor see for at most 7 days, without an account, and what the doctor writes back (`src/doctor-access`).

- The link has a random token behind the "#", and the code of 6 digits is said aloud. We keep the hash of the token, and the hash of both together. Both are also there encrypted (`secretEnc`), so that the person can show them again. That goes when the share ends, is locked, or is over and another one is made.
- `POST /doctor-shares/open` and `POST /doctor-shares/notes` are public. The token and the code are in the body each time. `app.doctor_share_of` decides, also about the account, and counts wrong codes: the fifth in a row locks the share for good. Everything that opens nothing gives the same 404. It runs in `UserDbService.asNobody`, and the 404 is thrown only after that, or the count would be lost.
- What the doctor sees is read anew at each opening, as its person, and described by the code for the PDF (`contentOf`). `choice` has only the parts and the IDs of the sensitive records that were chosen one by one. A record that becomes sensitive later drops out. Records that nobody has checked are never in it, and check-ins only as counts. Nothing says that the parts for check-ins and pregnancy exist unless they were chosen. Notes, also those of marked pregnancy check-ins, are shown only with the part `notes`.
- What the doctor writes becomes a `DoctorNote`, and only `app.leave_doctor_notes` can add one. It changes no record. When its person accepts it, it becomes one with the source `clinician_reported`, and never `verificationStatus` confirmed: we don't know who wrote it. The name is on the `DoctorNote` with that `recordId`, and is always shown as not verified. Wherever such a record is shown, it has the mark `fromClinician` (`recordMarks`), whatever its status says: in lists, the timeline, what others see of it, and on the emergency card (`app.emergency_card_view`). If the person changes the record later, it says so (`changedByUser`), also a measurement.
- Each opening, each thing that was written and a lock are in the person's activity without an actor. Nothing there says what was shown.

## When something fails

- Consent is decided in the API itself (`@familia/consent-engine`), with no other service.
- A change and its audit entry are one transaction, so neither is saved without the other.
- Errors never show a stack trace. See `src/common/exceptions.filter.ts`.
- A document is saved even if the queue or its worker is down.
- Every 10 minutes each API server looks for what a stop in the middle of an upload has left (`src/sweep`). Any number of servers can do so at once.
  - A document that has waited to be read for 10 minutes and has no job gets a new one, at most 5 times. After that, or a day after its job was added, the person sees that it could not be read. While Redis is down no turns are used.
  - A file is stored after a row in `PendingUpload`, which goes away together with saving the document. If the row is still there a day later, the file has no document, and the sweep deletes both. `app.delete_account()` adds such rows for the files of an account. It never deletes a file it has no row for, such as one from before this table.
  - It also deletes old sign-in codes: see above.
  - It logs counts only: `codes_deleted`, `names_deleted`, `requeued`, `gave_up`, `failed` for documents that gave an error, `files_deleted`, and `files_left` for files that could not be deleted. If `files_left` keeps coming back, check the API's right to delete from the bucket.

## Local

```bash
cp .env.example .env
pnpm prisma:migrate:dev
pnpm dev
```

If migrating stops with P3009 about `20260427013000_rls_per_user`, that migration failed here before it got a later number. Drop the database and start again, or keep what is in it: `pnpm prisma migrate resolve --rolled-back 20260427013000_rls_per_user`, then migrate again.

Recreate a development or test database that ran this branch's migrations on or before 26 December 2026. `20261227020000_scrub_audit_names`, `20261227060000_connect_only` and `20261227080000_document_sweep` were corrected in place that day. `prisma migrate deploy` does not run them again, but still reports success. The same goes for one that ran those from `20261228200010_families` to `20261228500000_connections_to_families` before they were published on 27 December (commit `58f27dc`). Published migrations stay as they are: a database that ran them needs only `prisma migrate deploy`.

## Tests

Tests run against real Postgres and Redis (`pnpm dev:up`). Each test file makes its own database, with its own restricted login users, on the server in `MIGRATION_DATABASE_URL` (the docker-compose server if unset), and drops it afterwards.

```bash
pnpm --filter "@familia/api^..." build   # once, and after changing a package
pnpm --filter @familia/api test
```

A migration that adds a table must also grant access to it: see `prisma/migrations/20261227000000_roles/migration.sql`.
