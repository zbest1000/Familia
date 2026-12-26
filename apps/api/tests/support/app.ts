import { Test } from "@nestjs/testing";

import { AppModule } from "../../src/app.module";
import { UserDbService } from "../../src/common/user-db.service";
import { configureApp } from "../../src/configure-app";

import type { TestDb } from "./db";
import type { INestApplication } from "@nestjs/common";

/**
 * Starts the whole API against a test database. Close it before `db.drop()`.
 *
 * Refuses to start unless the app's own database connection is the restricted
 * user in `db.appUrl`: as the owner, every row-level security test would pass
 * without proving anything.
 *
 * Uses process.env, as production does, so run one app at a time per test file.
 */
export async function createTestApp(db: TestDb): Promise<INestApplication> {
  process.env.DATABASE_URL = db.appUrl;
  process.env.SYSTEM_DATABASE_URL = db.systemUrl;
  process.env.WORKER_DATABASE_URL = db.workerUrl;
  // The running app never has the owner's URL.
  delete process.env.MIGRATION_DATABASE_URL;

  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication({ logger: ["error"] });
  configureApp(app, ["http://localhost:3001"]);
  try {
    await app.init();
    await assertRestrictedConnection(app.get(UserDbService), db.appUrl);
  } catch (err) {
    await app.close();
    throw err;
  }
  return app;
}

async function assertRestrictedConnection(userDb: UserDbService, appUrl: string): Promise<void> {
  const [role] = await userDb.run(
    "any user",
    (tx) => tx.$queryRaw<{ name: string; superuser: boolean; bypass: boolean; owner: boolean }[]>`
    SELECT rolname AS name, rolsuper AS superuser, rolbypassrls AS bypass,
      EXISTS (
        SELECT 1 FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
          AND pg_has_role(relowner, 'MEMBER')
      ) AS owner
    FROM pg_roles WHERE rolname = current_user`,
  );
  const expected = decodeURIComponent(new URL(appUrl).username);
  if (!role || role.name !== expected || role.superuser || role.bypass || role.owner) {
    throw new Error(
      `The test app must connect as a restricted role, "${expected}", but connected as ${JSON.stringify(role)}`,
    );
  }
}
