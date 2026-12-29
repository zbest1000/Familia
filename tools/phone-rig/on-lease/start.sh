#!/usr/bin/env bash
# On the leased machine: the database, Redis, the API and a temporary public address. Safe to repeat
# after a failure. Every password is made here, stays here, and is gone with the machine.
set -euo pipefail
umask 077
R=$HOME/rig; T=$R/tools; PG=$T/usr/lib/postgresql/16/bin
mkdir -p "$R/run" "$R/log" "$R/uploads"
cd "$R"
services() { LD_LIBRARY_PATH="$T/lib" "$@"; }

if [ ! -f secrets ]; then
  s() { openssl rand -hex 32; }
  cat > secrets <<S
OWNER=$(s)
APP=$(s)
SYSTEM=$(s)
WORKER=$(s)
REDIS=$(s)
JWT_SECRET=$(s)
OTP_SECRET=$(s)
WEB_PROXY_SECRET=$(s)
FIELD_KEYS=k1:$(openssl rand -base64 32)
S
fi
. ./secrets

if [ ! -f data/PG_VERSION ]; then
  printf %s "$OWNER" > run/pw
  services "$PG/initdb" -D data -U familia --pwfile=run/pw --auth=scram-sha-256 -E UTF8 --locale=C.UTF-8 > log/initdb.log
  rm run/pw
fi
# Only this machine can reach the database and Redis.
if ! services "$PG/pg_ctl" -D data status > /dev/null; then
  services "$PG/pg_ctl" -D data -l log/postgres.log -w \
    -o "-c listen_addresses=127.0.0.1 -c port=5432 -c unix_socket_directories=$R/run -c jit=off -c fsync=off" start > /dev/null
fi
export PGPASSWORD=$OWNER
sql() { services "$PG/psql" -v ON_ERROR_STOP=1 -qAtX -h "$R/run" -U familia -d "$1"; }
[ "$(echo "SELECT 1 FROM pg_database WHERE datname='familia_dev'" | sql postgres)" = 1 ] || echo "CREATE DATABASE familia_dev" | sql postgres
# The same users as deploy/postgres/dev-roles.sql, with passwords of their own.
for pair in "app $APP" "system $SYSTEM" "worker $WORKER"; do
  set -- $pair
  sql familia_dev <<S
SELECT 'CREATE ROLE familia_$1 NOLOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='familia_$1') \gexec
SELECT 'CREATE ROLE familia_$1_rig LOGIN PASSWORD ''$2'' IN ROLE familia_$1' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='familia_$1_rig') \gexec
S
done
unset PGPASSWORD

cat > run/redis.conf <<S
bind 127.0.0.1
port 6379
requirepass $REDIS
save ""
dir $R/run
S
if ! pgrep -f "$T/bin/redis-server" > /dev/null; then
  LD_LIBRARY_PATH="$T/lib" setsid nohup "$T/bin/redis-server" run/redis.conf > log/redis.log 2>&1 < /dev/null &
fi

db() { echo "postgres://$1:$2@127.0.0.1:5432/familia_dev"; }
# Development, because only there the API may write sign-in codes to its output, where the rig reads
# them. In production it refuses to start with DEV_PRINT_OTP. Everything else is as strict as there.
cat > api.env <<S
NODE_ENV=development
PORT=3000
CHECKPOINT_DISABLE=1
DEV_PRINT_OTP=1
TESTERS_ONLY=1
FAMILY_ENABLED=1
SUPPORT_EMAIL=support@example.com
OPEN_COUNTRIES=US
WEB_ORIGINS=http://localhost:3001
TRUSTED_PROXY_HOPS=1
JWT_SECRET=$JWT_SECRET
OTP_SECRET=$OTP_SECRET
WEB_PROXY_SECRET=$WEB_PROXY_SECRET
FIELD_KEYS=$FIELD_KEYS
DATABASE_URL=$(db familia_app_rig "$APP")
SYSTEM_DATABASE_URL=$(db familia_system_rig "$SYSTEM")
REDIS_URL=redis://:$REDIS@127.0.0.1:6379
LOCAL_STORAGE_ROOT=$R/uploads
S
set -a; . ./api.env; set +a
export PATH="$T/bin:$PATH"
cd api
# The machine has OpenSSL 1.1 next to 3, and Prisma takes the wrong one for it.
one() { ls -d $1 | head -1; }
export PRISMA_QUERY_ENGINE_LIBRARY=$(one "$PWD/node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node")
export PRISMA_SCHEMA_ENGINE_BINARY=$(one "$PWD/node_modules/.pnpm/@prisma+engines@*/node_modules/@prisma/engines/schema-engine-debian-openssl-3.0.x")
MIGRATION_DATABASE_URL=$(db familia "$OWNER") node node_modules/prisma/build/index.js migrate deploy > ../log/migrate.log 2>&1 ||
  { tail -30 ../log/migrate.log; exit 1; }
tail -1 ../log/migrate.log
if ! curl -fsS -m 2 -o /dev/null http://127.0.0.1:3000/health/live 2> /dev/null; then
  RIG_LISTEN=127.0.0.1 setsid nohup node --require "$R/loopback.cjs" dist/main.js > ../log/api.log 2>&1 < /dev/null &
fi
for _ in $(seq 60); do
  curl -fsS -m 2 http://127.0.0.1:3000/health/ready 2> /dev/null && { echo; echo "API ready"; exit 0; }
  pgrep -f "dist/main.js" > /dev/null || break
  sleep 1
done
echo "the API did not start"; tail -40 ../log/api.log; exit 1
