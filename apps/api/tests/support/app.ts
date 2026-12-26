import { Test } from "@nestjs/testing";

import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/configure-app";

import type { TestDb } from "./db";
import type { INestApplication, LoggerService, LogLevel } from "@nestjs/common";

/**
 * Starts the whole API against a test database. Close it before `db.drop()`.
 *
 * The API itself refuses to start as an unrestricted database user, so a
 * row-level security test cannot pass by running as the owner.
 *
 * Uses process.env, as production does, so run one app at a time per test file.
 */
export async function createTestApp(
  db: TestDb,
  logger: LoggerService | LogLevel[] = ["error"],
): Promise<INestApplication> {
  process.env.DATABASE_URL = db.appUrl;
  process.env.SYSTEM_DATABASE_URL = db.systemUrl;
  process.env.WORKER_DATABASE_URL = db.workerUrl;
  // The running app never has the owner's URL.
  delete process.env.MIGRATION_DATABASE_URL;

  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication({ logger });
  configureApp(app, ["http://localhost:3001"]);
  try {
    await app.init();
  } catch (err) {
    await app.close();
    throw err;
  }
  return app;
}
