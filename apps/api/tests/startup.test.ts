// Row-level security does nothing for a powerful database user, so the API and
// the worker must not start with one.

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { startWorker } from "./support/worker";

type Url = "appUrl" | "systemUrl" | "workerUrl";

let db: TestDb;
let owner: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
});

/** The error that stopped it, or "started". */
async function start(kind: Url, urls: TestDb): Promise<string> {
  if (kind === "workerUrl") {
    const { child, output } = startWorker({ WORKER_DATABASE_URL: urls.workerUrl });
    const started = new Promise((done) => {
      const timer = setInterval(() => {
        if (output().includes("worker started")) child.kill("SIGKILL");
      }, 50);
      child.once("exit", (code) => {
        clearInterval(timer);
        done(code);
      });
    });
    return (await started) === 1 ? output() : "started";
  }
  try {
    const app = await createTestApp(urls);
    await app.close();
    return "started";
  } catch (err) {
    return (err as Error).message;
  }
}

// Each case changes only this test's own login users, which db.drop() removes.
const powers: [string, (login: string) => string[], (login: string) => string[]][] = [
  ["is a superuser", (l) => [`ALTER ROLE ${l} SUPERUSER`], (l) => [`ALTER ROLE ${l} NOSUPERUSER`]],
  [
    "can bypass row-level security",
    (l) => [`ALTER ROLE ${l} BYPASSRLS`],
    (l) => [`ALTER ROLE ${l} NOBYPASSRLS`],
  ],
  [
    "owns a table",
    (l) => [`CREATE TABLE "Owned" (id text)`, `ALTER TABLE "Owned" OWNER TO ${l}`],
    () => [`DROP TABLE "Owned"`],
  ],
];

function viaRole([reason, grant]: (typeof powers)[number]): (typeof powers)[number] {
  const role = (login: string) => login.replace(/"$/, `_role"`);
  return [
    `belongs to a role that ${reason}`,
    (l) => [`CREATE ROLE ${role(l)} NOLOGIN`, ...grant(role(l)), `GRANT ${role(l)} TO ${l}`],
    (l) => [`DROP TABLE IF EXISTS "Owned"`, `DROP ROLE ${role(l)}`],
  ];
}

const VARIABLES = [
  ["DATABASE_URL", "appUrl"],
  ["SYSTEM_DATABASE_URL", "systemUrl"],
  ["WORKER_DATABASE_URL", "workerUrl"],
] as const;

it.each(
  VARIABLES.flatMap(([variable, kind]) =>
    [...powers, ...powers.map(viaRole)].map(
      ([reason, grant, undo]) => [variable, reason, kind, grant, undo] as const,
    ),
  ),
)("does not start when the %s user %s", async (variable, reason, kind, grant, undo) => {
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of keys
  const url = new URL(db[kind]);
  const login = `"${url.username}"`;
  let message: string;
  try {
    for (const statement of grant(login)) await owner.$executeRawUnsafe(statement);
    message = await start(kind, db);
  } finally {
    for (const statement of undo(login)) await owner.$executeRawUnsafe(statement);
  }
  expect(message).toMatch(new RegExp(`(^|\\W)${variable} must use a restricted database user`));
  expect(message).toContain(reason.replace("belongs to a role that ", ""));
  for (const part of [url.username, url.password, url.pathname.slice(1), "postgres://"]) {
    expect(message).not.toContain(part);
  }
});

it.each(VARIABLES)("starts with the restricted %s user", async (_variable, kind) => {
  expect(await start(kind, db)).toBe("started");
});

// The other two exist and are restricted too, so nothing else would notice.
it.each([
  ["DATABASE_URL", "appUrl", "familia_app", "systemUrl"],
  ["DATABASE_URL", "appUrl", "familia_app", "workerUrl"],
  ["SYSTEM_DATABASE_URL", "systemUrl", "familia_system", "appUrl"],
  ["WORKER_DATABASE_URL", "workerUrl", "familia_worker", "appUrl"],
] as const)("does not start when %s (%s, %s) is the %s", async (variable, kind, group, other) => {
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of keys
  const message = await start(kind, { ...db, [kind]: db[other] });
  expect(message).toContain(
    `${variable} must use a database user that belongs to the role ${group}, and to no other`,
  );
  expect(message).not.toContain("postgres://");
});

it("does not start with one user for everything", async () => {
  const login = `"${new URL(db.appUrl).username}"`;
  await owner.$executeRawUnsafe(`GRANT familia_system TO ${login}`);
  try {
    expect(await start("appUrl", db)).toContain("and to no other");
  } finally {
    await owner.$executeRawUnsafe(`REVOKE familia_system FROM ${login}`);
  }
});

it("does not start as the database owner", async () => {
  expect(await start("appUrl", { ...db, appUrl: db.ownerUrl })).toContain("is a superuser");
});
