// The harness itself: later tests rely on it cleaning up and on its users.

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { AuthGuard } from "../src/auth/auth.guard";
import { JwtService } from "../src/auth/jwt.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

it("injects dependencies that are declared by type alone", () => {
  // Neither service uses @Inject, so this needs decorator metadata.
  const guard = app.get(AuthGuard) as unknown as { jwt: unknown };
  expect(guard.jwt).toBeInstanceOf(JwtService);
});

it("creates a user whose bearer token the app accepts as valid", async () => {
  const user = await createUser(db, "ada@example.com");

  const claims = app.get(JwtService).verifyAccessToken(user.bearer);
  expect(claims).toMatchObject({ sub: user.userId, email: "ada@example.com" });

  const session = await owner.session.findUniqueOrThrow({ where: { id: claims?.sid ?? "" } });
  expect(session).toMatchObject({ userId: user.userId, revokedAt: null });
  const profile = await owner.profile.findUniqueOrThrow({ where: { id: user.profileId } });
  expect(profile).toMatchObject({ ownerUserId: user.userId, kind: "self" });
});

it("makes separate databases at the same time and drops each completely", async () => {
  const dbs = await Promise.all([createTestDb(), createTestDb(), createTestDb()]);
  const databases = dbs.map((d) => new URL(d.ownerUrl).pathname.slice(1));
  const logins = dbs.flatMap((d) =>
    [d.appUrl, d.systemUrl, d.workerUrl].map((url) => new URL(url).username),
  );
  const count = async () => {
    const [row] = await owner.$queryRaw<{ databases: number; logins: number }[]>`
      SELECT
        (SELECT count(*)::int FROM pg_database WHERE datname = ANY(${databases})) AS databases,
        (SELECT count(*)::int FROM pg_roles WHERE rolname = ANY(${logins})) AS logins`;
    return row;
  };
  expect(await count()).toEqual({ databases: 3, logins: 9 });

  // Still connected on purpose: an open connection must not block the drop.
  const client = new PrismaClient({ datasourceUrl: dbs[0].appUrl });
  await client.$connect();
  await Promise.all(dbs.map((d) => d.drop()));
  await client.$disconnect();

  expect(await count()).toEqual({ databases: 0, logins: 0 });
  await expect(dbs[0].drop()).resolves.toBeUndefined();
}, 60_000);
