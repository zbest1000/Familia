#!/system/bin/sh
# On the leased emulator: the database, Redis and the API, for the app on the same phone. Nothing
# outside can reach them, so there is no public address. Every password is made here and is gone with
# the machine. The same settings as start.sh.
set -eu
umask 077
R=/data/local/tmp/rig; T=$R/tools
cd $R
mkdir -p run log uploads tmp
export TMPDIR=$R/tmp HOME=$R TZ=UTC
pg() { program=$1; shift; LOCPATH=$T/locale LC_ALL=C.UTF-8 "$T/pg/bin/$program" "$@"; }
s() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }
OWNER=$(s); APP=$(s); SYSTEM=$(s); WORKER=$(s); REDIS=$(s)

printf %s "$OWNER" > run/pw
# Android has no /dev/shm, so what queries share goes into files.
pg initdb -D data -U familia --pwfile=run/pw --auth=scram-sha-256 -E UTF8 --locale=C.UTF-8 \
  -c dynamic_shared_memory_type=mmap -c shared_buffers=32MB > log/initdb.log 2>&1 || { cat log/initdb.log; exit 1; }
rm run/pw
single() { pg postgres --single -D data "$1" > log/setup.log 2>&1 && ! grep -E 'ERROR|FATAL' log/setup.log; }
echo "CREATE DATABASE familia_dev" | single postgres
# The same users as deploy/postgres/dev-roles.sql, with passwords of their own.
{
  for name in app system worker; do echo "CREATE ROLE familia_$name NOLOGIN"; done
  echo "CREATE ROLE familia_app_rig LOGIN PASSWORD '$APP' IN ROLE familia_app"
  echo "CREATE ROLE familia_system_rig LOGIN PASSWORD '$SYSTEM' IN ROLE familia_system"
  echo "CREATE ROLE familia_worker_rig LOGIN PASSWORD '$WORKER' IN ROLE familia_worker"
} | single familia_dev
LOCPATH=$T/locale LC_ALL=C.UTF-8 setsid nohup $T/pg/bin/postgres -D data -c listen_addresses=127.0.0.1 -c port=5432 \
  -c unix_socket_directories= -c fsync=off > log/postgres.log 2>&1 < /dev/null &

printf 'bind 127.0.0.1\nport 6379\nrequirepass %s\nsave ""\ndir %s\n' "$REDIS" "$R/run" > run/redis.conf
setsid nohup $T/bin/redis-server run/redis.conf > log/redis.log 2>&1 < /dev/null &

export NODE_ENV=development PORT=3000 CHECKPOINT_DISABLE=1 DEV_PRINT_OTP=1 TESTERS_ONLY=1 FAMILY_ENABLED=1
export SUPPORT_EMAIL=support@example.com OPEN_COUNTRIES=US WEB_ORIGINS=http://localhost:3001 TRUSTED_PROXY_HOPS=0
export JWT_SECRET=$(s) OTP_SECRET=$(s) WEB_PROXY_SECRET=$(s)
export FIELD_KEYS="k1:$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
export DATABASE_URL=postgres://familia_app_rig:$APP@127.0.0.1:5432/familia_dev
export SYSTEM_DATABASE_URL=postgres://familia_system_rig:$SYSTEM@127.0.0.1:5432/familia_dev
export REDIS_URL=redis://:$REDIS@127.0.0.1:6379 LOCAL_STORAGE_ROOT=$R/uploads
export PRISMA_QUERY_ENGINE_LIBRARY=$T/lib/libquery_engine-linux-arm64-openssl-3.0.x.so.node
export PRISMA_SCHEMA_ENGINE_BINARY=$T/bin/schema-engine

cd api
for attempt in 1 2 3 4 5; do
  if MIGRATION_DATABASE_URL=postgres://familia:$OWNER@127.0.0.1:5432/familia_dev \
    $T/bin/node node_modules/prisma/build/index.js migrate deploy > ../log/migrate.log 2>&1; then break; fi
  # The database may still be starting.
  if [ $attempt = 5 ] || ! grep -q P1001 ../log/migrate.log; then tail -30 ../log/migrate.log ../log/postgres.log; exit 1; fi
  sleep 1
done
tail -1 ../log/migrate.log
setsid nohup env RIG_LISTEN=127.0.0.2 $T/bin/node --require $R/loopback.cjs dist/main.js > ../log/api.log 2>&1 < /dev/null &
api=$!
$T/bin/node -e '
  const end = Date.now() + 90_000;
  (async function look() {
    const ok = await fetch("http://127.0.0.2:3000/health/ready").then((r) => r.ok && r.text(), () => false);
    if (ok) return console.log(ok);
    if (Date.now() > end) process.exit(1);
    setTimeout(look, 500);
  })();' || { tail -40 ../log/api.log; exit 1; }
