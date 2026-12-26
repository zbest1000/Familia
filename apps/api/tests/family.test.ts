// The family flows that work before the family tables have their own policies.

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let sender: TestUser;
let relative: TestUser;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  sender = await createUser(db, "sender@example.com");
  relative = await createUser(db, "relative@example.com");
  await owner.familyRelationship.create({
    data: { userId: sender.userId, relatedUserId: relative.userId, type: "cousin" },
  });
});

beforeEach(() => {
  // No jobs: another worker on this Redis server must not pick them up.
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

function as(user: TestUser, method: "get" | "post" | "delete", path: string) {
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  return request(app.getHttpServer())[method](path).set("Authorization", `Bearer ${user.bearer}`);
}

async function invite(): Promise<{ id: string; token: string }> {
  const body = { proposedRelationship: "cousin" };
  return (await as(sender, "post", "/family/invites").send(body).expect(201)).body;
}

it("creates an invite, shows it before sign-in and lets the other person decline", async () => {
  const { id, token } = await invite();
  const preview = await request(app.getHttpServer())
    .get(`/family/invites/by-token/${token}`)
    .expect(200);
  expect(preview.body).toMatchObject({ id, proposedRelationship: "cousin" });
  await as(relative, "post", `/family/invites/by-token/${token}/decline`).expect(201);
  const list = await as(sender, "get", "/family/invites").expect(200);
  expect(list.body).toContainEqual(expect.objectContaining({ id, state: "declined" }));
});

it("revokes an invite", async () => {
  const { id, token } = await invite();
  await as(sender, "delete", `/family/invites/${id}`).expect(200);
  await request(app.getHttpServer()).get(`/family/invites/by-token/${token}`).expect(404);
});

it("marks an invite as expired when someone opens it too late", async () => {
  const { id, token } = await invite();
  await owner.familyInvite.update({ where: { id }, data: { expiresAt: new Date(0) } });
  await as(relative, "post", `/family/invites/by-token/${token}/decline`).expect(404);
  expect((await owner.familyInvite.findUniqueOrThrow({ where: { id } })).state).toBe("expired");
});

it("sends an alert that the recipient can read and acknowledge", async () => {
  const alert = {
    type: "general_health_update",
    topic: "Zebrafever",
    recipientUserIds: [relative.userId],
  };
  const sent = await as(sender, "post", "/family/alerts").send(alert).expect(201);
  const inbox = await as(relative, "get", "/family/alerts/inbox").expect(200);
  expect(inbox.body).toEqual([expect.objectContaining({ alertId: sent.body.id })]);
  await as(relative, "post", `/family/alerts/${sent.body.id}/ack`).expect(201);

  const entries = await owner.auditEntry.findMany({ where: { subjectId: sent.body.id } });
  expect(entries.map((e) => e.eventType).sort()).toEqual([
    "alert.acknowledged",
    "alert.approved",
    "alert.created",
    "alert.delivered",
    "alert.previewed",
    "alert.sent",
  ]);
  const metadata = JSON.stringify(entries.map((e) => e.metadata));
  expect(metadata).not.toContain("Zebrafever");
  expect(metadata).not.toContain("health_update");
});

it("reports an alert as sent when the push queue is down", async () => {
  const queue = app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false });
  vi.mocked(queue.add).mockRejectedValueOnce(new Error("queue down"));
  await as(sender, "post", "/family/alerts")
    .send({
      type: "general_health_update",
      topic: "Checkup",
      recipientUserIds: [relative.userId],
    })
    .expect(201);
});
