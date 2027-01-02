# FAMILIA Kubernetes deployment

Production-shaped manifests for the four FAMILIA services. Targets a
multi-tenant SaaS deployment behind a load balancer on a managed cluster
(EKS, GKE, AKS, or self-hosted) with managed Postgres (Neon), managed Redis
(Upstash), and S3-compatible object storage.

## Topology

```
                     Internet
                         │
                  ┌──────┴──────┐
                  │   nginx     │   ←  cert-manager TLS, per-IP rate limit
                  │  ingress    │
                  └──┬───────┬──┘
                     │       │
        ┌────────────┘       └────────────┐
        │                                 │
   ┌────▼────┐                       ┌────▼────┐
   │  api    │  ←  HPA (CPU, memory) │  web    │  ←  HPA (CPU)
   │ pods x2 │     2-20 replicas     │ pods x2 │     2-10 replicas
   └────┬────┘                       └─────────┘
        │
        ├─► Postgres (Neon)        managed, sslmode=require
        ├─► Redis (Upstash)        managed, rediss://
        ├─► S3                     vault uploads
        ├─► SES                    email
        └─► OTel collector         traces + metrics
                ▲                          ▲
                │                          │
   ┌────────────┴────┐         ┌───────────┴─────┐
   │ ocr-worker pods │         │ notifier pods   │
   │  KEDA 1-20      │         │  KEDA 1-5       │
   │  (queue depth)  │         │  (queue depth)  │
   └─────────────────┘         └─────────────────┘
```

## Prerequisites in the cluster

| Component                     | Why                                                   | Install                                           |
| ----------------------------- | ----------------------------------------------------- | ------------------------------------------------- |
| **NGINX Ingress Controller**  | TLS termination, rate limit, body-size cap            | https://kubernetes.github.io/ingress-nginx/       |
| **cert-manager**              | Automated Let's Encrypt certs                         | https://cert-manager.io                           |
| **External Secrets Operator** | 0.16 or later. Pulls secrets from your secret backend | https://external-secrets.io                       |
| **KEDA**                      | Scales workers on Redis queue depth. See "Not tried"  | https://keda.sh                                   |
| **Metrics Server**            | Powers the HPA                                        | https://github.com/kubernetes-sigs/metrics-server |

You also need:

- A **`SecretStore`** named `familia-secret-store` in the `familia` namespace (so create it after `00-namespace.yaml`) pointed at AWS Secrets Manager / GCP Secret Manager / Vault. It must expose every entry under [Secrets](#secrets).
- **The web app's address** in `WEB_ORIGINS` (`01-configmap.yaml`). It must match the host in `60-ingress.yaml`, or nobody can sign in on the web.
- **Approved legal texts.** The API and the web server do not start while a text in `packages/copy/src/legal.ts` is a draft, which all of them are now. Until they are approved you can open a test version, where people can use their own data: add `TESTERS_ONLY: "1"` to `01-configmap.yaml`. Every page of the website then says that it is a test version.
- **An address that people can write to for help**, from the owner: `SUPPORT_EMAIL` in `01-configmap.yaml`. Without it the API and the web server do not start.
- **The countries where people can sign up**: `OPEN_COUNTRIES` in `01-configmap.yaml`. Each new one needs a privacy review first.
- **Family features** are on. `FAMILY_ENABLED: "0"` in `01-configmap.yaml` turns them off. After a change, restart the API, the web server and the notifier.
- **An address for another S3-compatible service**, only if you do not use Amazon S3: `S3_ENDPOINT` in `01-configmap.yaml`. Outside development, the API and the document worker refuse to start without complete S3 settings.
- **The OpenTelemetry collector** in the namespace `observability`, on port 4318, or change `OTEL_EXPORTER_OTLP_ENDPOINT` in `01-configmap.yaml` and the port and namespace in `70-network-policy.yaml` together. Without one, nothing else breaks.
- A **`ClusterIssuer`** named `letsencrypt-prod` for cert-manager.
- A container registry holding the four images (defaults assume GHCR at `ghcr.io/zbest1000/familia-{api,web,ocr-worker,notifier}`). Replace with your registry in the `image:` fields.

## Secrets

What the secret backend must hold. `02-external-secrets.yaml` says which server gets which: one Secret for each, and the document worker must never receive the API's database URLs.

| Entry                                                                  | What it is                                                                                                                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `familia/prod/migration-database-url`                                  | Postgres, as the owner of the database. For migrations only.                                                                                                             |
| `familia/prod/database-url`                                            | Postgres, as `api_login`                                                                                                                                                 |
| `familia/prod/system-database-url`                                     | Postgres, as `system_login`                                                                                                                                              |
| `familia/prod/worker-database-url`                                     | Postgres, as `worker_login`                                                                                                                                              |
| `familia/prod/redis-url`                                               | `rediss://user:password@host:6379`. In the password, write characters such as `/ ? # % @` in their %XX form.                                                             |
| `familia/prod/redis-address`, `familia/prod/redis-password`            | The same `host:6379` and the same password as it is, without %XX. For KEDA, which cannot read the URL.                                                                   |
| `familia/prod/jwt-secret`                                              | Signs the phone app's tokens. Random, 32 characters or more.                                                                                                             |
| `familia/prod/otp-secret`                                              | Protects saved sign-in codes. Random, 32 characters or more.                                                                                                             |
| `familia/prod/web-proxy-secret`                                        | Proves the web server to the API. Random, 32 characters or more.                                                                                                         |
| `familia/prod/field-keys`                                              | Encrypts single values, such as the secrets of authenticator apps. **If it is lost, everyone who uses the second sign-in step is locked out: back it up.**               |
| `familia/prod/s3-region`, `familia/prod/s3-bucket`                     | Where uploaded documents are kept                                                                                                                                        |
| `familia/prod/aws-access-key-id`, `familia/prod/aws-secret-access-key` | For S3 and SES. In the uploads bucket it must be able to read, write **and delete** objects: the API deletes files that were stored for a document that was never saved. |
| `familia/prod/ses-region`, `familia/prod/ses-from-address`             | For email. The address only, without a name.                                                                                                                             |

- **Random secrets:** use the output of `openssl rand -base64 48`, a new one for each. The API refuses to start if two of them are the same. After changing `web-proxy-secret`, restart the API and the web server: until they agree, all web visitors share one rate limit.
- **field-keys:** `k1:` followed by the output of `openssl rand -base64 32`. To change it, add a new key in two steps, because old and new pods run side by side. First add it at the end (`k1:…,k2:…`) and restart the API, then move it to the front and restart again. Keep the old keys: values encrypted with them are not converted.
- **The three logins** only get access through a group role that the first migration creates. Choose their passwords and save the URLs first, and create the logins after the migration, as in the steps below. Each server refuses to start with the owner, with another server's login, or with a login that has more than one of the roles.

## Build + push images

```bash
# From repo root
docker build -t ghcr.io/zbest1000/familia-api:$TAG          -f apps/api/Dockerfile .
docker build -t ghcr.io/zbest1000/familia-web:$TAG          -f apps/web/Dockerfile .
docker build -t ghcr.io/zbest1000/familia-ocr-worker:$TAG   -f services/ocr-pipeline/Dockerfile .
docker build -t ghcr.io/zbest1000/familia-notifier:$TAG     -f services/notifier/Dockerfile .

docker push ghcr.io/zbest1000/familia-api:$TAG
docker push ghcr.io/zbest1000/familia-web:$TAG
docker push ghcr.io/zbest1000/familia-ocr-worker:$TAG
docker push ghcr.io/zbest1000/familia-notifier:$TAG
```

Then write the tag into the manifests. With `:latest`, a node may keep running the image that it already has:

```bash
sed -i -E "s#(ghcr.io/zbest1000/familia-[a-z-]+):latest#\1:$TAG#" deploy/k8s/*.yaml
```

## First release

For a cluster and a database with nothing in them. Do not apply the whole folder at once: the API would start before its database logins can exist, and stop again and again.

**1. Settings, secrets and network rules.** Fill in the [Secrets](#secrets), and the addresses in `01-configmap.yaml` (`WEB_ORIGINS`, `SUPPORT_EMAIL`) and `60-ingress.yaml`.

```bash
kubectl apply -f deploy/k8s/00-namespace.yaml
```

Now create the `SecretStore` `familia-secret-store`, which must be in that namespace. Without it no Secret gets its values. Then:

```bash
kubectl apply -f deploy/k8s/01-configmap.yaml \
              -f deploy/k8s/02-external-secrets.yaml \
              -f deploy/k8s/70-network-policy.yaml
kubectl -n familia wait --for=condition=Ready externalsecret --all --timeout=120s
```

**2. The database.**

```bash
kubectl apply -f deploy/k8s/10-migrate-job.yaml
kubectl -n familia wait --for=condition=complete job/familia-migrate --timeout=300s
```

**3. The logins**, as the owner of the database, with the passwords that are in the three URLs. The owner needs the right to create roles (`CREATEROLE`), for this and for the first migration:

```sql
CREATE ROLE api_login LOGIN PASSWORD '…' IN ROLE familia_app;       -- database-url
CREATE ROLE system_login LOGIN PASSWORD '…' IN ROLE familia_system; -- system-database-url
CREATE ROLE worker_login LOGIN PASSWORD '…' IN ROLE familia_worker; -- worker-database-url
```

**4. The servers.**

```bash
kubectl apply -f deploy/k8s/20-api-deployment.yaml \
              -f deploy/k8s/21-api-service.yaml \
              -f deploy/k8s/22-api-hpa.yaml \
              -f deploy/k8s/30-web-deployment.yaml \
              -f deploy/k8s/40-ocr-worker-deployment.yaml \
              -f deploy/k8s/41-ocr-worker-keda.yaml \
              -f deploy/k8s/50-notifier-deployment.yaml \
              -f deploy/k8s/60-ingress.yaml \
              -f deploy/k8s/80-pdb.yaml
```

**5.** [Check it](#check-a-release).

## Upgrade to step 1

From the release before step 1 (commit `fb42eac`) to this one. The app is down from step 4 to step 8. Read all of it first.

**1. Ask the owner.** These are the owner's decisions, not yours:

- **Does anyone have a real account?** Go on only if the answer is no. Two migrations clear old answers that nobody gave knowingly: `20261227060000_connect_only` (whether relatives are related by blood; open invites end too) and `20261227070000_check_in_cadence` (every check-in rhythm that says `daily`). To see the accounts, as the owner of the database: `SELECT id, "createdAt" FROM "User" ORDER BY "createdAt";`
- **May the old logs be deleted?** The old release could write sign-in codes to them. Delete nothing, here or at a log service, without the owner's yes.
- **May the live settings change?** `jwt-secret` gets a new value, because the old one may have been seen. People on the phone app then sign in again.

**2. Back up.** Make a copy of the database, for example a Neon branch, or as its owner:

```bash
pg_dump --format=custom --file=familia-before-step-1.dump "$OWNER_DATABASE_URL"
kubectl -n familia get deploy -o custom-columns='NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

Restore it once into an empty database, to be sure that it works. Keep the list of images and the old value of `jwt-secret`: [going back](#going-back) needs them.

**3. Add the new secrets.** The old release does not read them, so it keeps running. See [Secrets](#secrets) for what each one is.

- New: `familia/prod/otp-secret`, `familia/prod/field-keys`, `familia/prod/web-proxy-secret`, `familia/prod/system-database-url`, `familia/prod/worker-database-url`, `familia/prod/redis-address`, `familia/prod/redis-password`.
- `familia/prod/migration-database-url`: the URL that `familia/prod/database-url` has now. That user made the tables, so it owns them.
- Put your own addresses in `01-configmap.yaml` (`WEB_ORIGINS`, `SUPPORT_EMAIL`) and `60-ingress.yaml`, and [the tag of the new images](#build--push-images) in all files.
- Check that `external-secrets.io/v1` is in the output of `kubectl api-versions`. If not, upgrade the operator first.

Do not change `database-url` or `jwt-secret` yet: a pod of the old release that restarts would read them.

**4. Stop the old release.** The old API cannot work with the new database, and the invites that it makes carry answers that nobody gave. The autoscaler leaves a deployment with 0 replicas alone. KEDA might not, so its two objects go; step 8 makes them again.

```bash
kubectl -n familia scale deploy/familia-api deploy/familia-web --replicas=0
kubectl -n familia wait --for=delete pod -l app.kubernetes.io/name=familia-api --timeout=120s
```

Documents may still wait to be read. You need not wait for them: the new API gives each one a new turn, within about ten minutes after it starts. Old jobs do not say whose document it is, so the new worker only throws them away. It must do that before the API starts: see step 8.

```bash
kubectl -n familia delete scaledobject familia-ocr-worker familia-notifier --ignore-not-found
kubectl -n familia scale deploy/familia-ocr-worker deploy/familia-notifier --replicas=0
kubectl -n familia wait --for=delete pod -l app.kubernetes.io/component=worker --timeout=180s
```

If anyone used the app since step 2, back up again now.

**5. Change the settings.** In the secret backend, set `familia/prod/database-url` to the URL of `api_login`, and `familia/prod/jwt-secret` to a new random value. Then:

```bash
kubectl apply -f deploy/k8s/00-namespace.yaml
kubectl apply -f deploy/k8s/01-configmap.yaml \
              -f deploy/k8s/02-external-secrets.yaml \
              -f deploy/k8s/70-network-policy.yaml
# Read the backend now, not within the hour.
kubectl -n familia annotate externalsecret --all force-sync=$(date +%s) --overwrite
kubectl -n familia get externalsecret \
  -o custom-columns='NAME:.metadata.name,READY:.status.conditions[?(@.type=="Ready")].status,READ:.status.refreshTime'
```

Repeat the last command until all six say `True` with a time after your change. The migration waits for ever for a Secret that is missing.

**6. Migrate.**

```bash
kubectl -n familia delete job familia-migrate --ignore-not-found
kubectl apply -f deploy/k8s/10-migrate-job.yaml
kubectl -n familia wait --for=condition=complete job/familia-migrate --timeout=300s
```

If this does not end well, see [When a migration fails](#when-a-migration-fails).

**7. Create the three logins**, with the SQL in step 3 of the [First release](#first-release).

**8. Start this release**, the document worker first:

```bash
kubectl apply -f deploy/k8s/40-ocr-worker-deployment.yaml
kubectl -n familia rollout status deploy/familia-ocr-worker --timeout=600s
redis-cli -u "$REDIS_URL" LLEN bull:ocr-extraction:wait
redis-cli -u "$REDIS_URL" LLEN bull:ocr-extraction:active
redis-cli -u "$REDIS_URL" ZCARD bull:ocr-extraction:delayed
```

Go on when all three numbers are 0, which takes about a minute if the old worker was cut off in the middle of a document. A minute after it starts, the API looks for documents that wait. One whose job was added more than a day ago and is still in the queue is then marked as unreadable, and nobody tries it again. With the old jobs gone, it gets a new one instead.

```bash
kubectl apply -f deploy/k8s/20-api-deployment.yaml \
              -f deploy/k8s/21-api-service.yaml \
              -f deploy/k8s/22-api-hpa.yaml \
              -f deploy/k8s/30-web-deployment.yaml \
              -f deploy/k8s/41-ocr-worker-keda.yaml \
              -f deploy/k8s/50-notifier-deployment.yaml \
              -f deploy/k8s/60-ingress.yaml \
              -f deploy/k8s/80-pdb.yaml
```

**9.** [Check it](#check-a-release). Then delete the old logs, if the owner said yes in step 1. Keep the backup until the owner says otherwise: it holds health data, so store it like the database.

**Not cleaned up:** files in the bucket that lost their document before this release. The API only deletes files that it has a note about, and it writes those from this release on. To find older ones, compare the bucket with `"storageKey"` in the table `"VaultDocument"`. They may hold health data, so what happens to them is the owner's decision.

### Going back

**1. Stop whatever runs.** The document worker of this release may take 390 seconds to finish what it reads, so this waits longer than step 4:

```bash
kubectl -n familia delete scaledobject familia-ocr-worker familia-notifier --ignore-not-found
kubectl -n familia scale deploy --all --replicas=0
kubectl -n familia wait --for=delete pod -l 'app.kubernetes.io/component in (api,web,worker)' --timeout=450s
```

**2. The database.** Until step 6 of the upgrade nothing in it has changed: skip this. From step 6 on, the migrations cannot be undone. Restore the backup into a **new, empty** database:

```bash
pg_restore --no-owner --dbname="$NEW_DATABASE_URL" familia-before-step-1.dump
```

**Everything that people saved since the backup is lost**, so ask the owner first. Leave the migrated database as it is until that is settled.

**3. The settings.** In the secret backend, set `familia/prod/jwt-secret` back to its old value, and `familia/prod/database-url` to its old value or, after step 2, to the URL of the new database's owner. Then:

```bash
git worktree add ../familia-before fb42eac
# Put the images from step 2 of the upgrade in ../familia-before/deploy/k8s, then:
kubectl apply -f ../familia-before/deploy/k8s/01-configmap.yaml \
              -f ../familia-before/deploy/k8s/02-external-secrets.yaml
kubectl -n familia annotate externalsecret --all force-sync=$(date +%s) --overwrite
kubectl -n familia get externalsecret \
  -o custom-columns='NAME:.metadata.name,READY:.status.conditions[?(@.type=="Ready")].status,READ:.status.refreshTime'
```

Repeat the last command until `familia-secrets` says `True` with a time after your change. **Do not go on before that:** the old API would start with the URL of the migrated database. The old `02-external-secrets.yaml` says `external-secrets.io/v1beta1`. If the operator no longer has that version, change it to `v1` in the copy.

**4. Start the old servers.**

```bash
kubectl apply -f ../familia-before/deploy/k8s/20-api-deployment.yaml \
              -f ../familia-before/deploy/k8s/30-web-deployment.yaml \
              -f ../familia-before/deploy/k8s/40-ocr-worker-deployment.yaml \
              -f ../familia-before/deploy/k8s/41-ocr-worker-keda.yaml \
              -f ../familia-before/deploy/k8s/50-notifier-deployment.yaml
```

## Later releases

Read the release notes first: some migrations need the API stopped, as in step 4 above. Put your own addresses and [the tag of the new images](#build--push-images) in the files, and back up the database. Then run the three blocks **one at a time**. Go on only when the last line is what is written below the block.

**1. Settings.** Without this a running cluster keeps its old ones, such as `FAMILY_ENABLED` "0". The pods read them when they are replaced in block 3.

```bash
kubectl apply -f deploy/k8s/00-namespace.yaml
kubectl apply -f deploy/k8s/01-configmap.yaml \
              -f deploy/k8s/02-external-secrets.yaml \
              -f deploy/k8s/70-network-policy.yaml
kubectl -n familia wait --for=condition=Ready externalsecret --all --timeout=120s
```

It must say `condition met` for all six. If one is missing, `kubectl -n familia describe externalsecret` says why.

**2. Migrate.** The old Job may still be there: it is removed a day after it ended.

```bash
kubectl -n familia delete job familia-migrate --ignore-not-found
kubectl apply -f deploy/k8s/10-migrate-job.yaml
kubectl -n familia wait --for=condition=complete job/familia-migrate --timeout=300s
```

It must say `job.batch/familia-migrate condition met`. **If it says `timed out` or anything else, stop here:** the new servers must not start on a database that is not migrated. See [When a migration fails](#when-a-migration-fails).

**3. Start the servers.**

```bash
kubectl apply -f deploy/k8s/20-api-deployment.yaml \
              -f deploy/k8s/21-api-service.yaml \
              -f deploy/k8s/22-api-hpa.yaml \
              -f deploy/k8s/30-web-deployment.yaml \
              -f deploy/k8s/40-ocr-worker-deployment.yaml \
              -f deploy/k8s/41-ocr-worker-keda.yaml \
              -f deploy/k8s/50-notifier-deployment.yaml \
              -f deploy/k8s/60-ingress.yaml \
              -f deploy/k8s/80-pdb.yaml
```

**For step 2, this is not enough:** see [Upgrade to step 2](#upgrade-to-step-2).

Then [check it](#check-a-release). A change of `01-configmap.yaml` or of a secret alone restarts nothing: use `kubectl -n familia rollout restart deploy`.

## Upgrade to step 2

From step 1 to the release with families, health questions and records that can be corrected, whose last migration is `20261228720010_check_in_tries`. The app is down from step 1 to step 4. Read all of it first, with [going back](#going-back-from-step-2).

**Before you stop anything**, prepare the files, because the new servers refuse to start without these:

- In `01-configmap.yaml`: `SUPPORT_EMAIL`, `WEB_ORIGINS`, and `OPEN_COUNTRIES`, the countries where people can sign up. Also `S3_ENDPOINT`, if you do not use Amazon S3: the file of this release has it empty. In `60-ingress.yaml`: your own addresses.
- [The tag of the new images](#build--push-images) in all files.
- The legal texts in `packages/copy/src/legal.ts` must be the final ones when you build the images. While one says `draft: true`, the API and the web server stop at once, unless `01-configmap.yaml` has `TESTERS_ONLY: "1"` for a test version.

**1. Stop the old release.** The old API cannot work with the new database: the migration drops functions that it calls, such as `app.relatives()`, and takes away its access to `FamilyInvite`. So the rollout above, where old servers run until the new ones are ready, would give errors to everyone who opens the family page or an invite. The autoscaler leaves a deployment with 0 replicas alone. The workers write to the database too, so they stop as well. KEDA might start them again, so its two objects go; step 4 makes them again. The document worker may take 390 seconds to finish what it reads.

```bash
kubectl -n familia delete scaledobject familia-ocr-worker familia-notifier --ignore-not-found
kubectl -n familia scale deploy/familia-api deploy/familia-web \
  deploy/familia-ocr-worker deploy/familia-notifier --replicas=0
kubectl -n familia wait --for=delete pod -l 'app.kubernetes.io/component in (api,web,worker)' --timeout=450s
kubectl -n familia get pods -l 'app.kubernetes.io/component in (api,web,worker)'
```

Repeat the last command until it says `No resources found`. Until then, something can still write to the database.

**2. Back up**, after stopping, so that the copy has everything. The migration joins rows, ends open invites and moves what people said about each other, so [going back](#going-back-from-step-2) needs it. Make a dump, as the owner of the database. **Do it also if you make a Neon branch**: a branch is quick to make, but it goes when its project goes, and the steps for going back use the dump.

```bash
pg_dump --format=custom --file=familia-before-step-2.dump "$OWNER_DATABASE_URL"
kubectl -n familia get deploy -o custom-columns='NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

Restore it once into an empty database, to be sure that it works, with the `pg_restore` command in [Going back from step 2](#going-back-from-step-2). Keep the list of images: going back needs it.

**3. Change the settings and migrate**, with blocks 1 and 2 of [Later releases](#later-releases), one at a time. Go on only when the second says `job.batch/familia-migrate condition met`. If it does not, leave the servers stopped and see [When a migration fails](#when-a-migration-fails). Some of the migrations wait at most 5 seconds for a lock, and then fail without a change. Those before them are done, and the next run goes on from there.

**4. Start this release**, with block 3 there. Then [check it](#check-a-release).

**5. Mark the older records that look sensitive,** with the migration Job and another command. People can use the app meanwhile. The log says how many it marked, and nothing about them. Those people see a notice on the website and in the phone app. The script leaves alone every record for which the person has made the choice, so running it again is safe, also after it stopped halfway.

```bash
kubectl -n familia delete job familia-mark-sensitive --ignore-not-found
sed -e 's/^  name: familia-migrate$/  name: familia-mark-sensitive/' \
    -e 's#^\( *\)./node_modules/.bin/prisma migrate deploy.*#\1node dist/scripts/mark-sensitive.js#' \
    deploy/k8s/10-migrate-job.yaml | kubectl apply -f -
kubectl -n familia wait --for=condition=complete job/familia-mark-sensitive --timeout=300s
kubectl -n familia logs job/familia-mark-sensitive
```

The log must end with a line that starts with `Marked as sensitive:`. If it does not, the log says why. Run the block again after correcting that; the app works meanwhile.

Keep the backup until the owner says otherwise: it holds health data, so store it like the database.

### Going back from step 2

To the release of step 1, commit `c7f4800`. If you released step 1 from another commit, use that one below. The tags in the list of images from step 2 of the upgrade say which images ran.

If the migration has not run, so if you stopped before block 2, the database is as it was: do only 1, 3 and 4, and leave the database URLs as they are.

**1. Ask the owner, and stop whatever runs.** After the migration, going back means restoring the backup. **Everything that people saved since then is lost, and what they deleted or withdrew since then is back**, such as an account or a consent. Then:

```bash
kubectl -n familia delete job familia-migrate familia-mark-sensitive --ignore-not-found
kubectl -n familia delete scaledobject familia-ocr-worker familia-notifier --ignore-not-found
kubectl -n familia scale deploy --all --replicas=0
kubectl -n familia wait --for=delete pod -l 'app.kubernetes.io/component in (api,web,worker)' --timeout=450s
kubectl -n familia get pods
```

Repeat the last command until it says `No resources found`.

**2. The database.** Make a **new, empty** database on the same Postgres server, where the logins and roles of step 1 are, with the same owner. `NEW_DATABASE_URL` is its URL as that owner:

```bash
pg_restore --no-owner --exit-on-error --dbname="$NEW_DATABASE_URL" familia-before-step-2.dump && echo restored
psql "$NEW_DATABASE_URL" -c 'SELECT max(migration_name) FROM _prisma_migrations' -c 'SELECT count(*) FROM "User"'
```

It must say `restored`, then `20261227080000_document_sweep`, the last migration of step 1, and the number of accounts that you expect. If it stops with an error, make another empty database before you try again. Leave the migrated database as it is until the owner says otherwise.

**3. The settings.** In the secret backend, change the name of the database in all four URLs, and nothing else in them: `familia/prod/database-url`, `familia/prod/system-database-url`, `familia/prod/worker-database-url` and `familia/prod/migration-database-url`. Then take the files of the old release:

```bash
git worktree add ../familia-step-1 c7f4800
```

In `../familia-step-1/deploy/k8s`, put your own `WEB_ORIGINS`, and `S3_ENDPOINT` if you set one, in `01-configmap.yaml`, and the images from the list in 20, 30, 40 and 50. Then:

```bash
kubectl apply -f ../familia-step-1/deploy/k8s/01-configmap.yaml \
              -f ../familia-step-1/deploy/k8s/02-external-secrets.yaml
# Read the backend now, not within the hour.
kubectl -n familia annotate externalsecret --all force-sync=$(date +%s) --overwrite
kubectl -n familia get externalsecret \
  -o custom-columns='NAME:.metadata.name,READY:.status.conditions[?(@.type=="Ready")].status,READ:.status.refreshTime'
```

Repeat the last command until all six say `True` with a time after your change. The times are in UTC. Then see which database the servers will get. This leaves out the names and passwords:

```bash
kubectl -n familia get secret familia-secrets -o jsonpath='{.data.DATABASE_URL}' | base64 -d | sed 's#://.*@#://#'; echo
kubectl -n familia get secret familia-secrets -o jsonpath='{.data.SYSTEM_DATABASE_URL}' | base64 -d | sed 's#://.*@#://#'; echo
kubectl -n familia get secret familia-ocr-worker-secrets -o jsonpath='{.data.WORKER_DATABASE_URL}' | base64 -d | sed 's#://.*@#://#'; echo
kubectl -n familia get secret familia-migration-secrets -o jsonpath='{.data.MIGRATION_DATABASE_URL}' | base64 -d | sed 's#://.*@#://#'; echo
```

All four must name the new database (the old one, if the migration has not run). **Do not go on before that:** the old API would start on the migrated database, and what people save there would disappear at the next switch.

**4. Start the old servers.**

```bash
kubectl apply -f ../familia-step-1/deploy/k8s/20-api-deployment.yaml \
              -f ../familia-step-1/deploy/k8s/30-web-deployment.yaml \
              -f ../familia-step-1/deploy/k8s/40-ocr-worker-deployment.yaml \
              -f ../familia-step-1/deploy/k8s/41-ocr-worker-keda.yaml \
              -f ../familia-step-1/deploy/k8s/50-notifier-deployment.yaml
kubectl -n familia get deploy -o custom-columns='NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

The images must be those from the list. Then [check it](#check-a-release).

#### Undoing the migrations by hand

Only if the owner does not want to lose what people saved since the backup. It needs someone who knows the database, and a rehearsal on a copy. This is not a full list of steps, only what is easy to get wrong. Undo the newest migration first.

**The last five,** `20261228700000_record_drafts` to `20261228720010_check_in_tries`. Triggers go first, then functions, then tables and columns: a trigger that is left behind makes every new medication, condition or allergy fail.

```sql
BEGIN;
-- 20261228720010_check_in_tries
ALTER TABLE "CheckIn" DROP COLUMN "draftTry";
-- 20261228720000_delete_account
DROP TRIGGER user_delete_own_profile ON "User";
DROP FUNCTION app.delete_account(text, text), app.delete_own_profile();
ALTER TABLE "Family" DROP CONSTRAINT "Family_creator_check";
-- 20261228710001_ended_answers and 20261228710000_health_profile
DROP TRIGGER end_none_statement_insert ON "Allergy";
DROP TRIGGER end_none_statement_update ON "Allergy";
DROP TRIGGER end_none_statement_insert ON "Medication";
DROP TRIGGER end_none_statement_update ON "Medication";
DROP TRIGGER end_none_statement_insert ON "Condition";
DROP TRIGGER end_none_statement_update ON "Condition";
DROP TRIGGER end_none_statement_insert ON "FamilyHistoryEntry";
DROP TRIGGER refuse_none_statement ON "HealthProfile";
DROP FUNCTION app.take_ended_answers(), app.end_none_statement(), app.refuse_none_statement(),
  app.statements_with_records(text), app.is_against_none(text, text);
DROP TABLE "FamilyHistoryEntry", "HealthProfile";
-- 20261228700000_record_drafts. The unique indexes go with the columns.
ALTER TABLE "Condition" DROP COLUMN "draftId";
ALTER TABLE "Medication" DROP COLUMN "draftId";
ALTER TABLE "Allergy" DROP COLUMN "draftId";
ALTER TABLE "Immunization" DROP COLUMN "draftId";
ALTER TABLE "Encounter" DROP COLUMN "draftId";
COMMIT;
```

What is lost: **every answer to the health questions and every relative's cancer**, which are nowhere else. Copy those two tables first, and store the copy like the database. The records and check-ins stay, but a form that is sent once more can then add a second one. Accounts that were deleted stay deleted, but from then on, deleting a row of `User` leaves the person's profile behind.

`Family.creatorUserId` can stay empty: a closed family has no creator if the account was deleted.

**Copying the private notes back.** The migration moved them from `FamilyRelationship` to `PrivateNote`. If the author has given the same answer about the same person again, a plain copy fails. List those first, as the owner of the database:

```sql
SELECT n.id AS note, r.id AS answer_now,
  n."biologicalLink" IS DISTINCT FROM r."biologicalLink" AS other_blood,
  n."doNotAlert" IS DISTINCT FROM r."doNotAlert" AS other_alerts,
  n.notes IS DISTINCT FROM r.notes AS other_words
FROM "PrivateNote" n JOIN "FamilyRelationship" r
  ON r."userId" = n."userId" AND r."relatedUserId" = n."relatedUserId" AND r.type = n.type;
```

It shows only IDs, and in what the two rows differ. The copy below keeps the newer answer and leaves out the note. If `other_alerts` or `other_words` says `t`, the owner decides which one counts, before anyone drops `PrivateNote`. The backup also has the old rows.

```sql
INSERT INTO "FamilyRelationship" (id, "userId", "relatedUserId", "relatedProfileGhostId", type,
  "biologicalLink", "biologicalConfidence", "doNotAlert", deceased, "deceasedAt", notes,
  "createdAt", "updatedAt")
SELECT id, "userId", "relatedUserId", "relatedProfileGhostId", type,
  "biologicalLink", coalesce("biologicalLink"::int, 0), "doNotAlert", deceased, "deceasedAt", notes,
  "createdAt", "createdAt"
FROM "PrivateNote"
ON CONFLICT DO NOTHING;
```

It says `INSERT 0` and a number: the notes in `PrivateNote`, less those in the list.

**Marking a migration as not done.** A later release skips a migration that was undone by hand, unless it is marked as not done. `migrate resolve` refuses that for a migration that ended well (`P3012`), so run this as the owner first, then the command in [When a migration fails](#when-a-migration-fails):

```sql
UPDATE _prisma_migrations SET finished_at = NULL
WHERE migration_name = '20261228500000_connections_to_families' AND rolled_back_at IS NULL;
```

The same goes for `20261228600000_record_editing`. It only adds columns, and lets an allergy have no severity: no record is changed or deleted. Undoing it by hand loses what imported records said before a person corrected them, which choices about "sensitive" people made, the notices, and the offsets of visit times. Before the severity can be required again, the owner decides what to write for allergies without one. Records that were marked as sensitive stay marked. **Records that people deleted since the upgrade are gone** and come back only from a backup.

## Check a release

```bash
kubectl -n familia rollout status deploy/familia-api --timeout=300s
kubectl -n familia rollout status deploy/familia-web --timeout=300s
kubectl -n familia rollout status deploy/familia-ocr-worker --timeout=600s
kubectl -n familia rollout status deploy/familia-notifier --timeout=300s
kubectl -n familia get pods,hpa,scaledobject,ingress,certificate
kubectl -n familia logs deploy/familia-api --tail=50
```

- A server that refuses its settings stops, and the last line of its log names the setting.
- Both ScaledObjects must say `READY True`. Otherwise the workers run, but nothing adds more when many documents wait.
- In the log of the API, `files_left` must not stay above 0. If it does, the storage key cannot delete from the bucket.
- In a browser: sign up with an address of your own, sign out, sign in, add a medication, and upload a document. It must say "Text read" after a minute.

## When a migration fails

`kubectl -n familia logs job/familia-migrate` says which one and why. Nothing after it has run. Correct the cause, mark that migration as not done, and run the Job again. Marking it needs this repository and the owner's URL:

```bash
MIGRATION_DATABASE_URL="$OWNER_DATABASE_URL" DATABASE_URL="$OWNER_DATABASE_URL" \
  pnpm --filter @familia/api prisma migrate resolve --rolled-back <name of the migration>
```

**`canceling statement due to lock timeout`** (`55P03`), in the upgrade to step 2: another connection held a table for more than 5 seconds. That migration changed nothing and needs no correcting. Look for a server or worker that still runs, a dump, or an open `psql`, and end it. Then mark the migration as not done and run the Job again. Three have this limit: `20261228500000_connections_to_families`, `20261228720000_delete_account` and `20261228720010_check_in_tries`. The others wait, so if the Job seems to hang, look for the same.

Two that can happen in the upgrade to step 1:

- `20260427013000_rls_per_user`, with the error `P3009`: nothing needs correcting, so mark it and run the Job again. The [API README](../../apps/api/README.md#local) says why it failed. Its other way out, dropping the database, is for a development database only.
- `20261227020200_normalise_emails`: two accounts have the same address except for capital letters or spaces. The log has their IDs. Which one keeps it is a decision for the owner.

## Deleting an account

The app has no button for it yet, and its texts tell people to write to support. Only the owner of the database can do this, with `app.delete_account()`. **It cannot be undone.** First try it on a copy, once.

**1. Be sure who is asking.** The request must come from the email address of the account. Write to that address, say what is deleted and that nobody can bring it back, and wait for a clear yes from it. If they can no longer read that address, the owner decides.

**2. Find the account,** and keep its ID in the same shell for the next steps:

```bash
read -r -p 'Email address of the account: ' ADDRESS
psql "$OWNER_DATABASE_URL" -v address="$ADDRESS" <<'SQL'
SELECT id, "createdAt" FROM "User" WHERE email = lower(trim(:'address'));
SQL
read -r -p 'ID of the account: ' PERSON
```

**3. List their files, before the rows go.** Afterwards the database no longer has the names of those that are already deleted. If the ID and the address do not belong together, the list is empty:

```bash
umask 077
psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -v person="${PERSON:?}" -v address="${ADDRESS:?}" -At \
  > familia-files.txt <<'SQL'
WITH account AS (
  SELECT id FROM "User" WHERE id = :'person' AND email = lower(trim(:'address'))
)
SELECT "storageKey" FROM "VaultDocument" WHERE "userId" IN (SELECT id FROM account)
UNION SELECT "storageKey" FROM "PendingUpload" WHERE "userId" IN (SELECT id FROM account);
SQL
wc -l familia-files.txt
```

**4. Delete.** Both the ID and the address must fit, or nothing happens. It prints how many files there are to delete, and adds the ID and the day to `familia-deleted.txt`:

```bash
FILES=$(psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -v person="${PERSON:?}" -v address="${ADDRESS:?}" -At <<'SQL'
SELECT app.delete_account(:'person', lower(trim(:'address')));
SQL
) && echo "$PERSON $(date -u +%F)" >> familia-deleted.txt && echo "$FILES"
```

**Stop unless this printed a number.** Then nothing was deleted, and the ID can be that of someone else: start again at step 2. Only if the connection broke, it can have worked all the same: if step 2 no longer finds the address, add the line to `familia-deleted.txt` by hand.

It ends their requests to join and leaves their families, as withdrawing the agreement does: a family that they manage passes to the member who has been there longest, who gets a notice. Then it deletes their records, answers, documents, alerts, agreements, sign-ins and log. It is one transaction, so an error leaves everything as it was. After a `deadlock detected`, run it again.

**5. Check the files.** First, that this is the account that step 4 deleted. The next commands refuse to run without it:

```bash
unset GONE
LEFT=$(psql "$OWNER_DATABASE_URL" -v person="${PERSON:?}" -At <<'SQL'
SELECT count(*) FROM "User" WHERE id = :'person';
SQL
)
if [ "$LEFT" = 0 ] && cut -d' ' -f1 familia-deleted.txt | grep -qxF -e "${PERSON:?}"; then
  GONE=$PERSON; echo "Deleted: $GONE"
else
  echo 'STOP: step 4 did not delete an account with this ID'
fi
```

The API's sweep deletes the files within 10 to 20 minutes. An upload that was not finished takes a day. This must say 0:

```bash
psql "$OWNER_DATABASE_URL" -v person="${GONE:?}" -At <<'SQL'
SELECT count(*) FROM "PendingUpload" WHERE "userId" = :'person';
SQL
```

Then look in the bucket too. This must print nothing:

```bash
aws s3api list-object-versions --bucket "$S3_BUCKET" --prefix "users/${GONE:?}/" \
  --query '[Versions, DeleteMarkers][][].[Key, VersionId]' --output text
```

For a service like Amazon S3, add `--endpoint-url "$S3_ENDPOINT"`. If the bucket keeps old versions, the sweep only hides a file: delete each version that this prints with `aws s3api delete-object --version-id`. If a file is there that the database no longer knows, `familia-files.txt` or the ID in its name says whose it was: delete it by hand.

**6. Tell them, and delete `familia-files.txt`** and the messages about it in the support mailbox. Keep only `familia-deleted.txt`, which has the ID and the day, until the last backup from before that day is gone.

What stays, and how long:

- **Backups** still have everything: Neon's history, for as long as the project keeps it, and each dump, such as the one from an upgrade. Do not change them. **If you ever restore one from before that day, delete the account again**, before anyone can use the app. Do this for each ID in `familia-deleted.txt`. It takes the address from the backup, and prints the number of files, or nothing if the backup has no account with this ID:

  ```bash
  read -r -p 'ID from familia-deleted.txt: ' PERSON
  psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -v person="${PERSON:?}" -At <<'SQL'
  SELECT app.delete_account(id, email) FROM "User" WHERE id = :'person';
  SQL
  ```

  Then do step 5 for it.

- **The log of other people** says what was done, such as that they got an alert, with the internet address that it came from. It no longer says who it was. There is no limit yet for how long.
- **The name of a family that goes on** stays, also if they chose it. So does what others typed themselves, such as a private note.
- **Redis:** finished jobs have the ID of the account and of its documents, for a day, and failed ones for 7 days. Nothing in them says anything about health.
- **Logs of the servers and of the email service**, for as long as those keep them. The servers' logs have no address and nothing about health.

## Argo CD and Flux

- **First release, and upgrades to step 1 and step 2:** by hand, with automatic syncing off. A sync does not stop the old API first, and cannot create the logins.
- **Argo CD, later:** the `PreSync` hook on the migration Job makes it run before the rest of the sync. It therefore runs with the settings, Secrets and network policies of the release before. If a release changes what the migration needs, sync files 01, 02 and 70 first.
- **Flux** ignores that hook, and would apply the Job together with the servers. Put the Job in a Kustomization of its own that the one with the servers depends on.

## Resource budget (per replica)

| Service    | CPU req | CPU limit | Mem req | Mem limit | min/max replicas                            |
| ---------- | ------- | --------- | ------- | --------- | ------------------------------------------- |
| api        | 250m    | 1000m     | 256Mi   | 512Mi     | 2 / 20 (HPA on CPU and memory)              |
| web        | 100m    | 500m      | 128Mi   | 256Mi     | 2 / 10 (HPA on CPU)                         |
| ocr-worker | 500m    | 2000m     | 512Mi   | 2Gi       | 1 / 20 (KEDA on `bull:ocr-extraction:wait`) |
| notifier   | 50m     | 200m      | 64Mi    | 128Mi     | 1 / 5 (KEDA on `bull:notifications:wait`)   |

Tesseract is the memory-hungry one. The worker reads two documents at once,
each in a process that may have 800 MB, so do not set its limit below 2Gi.

## Hardening notes

- **Default-deny network policies** (`70-network-policy.yaml`) require a
  CNI that enforces them (Calico, Cilium). On EKS this means using the
  Calico add-on; on GKE turn on Network Policy.
- **PodSecurity** uses `runAsNonRoot`, `readOnlyRootFilesystem`, and drops
  all capabilities. The Dockerfiles run as a non-root user; tmp is an
  emptyDir mount because the FS is read-only.
- **TLS everywhere**: Ingress terminates TLS via cert-manager.
  Postgres/Redis use TLS to the managed services (Neon `sslmode=require`,
  Upstash `rediss://`). The OTel collector should also be TLS in prod.
- **Secrets never in git**: Only `02-external-secrets.yaml` references
  secrets, and it only names them — the values come from your secret
  backend via External Secrets Operator.

- **No cluster token**: the pods do not get one, because nothing in them calls the cluster.

`pnpm check:repo` checks that these files are valid and agree with each other, and that each one is in the release steps above. CI runs it.

## Not tried

No cluster was available. The commands, the network policies, KEDA and External Secrets are written from their documentation and source code. The migrations of the upgrade were tried on a copy of the old database structure with made-up data. Before launch, go through the first release and the upgrade once on a test cluster, and let more than five documents wait to see that KEDA adds a worker.

## What's missing (next iterations)

- **Service mesh** (Istio / Linkerd) for mTLS between services and
  centralized retries/timeouts.
- **Backup CronJob** that snapshots the Neon DB to S3 nightly. Neon's
  point-in-time recovery covers this for the managed tier; on a
  self-hosted Postgres add this back.
- **Cluster-wide Prometheus + Grafana** stack — annotations are set on
  the API pod (`prometheus.io/scrape`), but the API itself doesn't yet
  expose `/metrics` (R13 wires OTel but not Prom directly).
- **A read-only storage key** for the document worker, which now shares the API's.
