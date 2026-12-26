#!/usr/bin/env bash
# Starts the four service images and fails if one does not work.
#
#   docker compose -f docker-compose.app.yml build
#   MIGRATION_DATABASE_URL=postgres://familia:familia@localhost:5432/familia_dev \
#   REDIS_URL=redis://localhost:6379 \
#   deploy/check-images.sh
#
# Needs psql, curl and Docker on Linux: the containers use the host's network to
# reach Postgres and Redis. The database URL must be the owner's; the containers
# get restricted logins, made here and removed at the end. Use a Redis with no
# other traffic, because the workers take jobs from it.
#
# API_PORT and WEB_PORT change the ports (3000 and 3001). IMAGE_CHECK_NAME changes
# the prefix of the container and login names.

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

sql() { psql "$MIGRATION_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -v prefix="$NAME" -v password="$PASSWORD"; }

cleanup() {
  for service in "${!IMAGES[@]}"; do
    docker rm --force "${NAME}_$service" >/dev/null 2>&1 || true
  done
  sql <<'SQL' || echo "could not remove the logins that start with $NAME" >&2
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

# One restricted login per group role, as in deploy/postgres/dev-roles.sql.
create_logins() {
  sql <<'SQL'
SELECT format('CREATE ROLE %I NOLOGIN', 'familia_' || name)
FROM unnest(ARRAY['app', 'system', 'worker']) AS name
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'familia_' || name)
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L IN ROLE %I',
              :'prefix' || '_' || name, :'password', 'familia_' || name)
FROM unnest(ARRAY['app', 'system', 'worker']) AS name
\gexec
SQL
}

login_url() { echo "postgres://${NAME}_$1:$PASSWORD@${MIGRATION_DATABASE_URL#*@}"; }

# Our own files only: published packages may ship their tests.
check_contents() {
  local service=$1 image=${IMAGES[$1]} found
  docker run --rm --entrypoint sh "$image" -c 'test "$(id -u)" -ne 0' ||
    { echo "FAILED: $service runs as root" >&2; exit 1; }
  found=$(docker run --rm --entrypoint find "$image" /app -name '.env*' -o \
    -not -path '*/node_modules/.pnpm/*' \( -name tests -o -name '*.test.*' \))
  [[ -z $found ]] || { echo "FAILED: $service contains $found" >&2; exit 1; }
}

# start <service> [docker run options]
start() {
  local service=$1
  shift
  check_contents "$service"
  docker run --detach --name "${NAME}_$service" --network host "$@" "${IMAGES[$service]}" >/dev/null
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

create_logins

start api \
  --env PORT="$API_PORT" \
  --env DATABASE_URL="$(login_url app)" \
  --env SYSTEM_DATABASE_URL="$(login_url system)" \
  --env REDIS_URL="$REDIS_URL" \
  --env JWT_SECRET="$PASSWORD"
wait_for api "answers /health" answers "http://localhost:$API_PORT/health" '"status":"ok"'
wait_for api "queries Postgres" answers "http://localhost:$API_PORT/health/ready" '"postgres":"ok"'

start web --env PORT="$WEB_PORT"
wait_for web "answers /signin" answers "http://localhost:$WEB_PORT/signin" "</html>"

start ocr-worker \
  --env DATABASE_URL="$(login_url worker)" \
  --env WORKER_DATABASE_URL="$(login_url worker)" \
  --env REDIS_URL="$REDIS_URL"
wait_for ocr-worker "connects to Redis" logged ocr-worker "redis connected"
# The worker logs and survives these faults, so staying up does not rule them out.
docker exec "${NAME}_ocr-worker" node --input-type=module --eval '
  import { PrismaClient } from "@prisma/client";
  import { createCanvas } from "canvas";
  const db = new PrismaClient({ datasourceUrl: process.env.WORKER_DATABASE_URL });
  await db.$queryRaw`SELECT 1`;
  await db.$disconnect();
  createCanvas(1, 1).toBuffer();
' || fail ocr-worker "cannot query Postgres or draw a page"
echo "ok: ocr-worker: queries Postgres and draws a page"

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
