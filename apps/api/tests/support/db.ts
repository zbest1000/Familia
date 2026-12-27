// A real, separate Postgres database for each test file.
//
// The server comes from MIGRATION_DATABASE_URL (an owner who may create
// databases and roles), or the docker-compose server if that is not set.
// vitest.config.ts loads apps/api/.env first.

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { LEGAL } from "@familia/copy";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";

import { JwtService } from "../../src/auth/jwt.service";

const API_ROOT = resolve(__dirname, "../..");
const PRISMA_CLI = join(dirname(require.resolve("prisma/package.json")), "build/index.js");

const SERVER_URL =
  process.env.MIGRATION_DATABASE_URL ??
  // eslint-disable-next-line no-secrets/no-secrets -- local docker-compose login
  "postgres://familia:familia@localhost:5432/familia_dev";

// Shared by every database of one test run (set in vitest.config.ts), so that
// global-setup.ts can remove whatever a crashed test file left behind.
const RUN_ID = process.env.TEST_RUN_ID ?? randomBytes(4).toString("hex");

const LOGIN_ROLES = {
  app: "familia_app",
  system: "familia_system",
  worker: "familia_worker",
} as const;

export type TestDb = {
  /** Restricted: what the API uses for a signed-in user. */
  appUrl: string;
  /** Restricted: sign-in only. */
  systemUrl: string;
  /** Restricted: the text-extraction worker. */
  workerUrl: string;
  /** Owns every table and is not subject to row-level security. */
  ownerUrl: string;
  /** Removes the database and its login users. Safe to call twice. */
  drop(): Promise<void>;
};

/** With `schemaPath`, applies the migrations beside that schema instead of all of ours. */
export async function createTestDb(schemaPath?: string): Promise<TestDb> {
  // Named after the server URL's own database, so it is clear whose it is.
  const base = new URL(SERVER_URL).pathname.slice(1).replace(/\W/g, "_").slice(0, 30);
  const name = `${base}_${RUN_ID}_${randomBytes(4).toString("hex")}`;
  const ownerUrl = urlFor(name);
  const drop = () => dropDatabaseAndLogins(name);

  try {
    await onServer((server) => server.$executeRawUnsafe(`CREATE DATABASE "${name}"`));
    const schema = schemaPath ? ["--schema", schemaPath] : [];
    await runPrismaCli(["migrate", "deploy", ...schema], ownerUrl);

    const createLogin = async (kind: keyof typeof LOGIN_ROLES): Promise<string> => {
      const user = `${name}_${kind}`;
      const password = randomBytes(24).toString("hex");
      await onServer((server) =>
        server.$executeRawUnsafe(
          `CREATE ROLE "${user}" LOGIN PASSWORD '${password}' IN ROLE ${LOGIN_ROLES[kind]}`,
        ),
      );
      return urlFor(name, { user, password });
    };

    return {
      appUrl: await createLogin("app"),
      systemUrl: await createLogin("system"),
      workerUrl: await createLogin("worker"),
      ownerUrl,
      drop,
    };
  } catch (err) {
    // The first error is the useful one, so a failed cleanup must not replace it.
    await drop().catch((dropErr: unknown) =>
      console.error(`Could not drop test database ${name}:`, dropErr),
    );
    throw err;
  }
}

/** What a finished account has: see src/account/account-state.ts. */
const finished = () => ({
  dateOfBirth: new Date("1980-02-03"),
  country: "US",
  consentRecords: {
    create: (["terms", "health_data"] as const).map((kind) => ({
      kind,
      version: LEGAL[kind].version,
    })),
  },
});

/** Finishes an account that was made by signing up, so that every route answers it. */
export async function finishAccount(db: TestDb, email: string): Promise<void> {
  await withClient(db.ownerUrl, (owner) =>
    owner.user.update({ where: { email }, data: finished() }),
  );
}

/**
 * Adds a signed-in user with a finished account and their own profile. `bearer` is the access token
 * itself: send it as `Authorization: Bearer ${bearer}`.
 *
 * Inserts as the owner, so it does not depend on row-level security policies.
 */
export async function createUser(
  db: TestDb,
  email: string,
): Promise<{ userId: string; profileId: string; bearer: string }> {
  const jwt = new JwtService(new ConfigService());
  jwt.onModuleInit();
  const refresh = jwt.generateRefreshToken();

  const user = await withClient(db.ownerUrl, (owner) =>
    owner.user.create({
      data: {
        email,
        firstName: "Test",
        ...finished(),
        ownedProfiles: { create: { kind: "self", displayName: "Test" } },
        sessions: {
          create: {
            refreshTokenHash: refresh.hash,
            expiresAt: refresh.expiresAt,
            freshAuthAt: new Date(), // as after signing in
          },
        },
      },
      include: { ownedProfiles: true, sessions: true },
    }),
  );

  const [profile] = user.ownedProfiles;
  const [session] = user.sessions;
  if (!profile || !session) throw new Error("user was created without a profile or session");
  return {
    userId: user.id,
    profileId: profile.id,
    bearer: jwt.signAccessToken({ sub: user.id, sid: session.id, email }),
  };
}

/** Waits until `count` queries in this database wait for a lock. For testing races. */
export async function waitUntilBlocked(owner: PrismaClient, count: number): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const [row] = await owner.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (row && row.waiting >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`fewer than ${count} queries are waiting for a lock`);
}

/** Removes anything this test run did not clean up itself. Returns the names. */
export async function dropLeftoverTestDbs(): Promise<string[]> {
  const rows = await onServer(
    (server) => server.$queryRaw<{ name: string }[]>`
      SELECT datname AS name FROM pg_database WHERE position(${`_${RUN_ID}_`} in datname) > 0`,
  );
  const names = rows.map((r) => r.name);
  for (const name of names) await dropDatabaseAndLogins(name);
  return names;
}

async function dropDatabaseAndLogins(name: string): Promise<void> {
  await onServer(async (server) => {
    // The logins go first: if this is interrupted, the database is still there
    // for dropLeftoverTestDbs to find.
    for (const kind of Object.keys(LOGIN_ROLES)) {
      await server.$executeRawUnsafe(`DROP ROLE IF EXISTS "${name}_${kind}"`);
    }
    await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  });
}

/** Runs a Prisma command, such as `migrate deploy`, as the owner in `url`. */
export async function runPrismaCli(args: string[], url: string): Promise<void> {
  await promisify(execFile)(process.execPath, [PRISMA_CLI, ...args], {
    cwd: API_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: url,
      MIGRATION_DATABASE_URL: url,
      CHECKPOINT_DISABLE: "1",
      PRISMA_HIDE_UPDATE_MESSAGE: "1",
    },
  });
}

function urlFor(database: string, login?: { user: string; password: string }): string {
  const url = new URL(SERVER_URL);
  url.pathname = `/${database}`;
  if (login) {
    url.username = login.user;
    url.password = login.password;
  }
  return url.toString();
}

function onServer<T>(fn: (server: PrismaClient) => Promise<T>): Promise<T> {
  return withClient(SERVER_URL, fn);
}

async function withClient<T>(url: string, fn: (client: PrismaClient) => Promise<T>): Promise<T> {
  const client = new PrismaClient({ datasourceUrl: url });
  try {
    return await fn(client);
  } finally {
    await client.$disconnect();
  }
}
