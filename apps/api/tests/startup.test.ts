// What must stop a server before anyone uses it. Row-level security does nothing for a
// powerful database user, so the API and the worker must not start with one. And nobody
// may agree to a draft, except testers with made-up data.

import { randomBytes } from "node:crypto";

import { LEGAL } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

afterEach(() => vi.unstubAllEnvs());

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

describe("support, legal texts and open countries", () => {
  const LIVE = {
    NODE_ENV: "production",
    JWT_SECRET: randomBytes(32).toString("hex"),
    OTP_SECRET: randomBytes(32).toString("hex"),
    WEB_PROXY_SECRET: randomBytes(32).toString("hex"),
    REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
    SES_REGION: "us-east-1",
    SES_FROM_ADDRESS: "sender@example.com",
    S3_REGION: "us-east-1",
    S3_BUCKET: "documents",
    AWS_ACCESS_KEY_ID: "id",
    AWS_SECRET_ACCESS_KEY: "key",
    SUPPORT_EMAIL: "support@example.com",
    TESTERS_ONLY: "1",
  };

  function startWith(env: Record<string, string | undefined>): Promise<string> {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    return start("appUrl", db);
  }

  const drafts = Object.values(LEGAL).map(({ draft }) => ({ draft }));
  afterEach(() => {
    for (const [i, text] of Object.values(LEGAL).entries()) Object.assign(text, drafts[i]);
  });
  const setDrafts = (draft: boolean) => {
    for (const text of Object.values(LEGAL)) text.draft = draft;
  };
  // Whether or not the real texts are approved.
  beforeEach(() => setDrafts(true));

  it.each(["production", "prod", "", undefined])(
    "outside development (NODE_ENV=%j), it needs a support address and approved texts",
    async (NODE_ENV) => {
      const live = { ...LIVE, NODE_ENV };
      expect(await startWith(live)).toBe("started");
      for (const SUPPORT_EMAIL of [undefined, "", "support"]) {
        expect(await startWith({ ...live, SUPPORT_EMAIL })).toContain(
          "Refusing to start: SUPPORT_EMAIL",
        );
      }
      for (const TESTERS_ONLY of [undefined, "", "0"]) {
        expect(await startWith({ ...live, TESTERS_ONLY })).toMatch(
          /^Refusing to start: .*drafts.*TESTERS_ONLY=1/,
        );
      }
    },
  );

  it("one draft is enough to stop it, and with none it starts for everyone", async () => {
    setDrafts(false);
    expect(await startWith({ ...LIVE, TESTERS_ONLY: "" })).toBe("started");
    LEGAL.family_name_age.draft = true;
    const message = await startWith({ ...LIVE, TESTERS_ONLY: "" });
    expect(message).toContain("family_name_age");
    expect(message).not.toContain("health_data");
  });

  it.each(["development", "test"])("with NODE_ENV=%s, it starts without any", async (NODE_ENV) => {
    const none = { SUPPORT_EMAIL: undefined, TESTERS_ONLY: undefined, OPEN_COUNTRIES: undefined };
    expect(await startWith({ NODE_ENV, ...none })).toBe("started");
  });

  it.each([
    ["SUPPORT_EMAIL", "support"],
    ["TESTERS_ONLY", "yes"],
    ["OPEN_COUNTRIES", "US,XX"],
  ])("a mistake stops it even in development: %s=%s", async (name, value) => {
    const message = await startWith({ NODE_ENV: "development", [name]: value });
    expect(message).toContain(`Refusing to start: ${name}`);
  });
});
