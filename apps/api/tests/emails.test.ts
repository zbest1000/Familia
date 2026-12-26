// One person, one account, however the address is typed.

import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, runPrismaCli, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";

import type { INestApplication } from "@nestjs/common";

const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let owner: PrismaClient;
let app: INestApplication;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: "1" });
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
});

afterAll(async () => {
  await app?.close();
  process.env = { ...originalEnv };
  await owner?.$disconnect();
  await ses?.close();
  await db?.drop();
});

let client = 0;
const post = (path: string, body: object) =>
  request(app.getHttpServer())
    .post(path)
    // A different address each time, so that the rate limit plays no part.
    .set("X-Forwarded-For", `10.0.${++client >> 8}.${client & 255}`)
    .send(body);

async function startChallenge(purpose: "signin" | "signup", email: string) {
  const res = await post(`/auth/${purpose}/start`, { email }).expect(200);
  return { challengeId: res.body.challengeId as string, code: ses.lastCode() };
}

it("signs in with a different capitalisation than at sign-up", async () => {
  const signup = await startChallenge("signup", " Ada@Example.com ");
  const created = await post("/auth/signup/verify", { ...signup, firstName: "Ada" }).expect(200);
  const user = await owner.user.findUniqueOrThrow({ where: { id: created.body.userId } });
  expect(user.email).toBe("ada@example.com");

  const signin = await startChallenge("signin", "ada@example.com");
  const again = await post("/auth/signin/verify", signin).expect(200);
  expect(again.body.userId).toBe(user.id);

  const duplicate = await startChallenge("signup", "ADA@example.com");
  await post("/auth/signup/verify", { ...duplicate, firstName: "Ada" }).expect(409);
  const stored = await owner.authChallenge.findMany({ distinct: ["email"] });
  expect(stored.map((c) => c.email)).toEqual(["ada@example.com"]);
});

it("answers 409 to the second of two simultaneous sign-ups for one email", async () => {
  for (let round = 0; round < 10; round++) {
    const email = `twins${round}@example.com`;
    const challenges = [
      await startChallenge("signup", email),
      await startChallenge("signup", email.toUpperCase()),
    ];
    const responses = await Promise.all(
      challenges.map((c) => post("/auth/signup/verify", { ...c, firstName: "Twin" })),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await owner.user.count({ where: { email } })).toBe(1);
  }
});

it("refuses to store an address that is not normalised", async () => {
  await expect(createUser(db, "Upper@example.com")).rejects.toThrow("User_email_normalised");
  await expect(createUser(db, " space@example.com")).rejects.toThrow("User_email_normalised");
});

describe("the migration of existing addresses", () => {
  beforeEach(async () => {
    await owner.user.deleteMany();
    await owner.authChallenge.deleteMany();
    // As before the migration.
    await owner.$executeRaw`ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_email_normalised"`;
    await owner.$executeRaw`ALTER TABLE "AuthChallenge" DROP CONSTRAINT IF EXISTS "AuthChallenge_email_normalised"`;
  });

  const migrate = () =>
    runPrismaCli(
      [
        "db",
        "execute",
        "--schema",
        "prisma/schema.prisma",
        "--file",
        join("prisma/migrations", "20261227020200_normalise_emails", "migration.sql"),
      ],
      db.ownerUrl,
    );

  it("normalises accounts and sign-in codes", async () => {
    const { userId } = await createUser(db, " Grace@Example.com\t");
    await createUser(db, "ada@example.com");
    const before = await owner.user.findUniqueOrThrow({ where: { id: userId } });
    await owner.user.create({ data: { firstName: "No email" } });
    await owner.authChallenge.create({
      data: { email: "Grace@Example.com", codeHash: "", purpose: "signin", expiresAt: new Date() },
    });

    await migrate();

    const after = await owner.user.findUniqueOrThrow({ where: { id: userId } });
    expect(after).toEqual({ ...before, email: "grace@example.com" });
    expect((await owner.authChallenge.findFirstOrThrow()).email).toBe("grace@example.com");
    await expect(createUser(db, "GRACE@example.com")).rejects.toThrow("User_email_normalised");
  });

  it("stops, and changes nothing, if two accounts would share an address", async () => {
    const accounts = [
      await createUser(db, "Dup@example.com"),
      await createUser(db, "dup@example.com"),
      await createUser(db, "Other@example.com"),
    ];
    const error = await migrate().then(
      () => "migrated",
      (err: Error) => err.message,
    );
    expect(error).toContain("2 accounts would share an email address");
    expect(error).toContain(accounts[0]?.userId);
    expect(error).toContain(accounts[1]?.userId);
    expect(error).not.toContain(accounts[2]?.userId);
    expect(error).not.toMatch(/dup@example/i);

    const emails = (await owner.user.findMany()).map((u) => u.email).sort();
    expect(emails).toEqual(["Dup@example.com", "Other@example.com", "dup@example.com"]);
  });
});
