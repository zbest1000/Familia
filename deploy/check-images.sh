#!/usr/bin/env bash
# Runs the migration Job's command, then starts the four service images. Fails if
# one does not work. Containers get the limits that deploy/k8s sets: user 1000, a
# read-only file system and no capabilities.
#
#   docker compose -f docker-compose.app.yml build
#   deploy/check-images.sh
#
# Needs only Docker and curl. It starts its own Postgres and Redis on a network of
# its own and removes everything at the end, so it cannot touch a database or take
# a job that belongs to someone else.

set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
MIGRATE_JOB=$ROOT/deploy/k8s/10-migrate-job.yaml
START_TIMEOUT_SECONDS=60
STAY_UP_SECONDS=5

# Made up for this run. The API refuses to use one secret for two things.
random() { od -An -N16 -tx1 /dev/urandom | tr -d ' \n'; }
NAME=image_check_$(random | cut -c1-8)
WEB_PROXY_SECRET=$(random)
REDIS_URL=redis://redis:6379

declare -A IMAGES=(
  [api]=familia/api:local
  [web]=familia/web:local
  [ocr-worker]=familia/ocr-worker:local
  [notifier]=familia/notifier:local
)
LIMITS=(--read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges)

# Files that must never reach an image: patterns for find, in any letter case
PRIVATE_FILES=(
  '.env*' '*.pem' '*.key' '*.crt' '*.p12' '*.pfx' '*.p8' '*.jks' '*.keystore'
  '*service*account*.json' 'pc-api-key.json' 'google-services.json'
  'GoogleService-Info.plist' '*.db' '*.db-*' '*.sqlite*' '*.rdb'
)
# Real names of such files, to plant
PLANTED_FILES=(
  .env .env.local .env.example .envrc
  server.pem server.key server.crt Server.KEY cert.p12 cert.pfx AuthKey_ABC123.p8
  release.jks release.keystore Upload.JKS Upload.KeyStore
  service-account.json service_account_prod.json serviceAccount.json
  serviceAccountKey.json familia-serviceAccount.json SERVICE-ACCOUNT.JSON
  pc-api-key.json google-services.json GoogleService-Info.plist
  local.db local.db-journal local.sqlite local.sqlite3 dump.rdb
)

SCRATCH=$(mktemp -d)

cleanup() {
  for container in "${!IMAGES[@]}" migrate reader postgres redis s3; do
    docker rm --force --volumes "${NAME}_$container" >/dev/null 2>&1 || true
  done
  docker network rm "$NAME" >/dev/null 2>&1 || true
  rm -rf "$SCRATCH"
}
trap cleanup EXIT

# Stops the check, with the logs of the service at fault.
fail() {
  local service=$1 reason=$2
  echo "FAILED: $service $reason" >&2
  docker logs --tail 50 "${NAME}_$service" >&2 || true
  exit 1
}

# The command of the migration Job, read from its manifest: the block under "- |".
migrate_command() {
  awk '/^ *- \|$/ { block = 1; next }
       block { match($0, /^ */); if (!indent) indent = RLENGTH
               if (NF && RLENGTH < indent) exit; print substr($0, indent + 1) }' "$MIGRATE_JOB"
}

# database_url <user>: passwords are all "familia", as in dev-roles.sql
database_url() { echo "postgres://$1:familia@postgres:5432/familia_check"; }

start_postgres_and_redis() {
  docker network create "$NAME" >/dev/null
  docker run --detach --name "${NAME}_redis" --network "$NAME" --network-alias redis redis:7 >/dev/null
  docker run --detach --name "${NAME}_postgres" --network "$NAME" --network-alias postgres \
    --env POSTGRES_USER=familia --env POSTGRES_PASSWORD=familia --env POSTGRES_DB=familia_check \
    postgres:16 >/dev/null
  # Over TCP: during its set-up Postgres answers on the local socket only.
  wait_for postgres "accepts connections" \
    docker exec "${NAME}_postgres" pg_isready --quiet --host 127.0.0.1
}

# A few lines that keep files in memory in place of S3, because the images do not start
# without it. They run on the API's image, so there is nothing more to download.
start_storage() {
  docker run --detach --name "${NAME}_s3" --network "$NAME" --network-alias s3 "${LIMITS[@]}" \
    --entrypoint node "${IMAGES[api]}" --eval '
    const files = new Map();
    require("node:http").createServer(async (req, res) => {
      const key = req.url.split("?")[0];
      if (!/Credential=check\//.test(req.headers.authorization ?? "")) return res.writeHead(403).end();
      if (req.method === "PUT") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        files.set(key, Buffer.concat(chunks));
        return res.end();
      }
      if (req.method === "DELETE") {
        files.delete(key);
        return res.writeHead(204).end();
      }
      if (req.method !== "GET") return res.writeHead(405).end();
      const file = files.get(key);
      res.writeHead(file ? 200 : 404).end(file);
    }).listen(9000, () => console.log("storage ready"));
  ' >/dev/null
  wait_for s3 "accepts files" logged s3 "storage ready"
}

# The same for both servers that use it
STORAGE=(
  --env S3_ENDPOINT=http://s3:9000 --env S3_REGION=us-east-1 --env S3_BUCKET=check
  --env AWS_ACCESS_KEY_ID=check --env AWS_SECRET_ACCESS_KEY=check
)

# As the database owner. This also creates the group roles.
migrate() {
  local command
  command=$(migrate_command)
  [[ $command == *"migrate deploy"* ]] || { echo "FAILED: no command in $MIGRATE_JOB" >&2; exit 1; }
  docker run --rm --name "${NAME}_migrate" --network "$NAME" "${LIMITS[@]}" \
    --env MIGRATION_DATABASE_URL="$(database_url familia)" \
    --env DATABASE_URL="$(database_url familia_app_dev)" \
    --entrypoint sh "${IMAGES[api]}" -c "$command" ||
    { echo "FAILED: the migration Job's command" >&2; exit 1; }
  echo "ok: migration Job: migrates an empty database"
}

create_logins() {
  docker exec --interactive "${NAME}_postgres" \
    psql --username familia --dbname familia_check --no-psqlrc --quiet --set ON_ERROR_STOP=1 \
    <"$ROOT/deploy/postgres/dev-roles.sql"
}

# private_files_in <find command and folder>: our own files only, because published
# packages may ship test keys
private_files_in() {
  local names=() pattern
  for pattern in "${PRIVATE_FILES[@]}"; do names+=(-o -iname "$pattern"); done
  "$@" \( -not -path '*/node_modules/*' -o -path '*/@familia+*' \) \
    \( -name tests -o -name '*.test.*' "${names[@]}" \)
}

# Plants private files at three depths and checks that Docker leaves them out.
check_dockerignore() {
  local folder name found
  cp "$ROOT/.dockerignore" "$SCRATCH/"
  for folder in . apps/api packages/crypto/src/deep; do
    mkdir -p "$SCRATCH/$folder"
    touch "$SCRATCH/$folder/kept.ts"
    for name in "${PLANTED_FILES[@]}"; do touch "$SCRATCH/$folder/$name"; done
  done
  docker buildx build --quiet --output "type=local,dest=$SCRATCH/tmp/out" --file - "$SCRATCH" \
    >/dev/null <<<$'FROM scratch\nCOPY . /'
  [[ $(find "$SCRATCH/tmp/out" -name kept.ts | wc -l) -eq 3 ]] ||
    { echo "FAILED: .dockerignore leaves out source files" >&2; exit 1; }
  found=$(cd "$SCRATCH/tmp/out" && find . -type f -not -name kept.ts -not -name .dockerignore)
  [[ -z $found ]] || { echo "FAILED: .dockerignore lets in $found" >&2; exit 1; }
  echo "ok: .dockerignore: keeps private files out"
}

check_contents() {
  local service=$1 image=${IMAGES[$1]} found
  docker run --rm --entrypoint sh "$image" -c 'test "$(id -u)" -eq 1000' ||
    { echo "FAILED: $service does not run as user 1000" >&2; exit 1; }
  found=$(private_files_in docker run --rm --entrypoint find "$image" /app)
  [[ -z $found ]] || { echo "FAILED: $service contains $found" >&2; exit 1; }
}

# start <service> [docker run options]
start() {
  local service=$1
  shift
  check_contents "$service"
  docker run --detach --name "${NAME}_$service" --network "$NAME" "${LIMITS[@]}" \
    "$@" "${IMAGES[$service]}" >/dev/null
}

is_running() { [[ $(docker inspect --format '{{.State.Running}}' "${NAME}_$1") == true ]]; }

# wait_for <service> <what> <command>: until the command succeeds
wait_for() {
  local service=$1 what=$2 deadline=$((SECONDS + START_TIMEOUT_SECONDS))
  shift 2
  until "$@"; do
    is_running "$service" || fail "$service" "stopped before: $what"
    ((SECONDS < deadline)) || fail "$service" "never got to: $what"
    sleep 1
  done
  echo "ok: $service: $what"
}

# answers <service> <container port> <path> <expected text>
answers() {
  local address body
  address=$(docker port "${NAME}_$1" "$2") &&
    body=$(curl --fail --silent --max-time 10 "http://$address$3") && [[ $body == *"$4"* ]]
}

# refuses_strangers <service> <container port> <path>: 401, so the API has answered
refuses_strangers() {
  local address
  address=$(docker port "${NAME}_$1" "$2") &&
    [[ $(curl --silent --max-time 10 --output /dev/null --write-out '%{http_code}' "http://$address$3") == 401 ]]
}

logged() { [[ $(docker logs "${NAME}_$1" 2>&1) == *"$2"* ]]; }

check_dockerignore
start_postgres_and_redis
migrate
create_logins
start_storage

# For both servers that people reach. The legal texts are drafts, so without
# TESTERS_ONLY neither starts.
PUBLIC=(--env SUPPORT_EMAIL=support@example.com --env TESTERS_ONLY=1)

# The settings for email are made up. Nothing here sends any.
start api \
  --network-alias api \
  --publish 127.0.0.1::3000 \
  "${STORAGE[@]}" \
  "${PUBLIC[@]}" \
  --env DATABASE_URL="$(database_url familia_app_dev)" \
  --env SYSTEM_DATABASE_URL="$(database_url familia_system_dev)" \
  --env REDIS_URL="$REDIS_URL" \
  --env JWT_SECRET="$(random)" \
  --env OTP_SECRET="$(random)" \
  --env FIELD_KEYS="check:$(random | base64)" \
  --env WEB_PROXY_SECRET="$WEB_PROXY_SECRET" \
  --env WEB_ORIGINS=http://localhost:3001 \
  --env SES_REGION=us-east-1 \
  --env SES_FROM_ADDRESS=check@example.invalid
wait_for api "answers /health" answers api 3000 /health '"status":"ok"'
wait_for api "queries Postgres" answers api 3000 /health/ready '"postgres":"ok"'

# use_storage <JavaScript>: runs it with the API's own storage code
use_storage() {
  docker exec "${NAME}_api" node --eval '
    require("reflect-metadata");
    const { ConfigService } = require("@nestjs/config");
    const { StorageService } = require("./dist/storage/storage.service.js");
    const storage = new StorageService(new ConfigService());
    storage.onModuleInit();
    (async () => { '"$1"'; })().catch((err) => { console.error(err); process.exit(1); });
  ' >/dev/null
}
use_storage 'await storage.put("check/upload.txt", Buffer.from("uploaded"), "text/plain")' ||
  fail api "cannot save an upload"
echo "ok: api: saves an upload"

start web \
  --tmpfs /app/apps/web/.next/cache:uid=1000 \
  --publish 127.0.0.1::3001 \
  "${PUBLIC[@]}" \
  --env API_INTERNAL_URL=http://api:3000 \
  --env WEB_PROXY_SECRET="$WEB_PROXY_SECRET"
wait_for web "answers /signin" answers web 3001 /signin "</html>"
wait_for web "reaches the API" refuses_strangers web 3001 /api/auth/sessions

start ocr-worker \
  "${STORAGE[@]}" \
  --env WORKER_DATABASE_URL="$(database_url familia_worker_dev)" \
  --env REDIS_URL="$REDIS_URL"
wait_for ocr-worker "connects to Redis" logged ocr-worker "redis connected"
# The worker logs and survives these faults, so staying up does not rule them out.
docker exec --workdir /app "${NAME}_ocr-worker" node --input-type=module --eval '
  import { PrismaClient } from "@prisma/client";
  import { createCanvas } from "canvas";
  const db = new PrismaClient({ datasourceUrl: process.env.WORKER_DATABASE_URL });
  await db.vaultDocument.count();
  await db.$disconnect();
  createCanvas(1, 1).toBuffer();
' || fail ocr-worker "cannot query Postgres or draw a page"
echo "ok: ocr-worker: queries Postgres and draws a page"

docker exec --workdir /app "${NAME}_ocr-worker" node --input-type=module --eval '
  import { readDocument } from "./dist/storage.js";
  const { buffer, source } = await readDocument("check/upload.txt");
  if (source !== "s3" || buffer.toString() !== "uploaded") throw new Error("read something else");
' || fail ocr-worker "cannot read an upload of the API"
echo "ok: ocr-worker: reads a file that the API saved"

# The API deletes files whose document was never saved. The worker must see it gone.
use_storage 'await storage.delete("check/upload.txt")' || fail api "cannot delete an upload"
docker exec --workdir /app "${NAME}_ocr-worker" node --input-type=module --eval '
  import { readDocument } from "./dist/storage.js";
  const error = await readDocument("check/upload.txt").then(() => null, (err) => err);
  if (error?.$metadata?.httpStatusCode !== 404) throw new Error("the file is still there");
' || fail api "did not delete an upload"
echo "ok: api: deletes an upload"

# A photo that says "Lab report". No network at all: the language file and the rest of
# Tesseract must be in the image.
docker run --rm --name "${NAME}_reader" --network none "${LIMITS[@]}" \
  --entrypoint node "${IMAGES[ocr-worker]}" --input-type=module --eval '
  import { readInOwnProcess } from "./dist/reader.js";
  process.execArgv = []; // not for the process that reads the photo
  const photo = `
    iVBORw0KGgoAAAANSUhEUgAAAOYAAAAuAQAAAAAUqljPAAAAy0lEQVR42u2UMQrCQBAAJ0fAFBb3
    Ay0t9QMaf+I3hBRbCP7BxqeYH+gDRCJYWJ4oksglZxmJGlQEG6cd5ljYYz3Hc3JFHX/7Xbt/anN5
    /eWi1to3p8q108wO0hP/Mg2r1qZFSrqKzSJH7tps7daclyO3idw4rlqlgUAbELlvm/gaLWE7Uh5v
    zwywDR/bU217NAAt89EGjTUgSTIpHtkNgIlBqtt0lq7eNdw8brX7XpYOXIlVQNBRAXRHeqjwK23J
    bVa2v/jP3v+q3HAFVBlpHAgTnsYAAAAASUVORK5CYII=`;
  const { rawText } = await readInOwnProcess({
    buffer: Buffer.from(photo, "base64"),
    contentType: "image/png",
  });
  if (rawText.trim() !== "Lab report") throw new Error(`read "${rawText.trim()}"`);
' || { echo "FAILED: ocr-worker cannot read a photo without a network" >&2; exit 1; }
echo "ok: ocr-worker: reads a photo without a network"

start notifier --env REDIS_URL="$REDIS_URL"
wait_for notifier "connects to Redis" logged notifier "redis connected"

sleep "$STAY_UP_SECONDS"
for service in "${!IMAGES[@]}"; do
  is_running "$service" || fail "$service" "stopped after it started"
  # Pino writes errors as level 50 and fatal errors as level 60.
  if logged "$service" '"level":50' || logged "$service" '"level":60'; then
    fail "$service" "logged an error"
  fi
done
echo "All images start and stay up."
