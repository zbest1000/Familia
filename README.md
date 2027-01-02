# FAMILIA

A private place for your own health records, on the web and on your phone. You keep your conditions, medications, documents and daily check-ins in one place, see every time someone reads or changes them, and print a short summary for your doctor. No ads, no trackers, and nothing is loaded from other sites.

The name is not final. Every place that shows it to a person takes it from `APP_NAME` in `packages/copy/src/app-name.ts`, so changing that line changes it everywhere.

## What works now

|                                                            | Website | Phone app |
| ---------------------------------------------------------- | ------- | --------- |
| Sign up with a code sent by email                          | yes     | no        |
| Sign in with a code sent by email                          | yes     | yes       |
| Second sign-in step: a code from an authenticator app      | yes     | yes       |
| See your current medications                               | yes     | yes       |
| See your conditions, allergies, vaccines and visits        | yes     | yes       |
| Type in lab results, and see a test over time as a chart   | yes     | yes       |
| Add, change and delete health records                      | yes     | yes       |
| See and search all of it in one timeline                   | yes     | yes       |
| Mark a record as sensitive, so that lists hide its name    | yes     | yes       |
| Daily check-in                                             | yes     | yes       |
| See, correct and delete your check-ins, and count them     | yes     | yes       |
| Upload documents, and have their text read by a worker     | yes     | yes       |
| Print a summary for a doctor (PDF)                         | yes     | yes       |
| Show a doctor chosen records with a link and a code        | yes     | yes       |
| Connect a health system                                    | yes     | no        |
| Bring in its records, and check each one                   | yes     | yes       |
| Activity log: every time someone reads or changes them     | yes     | yes       |
| See where you are signed in, and sign out of other devices | yes     | yes       |

The second step is optional. A summary for a doctor also needs a new code when the last one is more than five minutes old.

Family features are on: people in one family can send each other alerts, which arrive in an inbox. **Being connected shares no health records**: they see each other's name and age, what they are to each other, and the alerts they send. Each person can say whether they are related by blood; nobody else is shown the answer. Two people whom an invite connected before there were families get a proposed family, which opens once both agree. On the website, anyone can start a family, also while they sign up, and let people in with a link or its QR code: whoever manages the family approves each one. Members can leave, block someone and mute their alerts. The phone app has all of this too, except that accounts are made on the website. `FAMILY_ENABLED=0` turns it all off, for the API, the web server and the notifier together. Then its API routes do not exist, `/family` and `/inbox` lead to the home page, old invite links say that sharing is not available yet, and no family notification is sent. Nothing is deleted, so it all comes back when the setting is on again.

## What is not built

- Exporting all your data, and deleting your account in the app. Until then support deletes an account when its owner asks: see "Deleting an account" in `deploy/k8s/README.md`. Build both before many people use the app.
- A way back in for someone who loses both their authenticator app and their recovery codes. The page says so before they turn it on.
- Changing or deleting a document.
- Lab results in the summary for a doctor.
- Signing up in the phone app, and starting a connection to a hospital there. Both open the website.
- A connection to a real hospital or laboratory. The website can connect to one and bring in records, also lab results, but no company has registered this app yet, and it was tested only with a stand-in. See [Connecting hospitals and laboratories](docs/connecting-health-systems.md).
- Using the text read from a document. The worker finds possible records in it, and the API can accept them, but no screen shows them.
- Opening an uploaded document again without S3 storage. The website asks the API for a link to it, and with local storage there is none.
- Choosing what to share with relatives. Older sharing choices are kept in the database and give no access.
- Push notifications and family emails. The notifier only writes a log line. Sign-in codes are sent, by the API.
- Importing in the background, and from wearables whose data is not in Apple Health or Health Connect. The phone app brings in numbers from those two when it opens, and `services/ingest` is a skeleton.
- Reminders that are sent, such as for a dose, a refill or a checkup. The website only shows what is due when someone opens it.
- Insights. The website counts and draws what someone entered, and never says what it means.
- Languages other than English.

## Repo layout

```
Familia/
├── apps/
│   ├── mobile/        React Native (Expo) — phone app
│   ├── web/           Next.js — website, and the only way browsers reach the API
│   └── api/           NestJS — REST API
├── packages/
│   ├── tokens/        design tokens (single source for native + web)
│   ├── domain/        shared types + zod schemas
│   ├── checkups/        which checkups are due, with the source of each rule
│   ├── consent-engine/  access decision function (single source of truth)
│   ├── state-machines/  consent, alert, co-manager lifecycles
│   ├── sdk/           typed API client used by both apps
│   ├── copy/          texts people see, and the app's name
│   ├── audit/         audit log writer interface
│   ├── crypto/        encryption helpers
│   ├── extraction/    finds conditions, medications and so on in document text
│   ├── fhir/          converts records to and from FHIR R4
│   ├── observability/ OpenTelemetry setup
│   ├── ui-mobile/     React Native components
│   ├── ui-web/        React components
│   ├── testing/       shared fixtures, factories, hostile-family checklists
│   ├── tsconfig/      shared TypeScript configs
│   └── eslint-config/ shared lint rules
├── services/
│   ├── notifier/      notifications: logs them, sends nothing yet
│   ├── ingest/        wearable import: a skeleton
│   └── ocr-pipeline/  reads the text of uploaded documents
├── docs/              planning pack: the first plan, not what is built
│   └── superpowers/   the current design, roadmap and step plans
├── initial idea docs/ original concept pack
├── deploy/            Kubernetes manifests, database logins, image checks
├── tools/             seed data, checks of the release files
├── docker-compose.yml local dev stack: Postgres + Redis + LocalStack
└── ...
```

## Where to start

Start with the current plan: the [design](docs/superpowers/specs/2026-12-26-personal-health-core-design.md), the [roadmap](docs/superpowers/plans/2026-12-26-personal-health-core-roadmap.md) with the list of what must be done before launch, and step 2, which is next: its [design](docs/superpowers/specs/2026-12-26-step-2-shell-profile-family-design.md) and [plan](docs/superpowers/plans/2026-12-26-step-2-shell-profile-family.md). Then, for background:

- **Product**: [docs/00_README.md](docs/00_README.md) → personas → task flows
- **Engineering**: [docs/15_REPO_SCAFFOLDING.md](docs/15_REPO_SCAFFOLDING.md) → [docs/13_API_STATE_MACHINES.md](docs/13_API_STATE_MACHINES.md) → [docs/16_RESILIENCE_AND_DISTRIBUTED_ARCHITECTURE.md](docs/16_RESILIENCE_AND_DISTRIBUTED_ARCHITECTURE.md)
- **Design**: [docs/01_PERSONAS.md](docs/01_PERSONAS.md) → [docs/02_INFORMATION_ARCHITECTURE.md](docs/02_INFORMATION_ARCHITECTURE.md) → [docs/12_COMPONENT_INVENTORY.md](docs/12_COMPONENT_INVENTORY.md)
- **Privacy / Trust & Safety**: [docs/05_PERMISSION_MATRIX.md](docs/05_PERMISSION_MATRIX.md) → [docs/08_TRUST_AND_SAFETY.md](docs/08_TRUST_AND_SAFETY.md) → [docs/14_TEST_STRATEGY.md](docs/14_TEST_STRATEGY.md)

- **Releases**: [deploy/k8s/README.md](deploy/k8s/README.md)

The planning pack describes the family product as first planned. Since then the owner has decided: a person's own health comes first, families are a visible feature of their own, joining a family shares no health data, the website comes before the phone app, and pain is scored from 0 to 10. Where the pack differs from the design and roadmap, those two win. This file says what the app does now.

## Local development

You need Node 22.15 or later, pnpm 9.12 and Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm dev:up        # Postgres, Redis and LocalStack in Docker
pnpm build         # the apps use the built packages
pnpm --filter @familia/api prisma:migrate:dev
pnpm dev:seed      # made-up people, from docs/01_PERSONAS.md
pnpm dev:api       # http://localhost:3000
pnpm dev:web       # http://localhost:3001
pnpm dev:mobile    # Expo
```

Uploaded files go to `apps/api/tmp/uploads`, because the example file names no S3 bucket. Their text is read by the document worker. Without it, uploads are saved and wait. Start it from the top folder, and give it the same folder as the API:

```bash
NODE_ENV=development \
  WORKER_DATABASE_URL=postgres://familia_worker_dev:familia@localhost:5432/familia_dev \
  LOCAL_STORAGE_ROOT="$PWD/apps/api/tmp/uploads" \
  pnpm --filter @familia/service-ocr-pipeline dev
```

Without `NODE_ENV=development` it expects live settings and stops. So does the notifier: `NODE_ENV=development pnpm --filter @familia/service-notifier dev`.

After an upload, the Documents page says "Text read" once the worker is done. Load the page again to see it.

To sign in as one of the made-up people, enter their first name in small letters followed by `@familia-dev.example.com`, such as `maya@familia-dev.example.com`. The code appears in the API's output.

If the API says that it cannot sign in to the database, your Postgres volume may be older than its three restricted users. This adds them, and is safe to repeat:

```bash
docker compose exec postgres \
  psql -U familia -d familia_dev -f /docker-entrypoint-initdb.d/zz-dev-roles.sql
```

`localhost` in the phone app's settings means the phone itself, so it only works in the iOS simulator. For an Android emulator, set `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3000`. For a real phone on the same network, use your computer's address there.

To try the second sign-in step, or to keep insurance member IDs, first set `FIELD_KEYS` in `apps/api/.env`. Without it the API makes a new key at each start. Then nobody who turned the step on can sign in, and the member IDs that were saved can't be read and must be typed again.

With `DEV_PRINT_OTP=1`, as in the example file, the API prints its codes instead of emailing them, and sends no other email. So the email about a new device, and the ones about the second step with its undo link, never arrive. Do not use Safari with a local website: it refuses the secure cookie over plain HTTP.

## Checks

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm build
pnpm test && pnpm test:invariants         # need Postgres and Redis
pnpm check:repo                           # release files, and that every test suite runs
pnpm --filter @familia/web exec playwright install chromium   # once
pnpm --filter @familia/web test:e2e       # real browser, API and production build
```

CI runs all of them. Next.js, Turborepo, Expo and Prisma do not report to their makers when you start them with these commands, or with `pnpm turbo`, `pnpm expo` in `apps/mobile` and `pnpm prisma` in `apps/api`. `pnpm exec` and `npx` go around that.

## Settings

Each server reads its settings when it starts. Outside `NODE_ENV=development` and `test`, every server refuses to start if a needed one is missing or unsafe, and names it without its value. The example files explain each one.

The legal texts in `packages/copy/src/legal.ts` are drafts until a privacy lawyer has approved them. Until then the API and the web server only start outside development with `TESTERS_ONLY=1`, as a test version, and every page of the website says so. People can sign up for it and use their own data.

| Where                              | Settings                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [API](apps/api/README.md#settings) | see there                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [Web server](apps/web/README.md)   | `API_INTERNAL_URL`, `WEB_PROXY_SECRET`, `TRUSTED_PROXY_HOPS`, `API_STALL_SECONDS`, `FAMILY_ENABLED`, `SUPPORT_EMAIL`, `TESTERS_ONLY`, `NODE_ENV`, and `PORT` and `HOSTNAME` from Next.js                                                                                                                                                                                                                                                           |
| `services/notifier`                | `REDIS_URL`, `FAMILY_ENABLED`, `NODE_ENV`                                                                                                                                                                                                                                                                                                                                                                                                          |
| `services/ocr-pipeline`            | `NODE_ENV`, `WORKER_DATABASE_URL`, `REDIS_URL`, `OCR_QUEUE_NAME`, `S3_REGION`, `S3_BUCKET`, `S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `LOCAL_STORAGE_ROOT`                                                                                                                                                                                                                                                                      |
| `services/ingest`                  | `REDIS_URL`, `NODE_ENV`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| API, notifier and document worker  | optional tracing: `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG`, `OTEL_LOG_LEVEL`, `OTEL_SERVICE_NAME`, `OTEL_SERVICE_NAMESPACE`, `POD_NAME`, `POD_NAMESPACE`, `NODE_NAME`. `OTEL_RESOURCE_ATTRIBUTES` is made from these, so a value of your own is replaced. Nothing is sent without an endpoint, and then only what `packages/observability/src/harmless.ts` lists: nothing about a person, and no log lines. |
| `packages/crypto`                  | `FIELD_KEYS`, which the API reads: the keys that encrypt the secrets of authenticator apps and insurance member IDs. Needed in production. Losing them locks out everyone who uses the second step, and the member IDs must be typed again.                                                                                                                                                                                                        |
| `tools/seed`                       | `MIGRATION_DATABASE_URL`, `FAMILIA_SEED_OK`                                                                                                                                                                                                                                                                                                                                                                                                        |
| [Phone app](apps/mobile/README.md) | `EXPO_PUBLIC_ENV`, `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_WEB_BASE_URL`, `EXPO_PUBLIC_SUPPORT_EMAIL`. In development the addresses default to `extra` in `apps/mobile/app.json`. For preview and production they are in `apps/mobile/eas.json`, where `app-staging.familia.example.com` is only an example.                                                                                                                                      |

## Built with

| Layer        | Choice                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Phone app    | React Native (Expo), TypeScript                                                                                                         |
| Website      | Next.js 15 (App Router), React 19, TypeScript, Tailwind                                                                                 |
| API          | Node 22, NestJS, PostgreSQL through Prisma, Redis, BullMQ                                                                               |
| Documents    | S3, or a local folder in development. Text is read with tesseract.js and PDF.js.                                                        |
| Signing in   | Emailed codes through Amazon SES, and an authenticator app as an optional second step. A cookie for browsers, bearer tokens for phones. |
| Data privacy | Postgres row-level security, one restricted login per server, an activity log                                                           |
| CI           | GitHub Actions                                                                                                                          |

If the document worker or the notifier is down, the app keeps working: uploads are saved and read later.

## License

TBD. This is private, pre-launch source. Do not redistribute.
