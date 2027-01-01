#!/usr/bin/env bash
# phone-tools.sh <out.tar.gz>: Node, Postgres 16, Redis and Prisma's engines for arm64, made to start on
# Android, which has none of the system files of a usual Linux. Everything lives below $AT there.
set -euo pipefail
out=$1; here=$(cd "$(dirname "$0")" && pwd)
AT=/data/local/tmp/rig/tools
NODE=22.24.0; PG=16.16.0-beta.19
work=$(mktemp -d "$here/build/tools-XXXX"); trap 'rm -rf "$work"' EXIT
cd "$work"; mkdir -p t/bin t/lib t/locale apt/lists/partial debs x

# Libraries and Redis from Ubuntu 24.04 for arm64. Its packages are signed, and apt checks that.
echo "deb [arch=arm64 signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] http://ports.ubuntu.com/ubuntu-ports noble main universe
deb [arch=arm64 signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] http://ports.ubuntu.com/ubuntu-ports noble-updates main universe" > apt/sources.list
apt() { apt-get -qq -o APT::Architecture=arm64 -o APT::Architectures=arm64 -o APT::Sandbox::User=root \
  -o Dir::Etc::sourcelist="$work/apt/sources.list" -o Dir::Etc::sourceparts=/dev/null -o Dir::State::status=/dev/null \
  -o Dir::State::lists="$work/apt/lists" -o Dir::Cache::pkgcache= -o Dir::Cache::srcpkgcache= "$@"; }
apt update
(cd debs && apt download libc6 libgcc-s1 libstdc++6 libatomic1 zlib1g redis-server redis-tools libjemalloc2 liblzf1 \
  libsystemd0 libssl3t64 libcap2 libgcrypt20 libgpg-error0 liblz4-1 liblzma5 libzstd1 2>&1 | grep -v ^Get || true)
for deb in debs/*.deb; do dpkg-deb -x "$deb" x; done
find x -path '*aarch64-linux-gnu*' -name '*.so*' ! -path '*gconv*' ! -path '*/engines*' -exec cp -L {} t/lib/ \;
cp -L x/usr/bin/redis-check-rdb t/bin/redis-server
cp -r /usr/lib/locale/C.utf8 t/locale/

curl -fsSL -m 300 "https://nodejs.org/dist/v$NODE/node-v$NODE-linux-arm64.tar.xz" -o node.tar.xz
curl -fsSL -m 60 "https://nodejs.org/dist/v$NODE/SHASUMS256.txt" | grep " node-v$NODE-linux-arm64.tar.xz$" | sed 's/node-v.*/node.tar.xz/' | sha256sum -c --quiet
tar -xJf node.tar.xz --strip-components=1 -C x "node-v$NODE-linux-arm64/bin/node"; cp x/bin/node t/bin/

# Postgres with everything it needs, time zones too. npm checks the package.
npm pack --silent "@embedded-postgres/linux-arm64@$PG" > /dev/null
tar -xzf embedded-postgres-*.tgz package/native package/native/pg-symlinks.json 2> /dev/null || tar -xzf embedded-postgres-*.tgz package/native
mv package/native t/pg
node -e '
  const fs = require("fs"), path = require("path"), list = "t/pg/pg-symlinks.json";
  if (fs.existsSync(list)) for (const { source, target } of JSON.parse(fs.readFileSync(list)))
    fs.copyFileSync(path.join("t/pg", source.replace(/^native\//, "")), path.join("t/pg", target.replace(/^native\//, "")));'

# Prisma's engines, from its own download, for the version in the repo.
env PRISMA_CLI_BINARY_TARGETS=linux-arm64-openssl-3.0.x CHECKPOINT_DISABLE=1 bash -c '
  cd "$1" && node -e "
    const { createRequire } = require(\"module\");
    const engines = createRequire(createRequire(process.cwd() + \"/package.json\").resolve(\"prisma\"))(\"@prisma/engines\");
    engines.ensureBinariesExist().then(() => console.log(engines.getEnginesPath()));
  "' - "$here/src/apps/api" > engines-path
engines=$(tail -1 engines-path)
cp "$engines"/schema-engine-linux-arm64-openssl-3.0.x t/bin/schema-engine
cp "$engines"/libquery_engine-linux-arm64-openssl-3.0.x.so.node t/lib/

ndk=$(ls -d "${ANDROID_HOME:-/opt/android-sdk}"/ndk/*/toolchains/llvm/prebuilt/linux-x86_64/bin | tail -1)
"$ndk/clang" --target=aarch64-linux-gnu -O1 -fPIC -shared -nostdlib -fuse-ld=lld -Wl,-z,max-page-size=65536 -Wl,--allow-shlib-undefined \
  -Wl,-soname,librig.so -o t/lib/librig.so "$here/on-lease/android-shim.c"

# Android has no loader for these programs in the usual place, so each one is started by a small script
# that runs the loader. No setting for it reaches Android's own programs that way.
for file in t/bin/* t/pg/bin/*; do
  dir=$(dirname "$file"); name=$(basename "$file")
  mv "$file" "$dir/$name.bin"
  cat > "$file" <<N
#!/system/bin/sh
exec $AT/lib/ld-linux-aarch64.so.1 --library-path $AT/pg/lib:$AT/lib --preload $AT/lib/librig.so --argv0 $AT/${file#t/} $AT/${file#t/}.bin "\$@"
N
  chmod 755 "$file" "$file.bin"
done
# A second copy of a file here would only take time to send.
rm -f t/lib/*.py t/pg/lib/*.a t/lib/libstdc++.so.6.0*
tar -C t -cf - . | gzip -6 > "$out.new"; mv "$out.new" "$out"
