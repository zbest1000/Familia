// Rows that involve two people, and the database functions that let one person
// act on another's rows. Run as the app's restricted database user.

import { randomUUID } from "node:crypto";

import { ConfigService } from "@nestjs/config";
import { type Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { UserDbService } from "../../src/common/user-db.service";
import { createTestDb, createUser, type TestDb } from "../support/db";

type Tx = Prisma.TransactionClient;

let db: TestDb;
let owner: PrismaClient;
let userDb: UserDbService;

// New for each test. `me` and `relative` have a relationship on both sides;
// `stranger` has none with either.
let me: string;
let relative: string;
let stranger: string;
let myRelationshipId: string;

const REFUSED = "violates row-level security policy";

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  process.env.DATABASE_URL = db.appUrl;
  userDb = new UserDbService(new ConfigService());
});

afterAll(async () => {
  await userDb?.onModuleDestroy();
  await owner?.$disconnect();
  await db?.drop();
});

beforeEach(async () => {
  const newUserId = async () => (await createUser(db, `${randomUUID()}@example.com`)).userId;
  [me, relative, stranger] = [await newUserId(), await newUserId(), await newUserId()];
  myRelationshipId = await relate(me, relative);
  await relate(relative, me);
});

const as = <T>(userId: string, fn: (tx: Tx) => Promise<T>) => userDb.run(userId, fn);

async function relate(userId: string, relatedUserId: string, type = "cousin"): Promise<string> {
  return (await owner.familyRelationship.create({ data: { userId, relatedUserId, type } })).id;
}

async function grant(grantorUserId: string, recipientUserId: string): Promise<string> {
  const data = { preset: "emergency", consentTermsVersion: "test", state: "active" };
  const created = await owner.consentGrant.create({
    data: { ...data, grantorUserId, recipientUserId, scopes: ["emergency_profile"] },
  });
  return created.id;
}

const alertData = (senderUserId: string) => ({
  senderUserId,
  type: "general_health_update",
  topic: "Topic",
  personalNote: "private note",
  disclosureMode: "anonymous",
  state: "sent",
  contentHash: "test",
});

const recipientData = (alertId: string, recipientUserId: string) => ({
  alertId,
  recipientUserId,
  relationshipClass: "general_family",
  messageVariantKey: "test",
  renderedMessage: "Message",
  renderedMessageHash: "test",
  state: "delivered",
});

/** An alert from `sender` to `recipient`. Returns its ID. */
async function sendAlert(sender: string, recipient: string): Promise<string> {
  const { id } = await owner.alert.create({ data: alertData(sender) });
  await owner.alertRecipient.create({ data: recipientData(id, recipient) });
  return id;
}

describe("functions that run as the owner", () => {
  it("are open to the app only, and have a fixed search path", async () => {
    const functions = await owner.$queryRaw<{ name: string; roles: string[]; config: string[] }[]>`
      SELECT p.proname AS name, p.proconfig AS config, ARRAY(
        SELECT r.rolname::text FROM pg_roles r
        WHERE r.rolname IN ('familia_app', 'familia_system', 'familia_worker')
          AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
      ) AS roles
      FROM pg_proc p
      WHERE p.prosecdef AND p.pronamespace IN ('app'::regnamespace, 'public'::regnamespace)
      ORDER BY p.proname`;
    expect(functions.map(({ name, roles }) => [name, ...roles])).toEqual([
      ["accept_family_invite", "familia_app"],
      ["acknowledge_alert", "familia_app"],
      ["close_family_invite"], // only the other functions run it
      ["decline_family_invite", "familia_app"],
      ["find_family_invite", "familia_app"],
      ["received_alerts", "familia_app"],
      ["relatives", "familia_app"],
      ["remove_family_relationship", "familia_app"],
    ]);
    for (const { config } of functions) {
      expect(config).toEqual(["search_path=pg_catalog, pg_temp"]);
    }
  });
});

describe("invites", () => {
  let hash: string;

  beforeEach(async () => {
    hash = randomUUID();
    await owner.familyInvite.create({
      data: {
        senderUserId: me,
        proposedRelationship: "cousin",
        proposedBiologicalLink: false,
        proposedPreset: "emergency",
        state: "pending",
        tokenHash: hash,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
  });

  const find = (tx: Tx, tokenHash: string) =>
    tx.$queryRaw<unknown[]>`SELECT * FROM app.find_family_invite(${tokenHash})`;
  const accept = async (tx: Tx, tokenHash: string) => {
    const [row] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT app.accept_family_invite(
        ${tokenHash}, 'cousin', 'cousin', ARRAY['emergency_profile'], 'test') AS ok`;
    return row?.ok;
  };
  const decline = async (tx: Tx, tokenHash: string) => {
    const [row] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT app.decline_family_invite(${tokenHash}) AS ok`;
    return row?.ok;
  };

  it("can be found with the exact token only, and never listed", async () => {
    expect(await as(stranger, (tx) => find(tx, hash))).toHaveLength(1);
    for (const guess of [hash.slice(0, -1), "%", "", hash.toUpperCase()]) {
      expect(await as(stranger, (tx) => find(tx, guess))).toEqual([]);
      expect(await as(stranger, (tx) => accept(tx, guess))).toBe(false);
      expect(await as(stranger, (tx) => decline(tx, guess))).toBe(false);
    }
    expect(await as(stranger, (tx) => tx.familyInvite.findMany())).toEqual([]);
  });

  it("tell nothing to a connection with no user set", async () => {
    const client = new PrismaClient({ datasourceUrl: db.appUrl });
    try {
      expect(await find(client, hash)).toEqual([]);
      expect(await accept(client, hash)).toBe(false);
      expect(await decline(client, hash)).toBe(false);
    } finally {
      await client.$disconnect();
    }
  });

  it("cannot be answered by the sender, too late, or twice", async () => {
    const where = { tokenHash: hash };
    expect(await as(me, (tx) => accept(tx, hash))).toBe(false);
    expect(await as(me, (tx) => decline(tx, hash))).toBe(false);

    await owner.familyInvite.update({ where, data: { expiresAt: new Date(0) } });
    expect(await as(stranger, (tx) => accept(tx, hash))).toBe(false);
    await owner.familyInvite.update({ where, data: { expiresAt: new Date(Date.now() + 60_000) } });

    for (const state of ["revoked", "declined", "accepted", "expired"]) {
      await owner.familyInvite.update({ where, data: { state } });
      expect(await as(stranger, (tx) => accept(tx, hash))).toBe(false);
      expect(await as(stranger, (tx) => decline(tx, hash))).toBe(false);
    }
    expect(await owner.consentGrant.count({ where: { recipientUserId: stranger } })).toBe(0);

    await owner.familyInvite.update({ where, data: { state: "pending" } });
    expect(await as(stranger, (tx) => accept(tx, hash))).toBe(true);
    expect(await as(relative, (tx) => accept(tx, hash))).toBe(false);
  });
});

describe("relatives", () => {
  const names = (userId: string) =>
    as(userId, (tx) => tx.$queryRaw<object[]>`SELECT * FROM app.relatives()`);

  it("are named to each other, by name only", async () => {
    expect(await names(me)).toEqual([{ id: relative, firstName: "Test", lastName: null }]);
    expect(await names(stranger)).toEqual([]);
    // Not even a relative can read the account itself.
    expect(await as(me, (tx) => tx.user.findMany({ select: { id: true } }))).toEqual([{ id: me }]);
  });

  it("are not named to someone who claims a relationship alone", async () => {
    await relate(stranger, me);
    expect(await names(stranger)).toEqual([]);
    expect(await names(me)).toHaveLength(1);
  });

  it("cannot be claimed or changed without an invite", async () => {
    const claim = as(stranger, (tx) =>
      tx.familyRelationship.create({
        data: { userId: stranger, relatedUserId: me, type: "cousin" },
      }),
    );
    await expect(claim).rejects.toThrow(REFUSED);
    const change = await as(me, (tx) =>
      tx.familyRelationship.updateMany({ data: { relatedUserId: stranger } }),
    );
    expect(change.count).toBe(0);
  });
});

describe("removing a relationship", () => {
  const remove = async (userId: string, id: string, inverse = "cousin") => {
    const [row] = await as(
      userId,
      (tx) => tx.$queryRaw<{ revoked: string[] | null }[]>`
        SELECT app.remove_family_relationship(${id}, ${inverse}) AS revoked`,
    );
    return row?.revoked;
  };
  const relationshipsBetweenUs = () =>
    owner.familyRelationship.count({ where: { userId: { in: [me, relative] } } });

  it("is refused to anyone but its owner, even the relative it names", async () => {
    await grant(me, relative);
    expect(await remove(stranger, myRelationshipId)).toBeNull();
    expect(await remove(relative, myRelationshipId)).toBeNull();
    expect(await relationshipsBetweenUs()).toBe(2);
    expect(await owner.consentGrant.count({ where: { state: "active", grantorUserId: me } })).toBe(
      1,
    );
  });

  it("removes both sides and revokes the grants between the two people only", async () => {
    const between = [await grant(me, relative), await grant(relative, me)];
    const other = await grant(me, stranger);
    const revoked = await remove(me, myRelationshipId);
    expect(revoked?.sort()).toEqual(between.sort());
    expect(await relationshipsBetweenUs()).toBe(0);
    const { state } = await owner.consentGrant.findUniqueOrThrow({ where: { id: other } });
    expect(state).toBe("active");
  });

  it("keeps a second relationship, and removes everything with the last one", async () => {
    const second = await relate(me, relative, "caregiver");
    // Recorded under another name than expected.
    await relate(relative, me, "custom");
    await remove(me, myRelationshipId);
    expect(await relationshipsBetweenUs()).toBe(2);
    await remove(me, second, "caregiver");
    expect(await relationshipsBetweenUs()).toBe(0);
  });
});

describe("alerts", () => {
  const received = (userId: string, alertId: string) =>
    as(userId, (tx) => tx.$queryRaw<object[]>`SELECT * FROM app.received_alerts(${[alertId]})`);
  const acknowledge = async (userId: string, alertId: string) => {
    const [row] = await as(
      userId,
      (tx) => tx.$queryRaw<{ previous: string | null }[]>`
        SELECT app.acknowledge_alert(${alertId}) AS previous`,
    );
    return row?.previous;
  };

  it("show a recipient the topic, but not the sender or the private note", async () => {
    const id = await sendAlert(me, relative);
    expect(await received(relative, id)).toEqual([
      {
        id,
        type: "general_health_update",
        topic: "Topic",
        disclosureMode: "anonymous",
        sentAt: null,
      },
    ]);
    expect(await as(relative, (tx) => tx.alert.findMany())).toEqual([]);
    expect(await received(stranger, id)).toEqual([]);
  });

  it("can be acknowledged by the recipient only", async () => {
    const id = await sendAlert(me, relative);
    expect(await acknowledge(stranger, id)).toBeNull();
    expect(await acknowledge(me, id)).toBeNull();
    expect(await acknowledge(relative, id)).toBe("delivered");
    expect(await acknowledge(relative, id)).toBe("acknowledged");
  });

  it("show the sender who received them, and nobody else", async () => {
    const id = await sendAlert(me, relative);
    const recipients = (userId: string) =>
      as(userId, (tx) => tx.alertRecipient.count({ where: { alertId: id } }));
    expect(await recipients(me)).toBe(1);
    expect(await recipients(stranger)).toBe(0);
  });

  it("can be sent to my own relatives only", async () => {
    const send = (recipient: string) =>
      as(me, async (tx) => {
        const alert = await tx.alert.create({ data: alertData(me) });
        await tx.alertRecipient.create({ data: recipientData(alert.id, recipient) });
      });
    await send(relative);
    await expect(send(stranger)).rejects.toThrow(REFUSED);
  });

  it("cannot be joined or redirected by someone who wants to read them", async () => {
    const secret = await sendAlert(me, relative);
    const join = as(stranger, (tx) =>
      tx.alertRecipient.create({ data: recipientData(secret, stranger) }),
    );
    await expect(join).rejects.toThrow(REFUSED);

    await sendAlert(relative, stranger);
    const redirect = await as(stranger, (tx) =>
      tx.alertRecipient.updateMany({ data: { alertId: secret } }),
    );
    expect(redirect.count).toBe(0);
    expect(await received(stranger, secret)).toEqual([]);
  });
});

it("lets the recipient of a consent grant read it, but not change it", async () => {
  const id = await grant(me, relative);
  const where = { id };
  expect(await as(relative, (tx) => tx.consentGrant.count({ where }))).toBe(1);
  const data = { scopes: ["conditions"] };
  expect((await as(relative, (tx) => tx.consentGrant.updateMany({ where, data }))).count).toBe(0);
  expect((await as(relative, (tx) => tx.consentGrant.deleteMany({ where }))).count).toBe(0);
  expect((await as(me, (tx) => tx.consentGrant.updateMany({ where, data }))).count).toBe(1);
});

it("does not let someone make themselves co-manager of another profile", async () => {
  const { id: profileId } = await owner.profile.findFirstOrThrow({ where: { ownerUserId: me } });
  const attempt = as(stranger, (tx) =>
    tx.profileCoManager.create({
      data: { profileId, userId: stranger, role: "admin", status: "active" },
    }),
  );
  await expect(attempt).rejects.toThrow(REFUSED);
});

it("shows audit entries to the target, and records only the real actor", async () => {
  const entry = (actorUserId: string, targetUserId: string) => ({
    eventType: "consent.access_evaluated",
    subjectId: "test",
    actorUserId,
    targetUserId,
    metadata: {},
    policyVersion: "test",
    requestSource: "test",
  });
  await as(stranger, (tx) => tx.auditEntry.createMany({ data: entry(stranger, me) }));
  expect(await as(me, (tx) => tx.auditEntry.count())).toBe(1);
  expect(await as(stranger, (tx) => tx.auditEntry.count())).toBe(0);

  const forged = as(stranger, (tx) => tx.auditEntry.createMany({ data: entry(me, me) }));
  await expect(forged).rejects.toThrow(REFUSED);
});

it("keeps the sign-in user out of the audit trail, except to add entries", async () => {
  const system = new PrismaClient({ datasourceUrl: db.systemUrl });
  const entry = (targetUserId: string) => ({
    eventType: "auth.signed_in",
    subjectId: "test",
    actorUserId: me,
    targetUserId,
    metadata: {},
    policyVersion: "test",
    requestSource: "test",
  });
  try {
    await system.auditEntry.createMany({ data: entry(me) });
    expect(await owner.auditEntry.count({ where: { targetUserId: me } })).toBe(1);
    expect(await system.auditEntry.count()).toBe(0);
    await expect(system.auditEntry.createMany({ data: entry(relative) })).rejects.toThrow(REFUSED);
  } finally {
    await system.$disconnect();
  }
});

it("limits the scanning worker to the documents of the person it works for", async () => {
  const worker = new PrismaClient({ datasourceUrl: db.workerUrl });
  for (const userId of [me, stranger]) {
    const profile = await owner.profile.findFirstOrThrow({ where: { ownerUserId: userId } });
    await owner.vaultDocument.create({
      data: {
        userId,
        profileId: profile.id,
        kind: "lab_report",
        title: "Test",
        storageKey: "test",
        contentType: "text/plain",
        sizeBytes: 1,
        contentHash: "test",
        source: "manual",
        stagedExtraction: {
          create: { kind: "lab_report", data: {}, modelVersion: "test", overallConfidence: 1 },
        },
      },
    });
  }
  try {
    const [, documents, extractions] = await worker.$transaction([
      worker.$executeRaw`SELECT set_config('app.current_user_id', ${me}, true)`,
      worker.vaultDocument.findMany(),
      worker.stagedExtraction.findMany(),
    ]);
    expect(documents.map((d) => d.userId)).toEqual([me]);
    expect(extractions.map((e) => e.documentId)).toEqual(documents.map((d) => d.id));
    expect(await worker.vaultDocument.count()).toBe(0);
  } finally {
    await worker.$disconnect();
  }
});
