// The database that the migrations make is the one that prisma/schema.prisma describes, also in
// its defaults. Otherwise the next migration would quietly "repair" one of them.

import { execFile } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, type TestDb } from "../support/db";

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db?.drop();
});

it("the schema and the migrations say the same", async () => {
  const cli = join(dirname(require.resolve("prisma/package.json")), "build/index.js");
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      ...[cli, "migrate", "diff", "--script", "--from-url", db.ownerUrl],
      ...["--to-schema-datamodel", "prisma/schema.prisma"],
    ],
    { cwd: resolve(__dirname, "../..") },
  );
  expect(stdout.trim()).toBe("-- This is an empty migration.");
}, 60_000);
