#!/usr/bin/env bash
# Runs the migration Job's command, then starts the four service images. Fails if
# one does not work. Containers get the limits that deploy/k8s sets: user 1000, a
# read-only file system and no capabilities.
#
#   docker compose -f docker-compose.app.yml build
#   MIGRATION_DATABASE_URL=postgres://familia:familia@localhost:5432/familia_dev \
#   REDIS_URL=redis://localhost:6379 \
#   deploy/check-images.sh
#
# Needs psql, curl and Docker on Linux: the containers use the host's network to
# reach Postgres and Redis. The database user must be able to create databases and
# roles: the script makes its own database and restricted logins, and removes them
# at the end. Use a Redis with no other traffic, because the workers take jobs from
# it.
#
# API_PORT and WEB_PORT change the ports (3000 and 3001). IMAGE_CHECK_NAME changes
# the prefix of the container, volume, database and login names.

set -euo pipefail

: "${MIGRATION_DATABASE_URL:?is required}"
: "${REDIS_URL:?is required}"
API_PORT=${API_PORT:-3000}
WEB_PORT=${WEB_PORT:-3001}
NAME="${IMAGE_CHECK_NAME:-image_check}_$$"
START_TIMEOUT_SECONDS=60
STAY_UP_SECONDS=5

declare -A IMAGES=(
  [api]=familia/api:local
  [web]=familia/web:local
  [ocr-worker]=familia/ocr-worker:local
  [notifier]=familia/notifier:local
)
PASSWORD=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
UPLOADS=/var/familia/uploads
MIGRATE_JOB="$(dirname "$0")/k8s/10-migrate-job.yaml"

[[ $MIGRATION_DATABASE_URL =~ ^postgres(ql)?://([^@/]+)@([^/?]+)(/[^?]*)?(\?.*)?$ ]] ||
  { echo "MIGRATION_DATABASE_URL is not a postgres:// URL with a user" >&2; exit 1; }
# database_url <user:password>: the same server, but this script's own database
OWNER=${BASH_REMATCH[2]} SERVER=${BASH_REMATCH[3]} OPTIONS=${BASH_REMATCH[5]}
database_url() { echo "postgres://$1@$SERVER/$NAME$OPTIONS"; }
login_url() { database_url "${NAME}_$1:$PASSWORD"; }

sql() { psql "$MIGRATION_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -v prefix="$NAME" -v password="$PASSWORD"; }

cleanup() {
  for service in "${!IMAGES[@]}"; do
    docker rm --force "${NAME}_$service" >/dev/null 2>&1 || true
  done
  docker volume rm --force "${NAME}_uploads" >/dev/null 2>&1 || true
  sql <<'SQL' || echo "could not remove the database and logins that start with $NAME" >&2
SELECT format('DROP DATABASE IF EXISTS %I WITH (FORCE)', :'prefix')
\gexec
SELECT format('DROP ROLE %I', rolname) FROM pg_roles
WHERE rolname IN (:'prefix' || '_app', :'prefix' || '_system', :'prefix' || '_worker')
\gexec
SQL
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

# On a new, empty database, as the owner. This also creates the group roles.
migrate() {
  local command
  command=$(migrate_command)
  [[ $command == *"migrate deploy"* ]] || { echo "FAILED: no command in $MIGRATE_JOB" >&2; exit 1; }
  sql <<'SQL'
SELECT format('CREATE DATABASE %I', :'prefix')
\gexec
SQL
  docker run --rm --network host \
    --env MIGRATION_DATABASE_URL="$(database_url "$OWNER")" \
    --env DATABASE_URL="$(login_url app)" \
    --entrypoint sh "${IMAGES[api]}" -c "$command" ||
    { echo "FAILED: the migration Job's command" >&2; exit 1; }
  echo "ok: migration Job: migrates an empty database"
}

# One restricted login per group role, as in deploy/postgres/dev-roles.sql.
create_logins() {
  sql <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L IN ROLE %I',
              :'prefix' || '_' || name, :'password', 'familia_' || name)
FROM unnest(ARRAY['app', 'system', 'worker']) AS name
\gexec
SQL
}

# Our own files only: published packages may ship their tests.
check_contents() {
  local service=$1 image=${IMAGES[$1]} found
  docker run --rm --entrypoint sh "$image" -c 'test "$(id -u)" -eq 1000' ||
    { echo "FAILED: $service does not run as user 1000" >&2; exit 1; }
  found=$(docker run --rm --entrypoint find "$image" /app -name '.env*' -o \
    -not -path '*/node_modules/.pnpm/*' \( -name tests -o -name '*.test.*' \))
  [[ -z $found ]] || { echo "FAILED: $service contains $found" >&2; exit 1; }
}

# start <service> [docker run options]
start() {
  local service=$1
  shift
  check_contents "$service"
  docker run --detach --name "${NAME}_$service" --network host \
    --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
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

answers() {
  local url=$1 expected=$2 body
  body=$(curl --fail --silent --max-time 10 "$url") && [[ $body == *"$expected"* ]]
}

logged() { [[ $(docker logs "${NAME}_$1" 2>&1) == *"$2"* ]]; }

migrate
create_logins

# The settings for email are made up. Nothing here sends any.
start api \
  --volume "${NAME}_uploads:$UPLOADS" \
  --env PORT="$API_PORT" \
  --env DATABASE_URL="$(login_url app)" \
  --env SYSTEM_DATABASE_URL="$(login_url system)" \
  --env REDIS_URL="$REDIS_URL" \
  --env JWT_SECRET="$PASSWORD" \
  --env OTP_SECRET="$PASSWORD" \
  --env SES_REGION=us-east-1 \
  --env SES_FROM_ADDRESS=check@example.invalid \
  --env AWS_ACCESS_KEY_ID=check \
  --env AWS_SECRET_ACCESS_KEY=check \
  --env LOCAL_STORAGE_ROOT="$UPLOADS"
wait_for api "answers /health" answers "http://localhost:$API_PORT/health" '"status":"ok"'
wait_for api "queries Postgres" answers "http://localhost:$API_PORT/health/ready" '"postgres":"ok"'

# With the API's own storage code, and before the OCR worker starts: Docker sets
# the owner of an empty volume again for each container that mounts it.
docker exec "${NAME}_api" node --eval '
  require("reflect-metadata");
  const { ConfigService } = require("@nestjs/config");
  const { StorageService } = require("./dist/storage/storage.service.js");
  const storage = new StorageService(new ConfigService());
  storage.onModuleInit();
  storage.put("check/upload.txt", Buffer.from("uploaded"), "text/plain")
    .catch((err) => { console.error(err); process.exit(1); });
' >/dev/null || fail api "cannot save an upload without S3"
echo "ok: api: saves an upload without S3"

start web --tmpfs /app/apps/web/.next/cache:uid=1000 --env PORT="$WEB_PORT"
wait_for web "answers /signin" answers "http://localhost:$WEB_PORT/signin" "</html>"

start ocr-worker \
  --volume "${NAME}_uploads:$UPLOADS" \
  --tmpfs /var/cache/tesseract:uid=1000 \
  --env DATABASE_URL="$(login_url worker)" \
  --env WORKER_DATABASE_URL="$(login_url worker)" \
  --env REDIS_URL="$REDIS_URL" \
  --env LOCAL_STORAGE_ROOT="$UPLOADS"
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
  const { buffer } = await readDocument("check/upload.txt");
  if (buffer.toString() !== "uploaded") throw new Error("read something else");
' || fail ocr-worker "cannot read an upload of the API"
echo "ok: ocr-worker: reads a file that the API saved"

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
