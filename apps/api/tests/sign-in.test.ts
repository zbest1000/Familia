// Sign-up, sign-in and sessions, end to end, with the restricted database users.

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { EmailService } from "../src/email/email.service";

import { createTestApp } from "./support/app";
import { createTestDb, finishAccount, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

const EMAIL = "ada@example.com";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let system: PrismaClient;
let lastCode = "";

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  system = new PrismaClient({ datasourceUrl: db.systemUrl });
  vi.spyOn(app.get(EmailService), "sendOtp").mockImplementation(async ({ code }) => {
    lastCode = code;
  });
});

afterAll(async () => {
  await system?.$disconnect();
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const http = () => request(app.getHttpServer());

async function startChallenge(purpose: "signup" | "signin"): Promise<string> {
  const res = await http().post(`/auth/${purpose}/start`).send({ email: EMAIL }).expect(200);
  return res.body.challengeId;
}

it("signs up, signs in, refreshes and signs out", async () => {
  const signup = await http()
    .post("/auth/signup/verify")
    .send({ challengeId: await startChallenge("signup"), code: lastCode, firstName: "Ada" })
    .expect(200);
  const { userId } = signup.body;
  await finishAccount(db, EMAIL);

  const signin = await http()
    .post("/auth/signin/verify")
    .send({ challengeId: await startChallenge("signin"), code: lastCode })
    .expect(200);
  expect(signin.body.userId).toBe(userId);

  const refreshed = await http()
    .post("/auth/refresh")
    .send({ refreshToken: signin.body.refreshToken })
    .expect(200);
  // The refresh ended the session that it replaced.
  await http()
    .get("/users/me")
    .set("Authorization", `Bearer ${signin.body.accessToken}`)
    .expect(401);

  const auth = `Bearer ${refreshed.body.accessToken}`;
  const me = await http().get("/users/me").set("Authorization", auth).expect(200);
  expect(me.body).toMatchObject({ id: userId, email: EMAIL, firstName: "Ada" });

  // The new user's own profile exists, so they can add a record straight away.
  await http()
    .post("/health/conditions")
    .set("Authorization", auth)
    .send({ name: "Asthma" })
    .expect(201);

  await http().delete("/auth/signout").set("Authorization", auth).expect(204);
  await http().get("/users/me").set("Authorization", auth).expect(401);

  const events = await owner.auditEntry.findMany({
    where: { targetUserId: userId, eventType: { startsWith: "auth." } },
    orderBy: { createdAt: "asc" },
  });
  expect(events.map((e) => e.eventType)).toEqual([
    "auth.signed_in",
    "auth.signed_in",
    "auth.signed_out",
  ]);
});

it("counts a wrong code against the challenge", async () => {
  const challengeId = await startChallenge("signin");
  const wrong = lastCode === "00000000" ? "00000001" : "00000000";
  await http().post("/auth/signin/verify").send({ challengeId, code: wrong }).expect(401);
  const challenge = await owner.authChallenge.findUniqueOrThrow({ where: { id: challengeId } });
  expect(challenge).toMatchObject({ attempts: 1, consumedAt: null });
});

it("records when a session was last used", async () => {
  const signin = await http()
    .post("/auth/signin/verify")
    .send({ challengeId: await startChallenge("signin"), code: lastCode })
    .expect(200);
  const [session] = await owner.session.findMany({ orderBy: { createdAt: "desc" }, take: 1 });
  if (!session) throw new Error("no session");
  const long = new Date("2020-01-01T00:00:00Z");
  await owner.session.update({ where: { id: session.id }, data: { lastSeenAt: long } });

  await http()
    .get("/users/me")
    .set("Authorization", `Bearer ${signin.body.accessToken}`)
    .expect(200);
  // Written after the response, so wait for it.
  await vi.waitFor(async () => {
    const now = await owner.session.findUniqueOrThrow({ where: { id: session.id } });
    expect(now.lastSeenAt.getTime()).toBeGreaterThan(long.getTime());
  }, 5_000);
});

it("creates nothing when signing up fails part way", async () => {
  // The account and its profile are written before the audit entry: make that fail.
  await owner.$executeRaw`REVOKE INSERT ON "AuditEntry" FROM familia_system`;
  const before = await owner.user.count();
  try {
    const start = await http()
      .post("/auth/signup/start")
      .send({ email: "grace@example.com" })
      .expect(200);
    await http()
      .post("/auth/signup/verify")
      .send({ challengeId: start.body.challengeId, code: lastCode, firstName: "Grace" })
      .expect(500);
  } finally {
    await owner.$executeRaw`GRANT INSERT ON "AuditEntry" TO familia_system`;
  }
  expect(await owner.user.count()).toBe(before);
});

it("does not let the sign-in role read profiles or change users", async () => {
  expect(await owner.profile.count()).toBeGreaterThan(0);
  expect(await system.profile.findMany()).toEqual([]);
  expect((await system.user.updateMany({ data: { firstName: "Changed" } })).count).toBe(0);
});
