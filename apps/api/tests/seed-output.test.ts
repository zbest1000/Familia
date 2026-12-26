// The seed tool must never print any part of the owner's database URL.

import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { expect, it } from "vitest";

const SEED_ROOT = resolve(__dirname, "../../../tools/seed");
const tsx = createRequire(join(SEED_ROOT, "package.json")).resolve("tsx");

/** Everything the real tool prints when it refuses to run. It never connects. */
async function output(url: string | undefined): Promise<string> {
  const env = { PATH: process.env.PATH, ...(url && { MIGRATION_DATABASE_URL: url }) };
  const failure = await promisify(execFile)(process.execPath, ["--import", tsx, "src/index.ts"], {
    cwd: SEED_ROOT,
    env,
    timeout: 50_000,
  }).then(
    () => Promise.reject(new Error("the seed tool did not refuse")),
    (err: { code: number; stdout: string; stderr: string }) => err,
  );
  const printed = failure.stdout + failure.stderr;
  expect(failure.code, printed).toBe(2);
  return printed;
}

it.each([
  "postgres://zowner:zsecretpw@zhost.example.com:5432/zprod?sslmode=require",
  // Malformed, without an "@"
  "postgres://zsecretpw",
  "postgres://zowner:zsecretpw",
  "postgres://zhost/zsecretpw",
  "postgres:zowner:zsecretpw",
  "postgresql:///zprod?password=zsecretpw",
  "zsecretpw",
  // Malformed, with one
  "postgres://zowner:12/zsecretpw@zhost/zprod",
  "postgres://zowner:12#zsecretpw@zhost/zprod",
  "zowner:zsecretpw@zhost/zprod",
])(
  "refuses %s without printing any of it",
  async (url) => {
    const printed = await output(url);
    expect(printed).toContain("MIGRATION_DATABASE_URL is <set>");
    for (const part of ["zowner", "zsecretpw", "zhost", "zprod", "postgres"]) {
      expect(printed).not.toContain(part);
    }
  },
  60_000,
);

it("says when the variable is missing", async () => {
  expect(await output(undefined)).toContain("MIGRATION_DATABASE_URL is <unset>");
}, 60_000);
