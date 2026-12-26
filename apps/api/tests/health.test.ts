import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";

import { PrismaService } from "../src/common/prisma.service";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let appClient: PrismaService;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  // The connection the running app uses, not a separate one with the same URL.
  appClient = app.get(PrismaService);
});

afterAll(async () => {
  await app?.close();
  await db?.drop();
});

it("connects as a restricted role", async () => {
  const [r] = await appClient.$queryRaw<{ su: boolean; bypass: boolean; owned: bigint }[]>`
    SELECT rolsuper AS su, rolbypassrls AS bypass,
      (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tableowner=current_user) AS owned
    FROM pg_roles WHERE rolname = current_user`;
  expect(r).toEqual({ su: false, bypass: false, owned: 0n });
});

it("reports ready", () => request(app.getHttpServer()).get("/health/ready").expect(200));

// /health/ready answers 200 even when the database is unreachable, so the
// status code alone does not show that the app reached this database.
it("reports the database as usable", async () => {
  const res = await request(app.getHttpServer()).get("/health/ready");
  expect(res.body).toEqual({ status: "ok", checks: { postgres: "ok" } });
});
