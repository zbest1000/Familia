// The family flows over HTTP, with the restricted database users.

import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";
import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let sender: TestUser;
let relative: TestUser;

beforeAll(async () => {
  process.env.FAMILY_ENABLED = "1";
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

it("links two people who accept an invite, and unlinks both when one of them leaves", async () => {
  const parent = await createUser(db, "parent@example.com");
  const child = await createUser(db, "child@example.com");
  await owner.user.update({ where: { id: parent.userId }, data: { firstName: "Pat" } });
  await owner.user.update({ where: { id: child.userId }, data: { firstName: "Chris" } });
  const proposal = {
    proposedRelationship: "biological_child",
    proposedBiologicalLink: true,
    proposedPreset: "emergency",
  };
  const { id, token } = (await as(parent, "post", "/family/invites").send(proposal).expect(201))
    .body;

  const accept = `/family/invites/by-token/${token}/accept`;
  await as(parent, "post", accept).expect(409);
  const accepted = await as(child, "post", accept).expect(201);
  expect(accepted.body).toEqual({ state: "accepted", relationship: "biological_child" });
  // The link works once.
  await as(relative, "post", accept).expect(404);
  expect(await owner.familyInvite.findUniqueOrThrow({ where: { id } })).toMatchObject({
    state: "accepted",
    recipientUserId: child.userId,
    acceptedAt: expect.any(Date),
    declinedAt: null,
  });

  const relationshipsOf = async (user: TestUser) =>
    (await as(user, "get", "/family/relationships").expect(200)).body;
  const [mine] = await relationshipsOf(parent);
  // The name only: no email address, and nothing else from the account.
  expect(mine).toMatchObject({ type: "biological_child", biologicalLink: true });
  expect(mine.relatedUser).toEqual({ id: child.userId, firstName: "Chris", lastName: null });
  const [theirs] = await relationshipsOf(child);
  expect(theirs).toMatchObject({ type: "biological_parent", biologicalLink: true });
  expect(theirs.relatedUser).toEqual({ id: parent.userId, firstName: "Pat", lastName: null });

  const grants = (await as(parent, "get", "/family/grants").expect(200)).body;
  expect(grants).toEqual([
    expect.objectContaining({
      recipientUserId: child.userId,
      preset: "emergency",
      scopes: ["emergency_profile"],
      purposes: ["read"],
      state: "active",
    }),
  ]);
  expect(Math.abs(Date.now() - Date.parse(grants[0].validFrom))).toBeLessThan(60_000);

  // The child leaves, which also ends the access that the parent gave.
  const removed = await as(child, "delete", `/family/relationships/${theirs.id}`).expect(200);
  expect(removed.body).toEqual({ ok: true, revokedGrants: 1 });
  expect(await relationshipsOf(parent)).toEqual([]);
  expect(await relationshipsOf(child)).toEqual([]);
  const [grant] = (await as(parent, "get", "/family/grants").expect(200)).body;
  expect(grant.state).toBe("revoked");
  const audit = await as(parent, "get", "/audit").expect(200);
  expect(audit.body.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ eventType: "invite.accepted", actorUserId: child.userId }),
      expect.objectContaining({ eventType: "comanager.removed", actorUserId: child.userId }),
      expect.objectContaining({ eventType: "consent.revoked", subjectId: grant.id }),
    ]),
  );
});

it("lets only one of two people use the same link", async () => {
  const people = [
    await createUser(db, "first@example.com"),
    await createUser(db, "second@example.com"),
  ];
  const { token } = await invite();
  const accept = `/family/invites/by-token/${token}/accept`;
  const answers = await Promise.all(people.map(async (p) => (await as(p, "post", accept)).status));
  expect(answers.filter((status) => status === 201)).toHaveLength(1);
  // 409 if they were truly at the same time, 404 if one was a moment later.
  expect([404, 409]).toContain(answers.find((status) => status !== 201));
  expect(
    await owner.familyRelationship.count({
      where: { userId: sender.userId, relatedUserId: { in: people.map((p) => p.userId) } },
    }),
  ).toBe(1);
});

it("does not tell the sender an invite was revoked when it was accepted just before", async () => {
  const guest = await createUser(db, "guest@example.com");
  const body = { proposedRelationship: "cousin", proposedPreset: "emergency" };
  const { id, token } = (await as(sender, "post", "/family/invites").send(body).expect(201)).body;

  // The guest has accepted, but the change is not saved yet when the sender revokes.
  const { revoke } = await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_user_id', ${guest.userId}, true)`;
    const [row] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT app.accept_family_invite("tokenHash", 'cousin', 'cousin', 'test') AS ok
      FROM "FamilyInvite" WHERE id = ${id}`;
    expect(row?.ok).toBe(true);
    const revoke = as(sender, "delete", `/family/invites/${id}`).then((res) => res.status);
    await waitUntilBlocked(owner, 1);
    return { revoke };
  });
  expect(await revoke).toBe(409);
  expect((await owner.familyInvite.findUniqueOrThrow({ where: { id } })).state).toBe("accepted");
  expect(await owner.auditEntry.count({ where: { subjectId: id, toState: "revoked" } })).toBe(0);
  await as(guest, "post", `/family/invites/by-token/${token}/accept`).expect(404);
});

it("does not tell the sender an invite was answered when it had just expired", async () => {
  const body = { proposedRelationship: "cousin", proposedPreset: "emergency" };
  const { id } = (await as(sender, "post", "/family/invites").send(body).expect(201)).body;
  await owner.familyInvite.update({ where: { id }, data: { expiresAt: new Date(0) } });

  // Someone opens the link, which marks the invite as expired.
  const { revoke } = await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_user_id', 'signed-out', true)`;
    await tx.$queryRaw`
      SELECT app.find_family_invite("tokenHash") IS NOT NULL FROM "FamilyInvite" WHERE id = ${id}`;
    const revoke = as(sender, "delete", `/family/invites/${id}`).then((res) => res);
    await waitUntilBlocked(owner, 1);
    return { revoke };
  });
  const { status, body: answer } = await revoke;
  expect(status).toBe(409);
  expect(answer.message).toBe("this invite is no longer open");
});

describe("an anonymous alert", () => {
  let spouse: TestUser;
  let alertId: string;
  /** Anything that gives the sender away. */
  let secrets: RegExp;

  beforeAll(async () => {
    const anonymous = await createUser(db, "anonymous@example.com");
    spouse = await createUser(db, "recipient@example.com");
    const { userId } = anonymous;
    secrets = new RegExp(`${userId}|Quillon|203\\.0\\.113\\.7|spouse|care, planning`);
    await owner.user.update({ where: { id: userId }, data: { firstName: "Quillon" } });
    await owner.familyRelationship.createMany({
      data: [
        { userId, relatedUserId: spouse.userId, type: "spouse" },
        { userId: spouse.userId, relatedUserId: userId, type: "spouse" },
      ],
    });
    const add = vi
      .spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add")
      .mockResolvedValue({} as never);
    add.mockClear();
    const sent = await as(anonymous, "post", "/family/alerts")
      .send({
        type: "general_health_update",
        topic: "Checkup",
        personalNote: "Quillon here",
        recipientUserIds: [spouse.userId],
        disclosureMode: "anonymous",
      })
      .expect(201);
    alertId = sent.body.id;
    // The identity is kept for the record.
    const stored = await owner.auditEntry.findFirstOrThrow({
      where: { subjectId: alertId, targetUserId: spouse.userId },
    });
    expect(stored).toMatchObject({ actorUserId: userId, clientIp: expect.any(String) });
    // An address that no other request in this test comes from.
    await owner.auditEntry.updateMany({
      where: { subjectId: alertId },
      data: { clientIp: "203.0.113.7" },
    });

    // The push message.
    expect(add).toHaveBeenCalledOnce();
    expect(JSON.stringify(add.mock.calls)).not.toMatch(secrets);
  });

  it("does not tell the recipient who sent it through the API", async () => {
    const inbox = await as(spouse, "get", "/family/alerts/inbox").expect(200);
    expect(inbox.body).toEqual([expect.objectContaining({ alertId })]);
    expect(inbox.text).not.toMatch(secrets);

    await as(spouse, "post", `/family/alerts/${alertId}/ack`).expect(201);
    const all = await as(spouse, "get", "/audit").expect(200);
    expect(all.body.items).toHaveLength(2); // delivered and acknowledged
    const first = all.body.items[0].eventId;
    for (const query of ["", "?scope=by_me", "?eventType=alert.delivered", `?cursor=${first}`]) {
      const page = await as(spouse, "get", `/audit${query}`).expect(200);
      expect(page.body.items.length).toBeGreaterThan(0);
      expect(page.text).not.toMatch(secrets);
    }
  });

  it("does not tell the recipient who sent it through the database", async () => {
    // Where the recipient may see their own relative, whoever sent the alert.
    const family: string[] = ["FamilyRelationship"];
    const forbidden: string[] = ["AuthChallenge", "RecoveryCode", "Session", "TotpCredential"];
    const read = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
      app.get(UserDbService).run(spouse.userId, fn);
    for (const model of Object.values(Prisma.ModelName)) {
      if (family.includes(model) || forbidden.includes(model)) continue;
      const rows = await read((tx) => tx.$queryRawUnsafe(`SELECT * FROM "${model}"`));
      expect(JSON.stringify(rows), model).not.toMatch(secrets);
    }
    for (const call of ["received_alerts(50)", "audit_trail(false, NULL, NULL, 50)"]) {
      const rows = await read((tx) => tx.$queryRawUnsafe<object[]>(`SELECT * FROM app.${call}`));
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows), call).not.toMatch(secrets);
    }
  });
});
