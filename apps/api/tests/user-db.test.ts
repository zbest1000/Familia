import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { type ReadTx, UserDbService } from "../src/common/user-db.service";
import { ConsentService } from "../src/consent/consent.service";
import { ConditionsService } from "../src/health-records/conditions.service";

import { createTestDb, createUser, type TestDb } from "./support/db";

import type { AuditService } from "../src/audit/audit.service";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let owner: PrismaClient;
let userDb: UserDbService;
let oneConnection: UserDbService;
/** The client that `oneConnection` made, so it reuses that very connection. */
let rawAppClient: PrismaClient;
let a: TestUser;
let b: TestUser;

function connect(url: string): UserDbService {
  process.env.DATABASE_URL = url;
  return new UserDbService(new ConfigService());
}

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
  for (const { userId, profileId } of [a, b]) {
    await owner.condition.create({
      data: { userId, profileId, name: "Asthma", status: "active", source: "manual" },
    });
  }
  userDb = connect(db.appUrl);
  oneConnection = connect(`${db.appUrl}?connection_limit=1`);
  // The service does not give its client away, so note which one it connects.
  const connected = vi.spyOn(PrismaClient.prototype, "$connect");
  await oneConnection.onModuleInit();
  rawAppClient = connected.mock.contexts[0] as PrismaClient;
  connected.mockRestore();
});

afterAll(async () => {
  await userDb?.onModuleDestroy();
  await oneConnection?.onModuleDestroy();
  await owner?.$disconnect();
  await db?.drop();
});

function createConditionWithFailingAudit(user: TestUser) {
  const failingAudit = {
    write: () => Promise.reject(new Error("audit write failed")),
  } as unknown as AuditService;
  return new ConditionsService(userDb, new ConsentService(), failingAudit).create(
    user.userId,
    { name: "Migraine", status: "active" },
    { actorUserId: user.userId },
  );
}

it("sees only the current user's rows", async () => {
  const rows = await userDb.run(a.userId, (tx) => tx.condition.findMany());
  expect(rows.map((r) => r.userId)).toEqual([a.userId]);
});

it("does not leak the user between calls on one connection", async () => {
  const pid = (tx: Pick<PrismaClient, "$queryRaw">) =>
    tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
  const inside = await oneConnection.run(a.userId, async (tx) => {
    expect(await tx.condition.findMany()).toHaveLength(1);
    return pid(tx);
  });
  expect(await pid(rawAppClient)).toEqual(inside);
  await expect(rawAppClient.condition.findMany()).resolves.toEqual([]);
});

it("does not leak the user after a failed call", async () => {
  const failed = oneConnection.run(a.userId, async (tx) => {
    await tx.condition.findMany();
    throw new Error("stop");
  });
  await expect(failed).rejects.toThrow("stop");
  await expect(rawAppClient.condition.findMany()).resolves.toEqual([]);
});

it("keeps 50 parallel requests separate", async () => {
  const out = await Promise.all(
    Array.from({ length: 50 }, (_, i) =>
      userDb.run(i % 2 ? a.userId : b.userId, (tx) => tx.condition.findMany()),
    ),
  );
  out.forEach((rows, i) =>
    expect(rows.map((r) => r.userId)).toEqual([i % 2 ? a.userId : b.userId]),
  );
});

it("cannot write a row for another user", async () => {
  const attempt = userDb.run(a.userId, (tx) =>
    tx.condition.create({
      data: {
        userId: b.userId,
        profileId: b.profileId,
        name: "Planted",
        status: "active",
        source: "manual",
      },
    }),
  );
  await expect(attempt).rejects.toThrow("row-level security");
});

it.each(["", "  "])("rejects a blank user id (%j)", (id) =>
  expect(userDb.run(id, async () => 1)).rejects.toThrow("user id required"),
);

it("rolls back the change when the audit write fails", async () => {
  await expect(createConditionWithFailingAudit(a)).rejects.toThrow("audit write failed");
  expect(await userDb.run(a.userId, (tx) => tx.condition.count())).toBe(1);
});

it("only writes for an account that is ready, and tells what is missing", async () => {
  const user = await createUser(db, "restricted@example.com");
  await owner.user.update({
    where: { id: user.userId },
    data: { restrictedReason: "country_closed" },
  });
  const fn = vi.fn(async () => 1);
  await expect(userDb.run(user.userId, fn)).rejects.toMatchObject({
    status: 403,
    response: { error: "account_not_ready", state: "restricted" },
  });
  expect(fn).not.toHaveBeenCalled();
  expect(await userDb.read(user.userId, (tx) => tx.condition.count())).toBe(0);
  expect(await userDb.runForAnyAccount(user.userId, fn)).toBe(1);
});

it("gives no way to reach its client", () => {
  expect(Reflect.ownKeys(userDb)).toEqual([]);
});

// `read` takes no lock and checks no state, so nothing may be saved through it.
it("saves nothing in `read` but audit entries", async () => {
  const entry = { eventType: "test", subjectId: "x", policyVersion: "x", requestSource: "test" };
  const mine = { ...entry, metadata: {}, actorUserId: a.userId, targetUserId: a.userId };
  await userDb.read(a.userId, async (tx) => {
    expect(await tx.$queryRaw`SELECT count(*)::int AS n FROM "Condition"`).toEqual([{ n: 1 }]);
    await tx.auditEntry.createMany({ data: mine });
    // Also after an entry, and more than one query.
    expect(await tx.$queryRaw`SELECT ${a.userId} AS id`).toEqual([{ id: a.userId }]);
    await tx.auditEntry.createMany({ data: mine });
  });
  expect(await owner.auditEntry.count({ where: entry })).toBe(2);

  const writes: ((tx: ReadTx) => Promise<unknown>)[] = [
    (tx) => tx.$queryRaw`UPDATE "Condition" SET name = 'Changed' RETURNING id`,
    // A function that runs as the owner of the tables.
    (tx) => tx.$queryRaw`SELECT app.withdraw_consent('health_data')`,
    async (tx) => {
      await tx.auditEntry.createMany({ data: mine });
      await tx.$queryRaw`UPDATE "Condition" SET name = 'Changed' RETURNING id`;
    },
  ];
  for (const write of writes) {
    await expect(userDb.read(a.userId, write)).rejects.toThrow("read-only transaction");
  }
  expect(await owner.condition.count({ where: { name: "Changed" } })).toBe(0);
  const withdrawn = { userId: a.userId, withdrawnAt: { not: null } };
  expect(await owner.consentRecord.count({ where: withdrawn })).toBe(0);
});
