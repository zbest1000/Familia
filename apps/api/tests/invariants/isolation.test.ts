// One person cannot reach another's data: checked table by table as the app's
// own restricted database user, then route by route over HTTP.

import { randomUUID } from "node:crypto";

import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { UserDbService } from "../../src/common/user-db.service";
import { createTestApp } from "../support/app";
import { createTestDb, createUser, type TestDb } from "../support/db";

import type { INestApplication } from "@nestjs/common";

type TestUser = Awaited<ReturnType<typeof createUser>>;
type Row = Record<string, unknown>;

let db: TestDb;
let app: INestApplication;
/** Owns the tables, so row-level security does not apply to it. */
let owner: PrismaClient;
/** The app's restricted user, with no signed-in person. */
let signedOut: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  signedOut = new PrismaClient({ datasourceUrl: db.appUrl });
});

afterAll(async () => {
  await signedOut?.$disconnect();
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const newUser = () => createUser(db, `${randomUUID()}@example.com`);

/** Text that appears in the person's records and nowhere else. */
const secretOf = (user: TestUser) => `private-to-${user.userId}`;

const inOneHour = () => new Date(Date.now() + 3_600_000);

/**
 * Creates one row that belongs to `owner` and returns its ID. Keyed by every
 * model, so a new table without a fixture does not compile.
 */
export const ISOLATION_FIXTURES: Record<Prisma.ModelName, (owner: TestUser) => Promise<string>> = {
  Alert: (u) => createAlert(u.userId, secretOf(u)),
  AlertRecipient: async (u) => {
    const recipient = await owner.alertRecipient.create({
      data: {
        alertId: await createAlert((await newUser()).userId, secretOf(u)),
        recipientUserId: u.userId,
        relationshipClass: "general_family",
        messageVariantKey: "test",
        renderedMessage: secretOf(u),
        renderedMessageHash: "test",
        state: "delivered",
      },
    });
    return recipient.id;
  },
  Allergy: async (u) => {
    const data = { ...ownedBy(u), allergen: secretOf(u), allergyType: "food", severity: "mild" };
    return (await owner.allergy.create({ data })).id;
  },
  AuditEntry: async (u) => {
    const entry = await owner.auditEntry.create({
      data: {
        eventType: "record.created",
        subjectId: secretOf(u),
        actorUserId: u.userId,
        targetUserId: u.userId,
        metadata: {},
        policyVersion: "test",
        requestSource: "test",
      },
    });
    return entry.eventId;
  },
  AuthChallenge: async (u) => {
    const data = { email: secretOf(u), codeHash: "x", purpose: "signin", expiresAt: inOneHour() };
    return (await owner.authChallenge.create({ data })).id;
  },
  CheckIn: async (u) => {
    const { userId, profileId } = u;
    const data = { userId, profileId, cadence: "daily", scoredAt: new Date() };
    return (await owner.checkIn.create({ data: { ...data, freeText: secretOf(u) } })).id;
  },
  Condition: async (u) => {
    const data = { ...ownedBy(u), name: secretOf(u), status: "active" };
    return (await owner.condition.create({ data })).id;
  },
  ConsentGrant: async (u) => {
    const grant = await owner.consentGrant.create({
      data: {
        grantorUserId: u.userId,
        recipientUserId: (await newUser()).userId,
        preset: secretOf(u),
        consentTermsVersion: "test",
        state: "active",
      },
    });
    return grant.id;
  },
  Encounter: async (u) => {
    const data = { ...ownedBy(u), type: "visit", reason: secretOf(u) };
    return (await owner.encounter.create({ data })).id;
  },
  FamilyInvite: async (u) => {
    const invite = await owner.familyInvite.create({
      data: {
        senderUserId: u.userId,
        proposedRelationship: secretOf(u),
        proposedBiologicalLink: false,
        proposedPreset: "none",
        state: "pending",
        tokenHash: randomUUID(),
        expiresAt: inOneHour(),
      },
    });
    return invite.id;
  },
  FamilyRelationship: async (u) => {
    const relatedUserId = (await newUser()).userId;
    const data = { userId: u.userId, relatedUserId, type: "cousin", notes: secretOf(u) };
    return (await owner.familyRelationship.create({ data })).id;
  },
  Immunization: async (u) =>
    (await owner.immunization.create({ data: { ...ownedBy(u), name: secretOf(u) } })).id,
  Medication: async (u) => {
    const data = { ...ownedBy(u), name: secretOf(u), status: "active" };
    return (await owner.medication.create({ data })).id;
  },
  Profile: async (u) => {
    const data = { ownerUserId: u.userId, kind: "minor", displayName: secretOf(u) };
    return (await owner.profile.create({ data })).id;
  },
  ProfileCoManager: async (u) => {
    const { profileId } = await newUser();
    const data = { userId: u.userId, profileId, role: secretOf(u), status: "active" };
    return (await owner.profileCoManager.create({ data })).id;
  },
  Session: async (u) => {
    const data = { userId: u.userId, refreshTokenHash: secretOf(u), expiresAt: inOneHour() };
    return (await owner.session.create({ data })).id;
  },
  StagedExtraction: async (u) => {
    const extraction = await owner.stagedExtraction.create({
      data: {
        documentId: await createDocument(u),
        kind: "lab_report",
        data: { text: secretOf(u) },
        modelVersion: "test",
        overallConfidence: 1,
      },
    });
    return extraction.id;
  },
  User: async (u) => u.userId,
  VaultDocument: (u) => createDocument(u),
  WearableSample: async (u) => {
    const data = { userId: u.userId, source: "manual", metric: secretOf(u), value: 1 };
    return (await owner.wearableSample.create({ data: { ...data, capturedAt: new Date() } })).id;
  },
};

const MODELS = Object.values(Prisma.ModelName);

function ownedBy({ userId, profileId }: TestUser) {
  return { userId, profileId, source: "manual" };
}

async function createAlert(senderUserId: string, topic: string): Promise<string> {
  const alert = await owner.alert.create({
    data: {
      senderUserId,
      topic,
      type: "general_health_update",
      disclosureMode: "identified",
      state: "sent",
      contentHash: "test",
    },
  });
  return alert.id;
}

async function createDocument(u: TestUser): Promise<string> {
  const document = await owner.vaultDocument.create({
    data: {
      ...ownedBy(u),
      kind: "lab_report",
      title: secretOf(u),
      storageKey: "test",
      contentType: "text/plain",
      sizeBytes: 1,
      contentHash: "test",
    },
  });
  return document.id;
}

// ─── Table by table ──────────────────────────────────────────────────────

/** The part of a Prisma model that every model shares. */
type Table = {
  findMany(args?: { where: Row }): Promise<Row[]>;
  updateMany(args: { where: Row; data: Row }): Promise<{ count: number }>;
  deleteMany(args: { where: Row }): Promise<{ count: number }>;
  create(args: { data: Row }): Promise<Row>;
};

function table(client: Prisma.TransactionClient, model: Prisma.ModelName): Table {
  return Reflect.get(client, model.charAt(0).toLowerCase() + model.slice(1)) as Table;
}

const BY_POLICY = "refused by row-level security";
const BY_GRANT = "refused: no access to the table";

/** The result of `fn`, or which of the two protections stopped it. */
async function outcome<T>(fn: () => Promise<T>): Promise<T | string> {
  try {
    return await fn();
  } catch (err) {
    const { message } = err as Error;
    if (message.includes("violates row-level security policy")) return BY_POLICY;
    if (message.includes("permission denied for table")) return BY_GRANT;
    return `other error: ${message}`;
  }
}

/** What user A can do with a row of user B, and with A's own row. */
async function reachAsAnotherUser(model: Prisma.ModelName) {
  const [a, b] = [await newUser(), await newUser()];
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
  const fixture = ISOLATION_FIXTURES[model];
  const [idOfA, idOfB] = [await fixture(a), await fixture(b)];
  const key = model === "AuditEntry" ? "eventId" : "id";
  const where = { [key]: idOfB };
  const readAsOwner = () => table(owner, model).findMany({ where });

  const [rowOfB] = await readAsOwner();
  if (!rowOfB) throw new Error("user B's row was not created");

  // A new transaction for each attempt, because an error ends it.
  const asA = <T>(fn: (rows: Table) => Promise<T>) =>
    outcome(() => app.get(UserDbService).run(a.userId, (tx) => fn(table(tx, model))));
  const has = (rows: Row[], id: string) => rows.some((row) => Reflect.get(row, key) === id);

  return {
    seesOwn: await asA(async (rows) => has(await rows.findMany(), idOfA)),
    seesOther: await asA(async (rows) => has(await rows.findMany(), idOfB)),
    signedOutSees: await outcome(async () => (await table(signedOut, model).findMany()).length),
    updates: await asA(async (rows) => (await rows.updateMany({ where, data: where })).count),
    deletes: await asA(async (rows) => (await rows.deleteMany({ where })).count),
    // A copy of B's row, so it names B wherever this table names its owner.
    creates: await asA(async (rows) => {
      await rows.create({ data: { ...rowOfB, [key]: randomUUID() } });
      return "created";
    }),
    otherUnchanged: JSON.stringify(await readAsOwner()) === JSON.stringify([rowOfB]),
  };
}

const ISOLATED = {
  seesOwn: true,
  seesOther: false,
  signedOutSees: 0,
  updates: 0,
  deletes: 0,
  creates: BY_POLICY,
  otherUnchanged: true,
} as const;

// Tables where the app's database user has no right at all to do something, to
// anyone's rows.
const NO_GRANT: Partial<Record<Prisma.ModelName, object>> = {
  AuditEntry: { updates: BY_GRANT, deletes: BY_GRANT },
  AuthChallenge: {
    seesOwn: BY_GRANT,
    seesOther: BY_GRANT,
    signedOutSees: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
    creates: BY_GRANT,
  },
  User: { deletes: BY_GRANT },
};

describe("tables", () => {
  it("covers every table, and each has row-level security", async () => {
    const tables = await owner.$queryRaw<{ name: string; secured: boolean }[]>`
      SELECT relname AS name, relrowsecurity AS secured FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'f')
        AND relname <> '_prisma_migrations'`;
    expect(tables.map((t) => t.name).sort()).toEqual([...MODELS].sort());
    expect(tables.filter((t) => !t.secured)).toEqual([]);
  });

  it.each(MODELS)("%s: one user cannot reach another's rows", async (model) => {
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
    expect(await reachAsAnotherUser(model)).toEqual({ ...ISOLATED, ...NO_GRANT[model] });
  });

  // Proves that the test above can fail. AuthChallenge is left out: the app has
  // no access to it, with or without row-level security.
  it.each(MODELS.filter((m) => m !== "AuthChallenge"))(
    "%s: the check notices when row-level security is off",
    async (model) => {
      await owner.$executeRawUnsafe(`ALTER TABLE "${model}" DISABLE ROW LEVEL SECURITY`);
      try {
        const reach = await reachAsAnotherUser(model);
        // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
        expect(reach).toMatchObject({
          seesOther: true,
          updates: 1,
          deletes: 1,
          ...NO_GRANT[model],
        });
        expect(reach.creates).not.toBe(BY_POLICY);
        expect(reach.signedOutSees).not.toBe(0);
      } finally {
        await owner.$executeRawUnsafe(`ALTER TABLE "${model}" ENABLE ROW LEVEL SECURITY`);
      }
    },
  );
});

// ─── Route by route ──────────────────────────────────────────────────────

const F = ISOLATION_FIXTURES;

/** For every route that takes a record's ID: creates such a record for `owner`. */
const RECORD_ROUTES: Record<string, (owner: TestUser) => Promise<string>> = {
  "GET /health/conditions/:id": F.Condition,
  "PATCH /health/conditions/:id": F.Condition,
  "DELETE /health/conditions/:id": F.Condition,
  "GET /health/medications/:id": F.Medication,
  "PATCH /health/medications/:id": F.Medication,
  "DELETE /health/medications/:id": F.Medication,
  "DELETE /family/invites/:id": F.FamilyInvite,
  "DELETE /family/relationships/:id": F.FamilyRelationship,
  "DELETE /family/grants/:id": F.ConsentGrant,
  "POST /family/alerts/:id/ack": async (u) => {
    const where = { id: await F.AlertRecipient(u) };
    return (await owner.alertRecipient.findUniqueOrThrow({ where })).alertId;
  },
  "GET /vault/documents/:id": F.VaultDocument,
  "GET /vault/documents/:id/download": F.VaultDocument,
  "POST /vault/documents/:id/extraction/accept": async (u) => {
    const where = { id: await F.StagedExtraction(u) };
    return (await owner.stagedExtraction.findUniqueOrThrow({ where })).documentId;
  },
};

// Open to whoever holds the secret link. See family.test.ts.
const TOKEN_ROUTES = [
  "GET /family/invites/by-token/:token",
  "POST /family/invites/by-token/:token/accept",
  "POST /family/invites/by-token/:token/decline",
];

type ExpressLayer = { route?: { path: string; methods: Record<string, boolean> } };

/** Every route the running app serves, such as "GET /users/me". */
function servedRoutes(): string[] {
  const express = app.getHttpAdapter().getInstance() as { _router: { stack: ExpressLayer[] } };
  return express._router.stack.flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((m) => `${m.toUpperCase()} ${route.path}`) : [],
  );
}

/** The contents of every table, to show that a request changed nothing. */
async function wholeDatabase(): Promise<string> {
  const contents = [];
  for (const model of MODELS) {
    const rows = await table(owner, model).findMany();
    // Each request updates its session's "last seen" time.
    contents.push(rows.map((row) => JSON.stringify({ ...row, lastSeenAt: null })).sort());
  }
  return JSON.stringify(contents);
}

describe("routes", () => {
  it("has a check for every route with a parameter", () => {
    const served = servedRoutes();
    expect(served).toContain("GET /users/me");
    expect(served.filter((r) => /[:*]/.test(r)).sort()).toEqual(
      [...Object.keys(RECORD_ROUTES), ...TOKEN_ROUTES].sort(),
    );
  });

  it.each(Object.entries(RECORD_ROUTES))("%s refuses another user's ID", async (route, create) => {
    const [a, b] = [await newUser(), await newUser()];
    const id = await create(b);
    const [method = "", path = ""] = route.split(" ");
    const send = (user: TestUser) => {
      const http = request(app.getHttpServer());
      const verb = method.toLowerCase() as "get" | "post" | "patch" | "delete";
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
      return http[verb](path.replace(":id", id))
        .set("Authorization", `Bearer ${user.bearer}`)
        .send(method === "PATCH" ? { notes: "changed" } : undefined);
    };

    const before = await wholeDatabase();
    const refused = await send(a);
    expect([403, 404]).toContain(refused.status);
    expect(refused.text).not.toContain(b.userId); // also part of secretOf(b)
    expect(await wholeDatabase()).toBe(before);

    // The same request works for B, so A was refused for being A.
    const allowed = await send(b);
    expect([200, 201]).toContain(allowed.status);
  });
});
