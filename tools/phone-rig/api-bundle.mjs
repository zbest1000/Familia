// Makes the two files that server-up sends: the API at a commit, and what runs it (Node, Postgres 16,
// Redis). The leased Ubuntu gives no root and no package manager, so these come from this machine,
// which is the same Ubuntu 24.04.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, join } from "node:path";

import { BUILD, RIG, SRC, checkout, run, say } from "./lib.mjs";

const pack = (folder, file) => {
  run("bash", [
    "-c",
    'set -o pipefail; tar -C "$1" -cf - . | xz -T0 -2 > "$2.new" && mv "$2.new" "$2"',
    "-",
    folder,
    file,
  ]);
  rmSync(folder, { recursive: true, force: true });
};

/** `file` is for Ubuntu. `phoneFile` is the same without the parts for this processor, as Android can unpack it. */
export function apiBundle(commit) {
  const sha = checkout(commit);
  const file = join(BUILD, `api-${sha.slice(0, 12)}.tar.xz`);
  const phoneFile = file.replace(".tar.xz", "-phone.tar.gz");
  if (existsSync(file) && existsSync(phoneFile)) return { sha, file, phoneFile };
  say("packing the API");
  const folder = join(BUILD, "api");
  rmSync(folder, { recursive: true, force: true });
  const options = {
    cwd: SRC,
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, CI: "1", CHECKPOINT_DISABLE: "1" },
  };
  // As in apps/api/Dockerfile.
  run("pnpm", ["--filter", "@familia/api", "deploy", "--prod", folder], options);
  run(
    "pnpm",
    [
      "--filter",
      "@familia/api",
      "prisma",
      "generate",
      `--schema=${join(folder, "prisma/schema.prisma")}`,
    ],
    options,
  );
  run("bash", [
    "-c",
    `set -o pipefail; tar -C "$1" --hard-dereference --exclude='*-openssl-*' --exclude='*linux-x64*' -cf - . | gzip -6 > "$2.new" && mv "$2.new" "$2"`,
    "-",
    folder,
    phoneFile,
  ]);
  pack(folder, file);
  return { sha, file, phoneFile };
}

export function toolsBundle() {
  const file = join(BUILD, "tools-2.tar.xz");
  if (existsSync(file)) return file;
  say("packing Node, Postgres and Redis");
  const folder = join(BUILD, "tools");
  rmSync(folder, { recursive: true, force: true });
  for (const made of ["bin", "lib"]) mkdirSync(join(folder, made), { recursive: true });
  copyFileSync(process.execPath, join(folder, "bin/node"));
  const pg = "usr/lib/postgresql/16";
  const share = "usr/share/postgresql/16";
  // The same folders below a new root: Postgres finds one from the other.
  for (const part of [pg, share]) {
    if (!existsSync(`/${part}`))
      throw new Error(
        "This machine needs Postgres 16 and Redis: apt install postgresql-16 redis-server",
      );
    cpSync(`/${part}`, join(folder, part), {
      recursive: true,
      dereference: true,
      filter: (path) => !/llvmjit|bitcode/.test(path),
    });
  }
  const redis = run("bash", ["-c", 'readlink -f "$(command -v redis-server)"'], {
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
  copyFileSync(redis, join(folder, "bin/redis-server"));
  const needs = run(
    "bash",
    [
      "-c",
      'ldd "$@" 2>/dev/null | sed -n "s/.*=> \\(\\/[^ ]*\\).*/\\1/p" | sort -u',
      "-",
      redis,
      ...["postgres", "initdb", "psql", "pg_ctl", "pg_isready"].map((name) => `/${pg}/bin/${name}`),
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  // Not the parts of glibc, which must be the machine's own.
  for (const lib of needs
    .trim()
    .split("\n")
    .filter(
      (path) => !/\/(libc|libm|libdl|librt|libpthread|libresolv|ld-linux[^/]*)\.so/.test(path),
    )) {
    copyFileSync(lib, join(folder, "lib", basename(lib)));
  }
  pack(folder, file);
  return file;
}

/** For a server on the leased phone itself: see phone-tools.sh. */
export function phoneToolsBundle() {
  // Prisma's engines must be of the same version as the repo's Prisma.
  const [, prisma] =
    /'@prisma\/engines@([\d.]+)'/.exec(readFileSync(join(SRC, "pnpm-lock.yaml"), "utf8")) ?? [];
  if (!prisma) throw new Error("No @prisma/engines in pnpm-lock.yaml");
  const file = join(BUILD, `phone-tools-1-prisma-${prisma}.tar.gz`);
  if (!existsSync(file)) {
    say("packing Node, Postgres and Redis for the phone");
    run("bash", [join(RIG, "phone-tools.sh"), file]);
  }
  return file;
}
