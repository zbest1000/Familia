// Until an account is finished, and once it is restricted or its owner withdrew, no route
// answers it but the few listed here.

import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { countingVersions, LEGAL, VERSIONS } from "@familia/copy";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ACCOUNT_STATE_FIELDS, accountState, stateOf } from "../src/account/account-state";
import { UserDbService } from "../src/common/user-db.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { type Credential, FROM_PAGE, type SignInFlow, signInFlow } from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";

/** These need no account. They answer everyone alike. */
const FOR_ANYONE = [
  "GET /health",
  "GET /health/live",
  "GET /health/ready",
  "GET /health/startup",
  "POST /auth/signup/start",
  "POST /auth/signin/start",
  "POST /auth/signin/verify",
  "POST /auth/signin/second-step",
  "POST /auth/refresh",
  "POST /auth/totp/undo",
  "POST /web/auth/signup/confirm",
  "GET /web/auth/signup",
  "DELETE /web/auth/signup",
  "POST /web/auth/signup/complete",
  "POST /web/auth/signin/verify",
  "POST /web/auth/signin/second-step",
  "GET /family/invites/by-token/:token",
];

/**
 * These answer a signed-in person whatever the state of their account. Add a route only if
 * someone who has agreed to nothing, or is restricted, must be able to use it. It must not
 * read or save health or family data.
 */
const FOR_ANY_ACCOUNT = [
  "GET /users/me",
  // How an account gets finished, and how an agreement is given or taken back.
  "POST /account/setup",
  "POST /account/consents",
  "DELETE /account/consents/health_data",
  "GET /auth/sessions",
  "DELETE /auth/sessions/:id",
  "GET /auth/totp",
  "POST /auth/totp/setup",
  "POST /auth/totp/confirm",
  "POST /auth/totp/recovery-codes",
  "POST /auth/totp/recovery-codes/use",
  "DELETE /auth/totp",
  "POST /auth/fresh/start",
  "POST /auth/fresh",
  // Last, because they end the session.
  "DELETE /auth/signout",
  "DELETE /web/auth/session",
];

const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;
let uploads: string;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-account-state-"));
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: "1", LOCAL_STORAGE_ROOT: uploads });
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  flow = signInFlow(app, ses);
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
  process.env = { ...originalEnv };
});

type Consent = { kind: string; version?: string; withdrawn?: boolean };
type Account = {
  country?: null;
  dateOfBirth?: null;
  restrictedReason?: string;
  consents?: Consent[];
};

const TERMS = { kind: "terms" };
const HEALTH = { kind: "health_data" };

/** Someone whose account is finished, apart from what is given. */
async function person({ consents, ...changes }: Account = {}) {
  const email = `${randomUUID()}@example.com`;
  const { userId } = await createUser(db, email);
  await owner.user.update({ where: { id: userId }, data: changes });
  if (consents) {
    await owner.consentRecord.deleteMany({ where: { userId } });
    await owner.consentRecord.createMany({
      data: consents.map(({ kind, version, withdrawn }, i) => ({
        userId,
        kind,
        version: version ?? LEGAL[kind as keyof typeof LEGAL].version,
        acceptedAt: new Date(Date.UTC(2026, 0, 1 + i)),
        withdrawnAt: withdrawn ? new Date(Date.UTC(2026, 5, 1)) : null,
      })),
    });
  }
  return { email, userId };
}

const UNFINISHED: [string, Account][] = [
  // As every account from before this was asked.
  ["needs_details", { country: null, dateOfBirth: null, consents: [] }],
  ["needs_consent", { consents: [] }],
  ["consent_withdrawn", { consents: [TERMS, { ...HEALTH, withdrawn: true }] }],
  ["restricted", { dateOfBirth: null, restrictedReason: "under_18" }],
];

type ExpressLayer = { route?: { path: string; methods: Record<string, boolean> } };

/** Every route the running app serves, such as "GET /users/me". */
function servedRoutes(): string[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: ExpressLayer[] } };
  return express.router.stack.flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((m) => `${m.toUpperCase()} ${route.path}`) : [],
  );
}

type Method = "get" | "post" | "patch" | "delete";

/** Without a body, and with an ID that is none: a pipe or a handler would answer 400. */
function call(route: string, as: Credential) {
  const [method = "", path = ""] = route.split(" ");
  return flow.send(method.toLowerCase() as Method, path.replace(/:\w+/g, "none"), as);
}

/** Every row of every table. */
async function wholeDatabase(): Promise<unknown[]> {
  const tables = [];
  for (const model of Object.values(Prisma.ModelName)) {
    const name = `${model[0]?.toLowerCase()}${model.slice(1)}` as "session";
    // eslint-disable-next-line security/detect-object-injection -- from the schema
    tables.push([model, (await owner[name].findMany()).map((r) => JSON.stringify(r)).sort()]);
  }
  return tables;
}

const SIGN_IN = {
  phone: (email: string): Promise<Credential> => flow.signInOnPhone(email),
  browser: (email: string): Promise<Credential> => flow.signInOnWeb(email),
};

describe.each(["phone", "browser"] as const)("in a %s", (kind) => {
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const signIn = SIGN_IN[kind];

  it.each(UNFINISHED)("only the listed routes answer in the state %s", async (state, account) => {
    const { email } = await person(account);
    const as = await signIn(email);
    const refused = { status: 403, body: { error: "account_not_ready", state } };

    const open = [...FOR_ANYONE, ...FOR_ANY_ACCOUNT];
    const served = servedRoutes();
    expect(served).toEqual(expect.arrayContaining(open));
    const rest = served.filter((route) => !open.includes(route));
    expect(rest.length).toBeGreaterThan(25);

    const before = await wholeDatabase();
    for (const route of rest) {
      const { status, body } = await call(route, as);
      expect({ status, body }, route).toEqual(refused);
    }
    expect(await wholeDatabase()).toEqual(before);

    for (const route of open) {
      const { status, body } = await call(route, as);
      expect(body.error, route).not.toBe("account_not_ready");
      // Signing out worked, so nobody is signed in for the second one.
      if (route !== "DELETE /web/auth/session") expect(status, route).not.toBe(401);
    }
  });

  it("every route answers once the account is finished", async () => {
    const as = await signIn((await person()).email);
    for (const route of servedRoutes().filter((r) => !FOR_ANY_ACCOUNT.includes(r))) {
      expect((await call(route, as)).body.error, route).not.toBe("account_not_ready");
    }
  });

  it("counts from the next request, in the same session", async () => {
    const { email, userId } = await person();
    const as = await signIn(email);
    const userDb = app.get(UserDbService);
    await flow.send("get", "/health/conditions", as).expect(200);

    await userDb.run(userId, (tx) => tx.$queryRaw`SELECT app.withdraw_consent('health_data')`);
    await flow
      .send("get", "/health/conditions", as)
      .expect(403, { error: "account_not_ready", state: "consent_withdrawn" });

    const { version } = LEGAL.health_data;
    await userDb.run(
      userId,
      (tx) => tx.$queryRaw`SELECT app.accept_consent('health_data', ${version})`,
    );
    await flow.send("get", "/health/conditions", as).expect(200);
  });
});

it("does not read an upload before it refuses it", async () => {
  const unfinished = await flow.signInOnPhone((await person({ consents: [] })).email);
  const ready = await flow.signInOnPhone((await person()).email);
  // Only who starts to read this form finds that it says no boundary.
  const broken = (as: Credential) =>
    flow
      .send("post", "/vault/documents", as, { "Content-Type": "multipart/form-data" })
      .send("not a form");
  await broken(ready).expect(400);
  await broken(unfinished).expect(403);

  await flow
    .send("post", "/vault/documents", unfinished)
    .attach("file", Buffer.from("synthetic"), { filename: "x.pdf", contentType: "application/pdf" })
    .expect(403);
  expect(await readdir(uploads)).toEqual([]);
});

it("still says first that a page was opened for someone else", async () => {
  const as = await flow.signInOnWeb((await person({ consents: [] })).email);
  await flow
    .send("get", "/health/conditions", as, { ...FROM_PAGE, "X-Familia-Person": randomUUID() })
    .expect(409, { error: "other_person" });
});

describe("the state of an account", () => {
  const OLD = { version: "2020-01-01" };

  it.each<[string, string, Account]>([
    ["finished", "ready", {}],
    ["never asked about sharing a name and age", "ready", { consents: [TERMS, HEALTH] }],
    [
      "not sharing a name and age any more",
      "ready",
      { consents: [TERMS, HEALTH, { kind: "family_name_age", withdrawn: true }] },
    ],
    ["without a country", "needs_details", { country: null }],
    ["without a birth date", "needs_details", { dateOfBirth: null }],
    ["without either agreement", "needs_consent", { consents: [] }],
    ["without the terms", "needs_consent", { consents: [HEALTH] }],
    ["without health data", "needs_consent", { consents: [TERMS] }],
    ["agreed to old terms", "needs_consent", { consents: [{ ...TERMS, ...OLD }, HEALTH] }],
    ["agreed to an old text", "needs_consent", { consents: [TERMS, { ...HEALTH, ...OLD }] }],
    ["withdrawn", "consent_withdrawn", { consents: [TERMS, { ...HEALTH, withdrawn: true }] }],
    [
      "withdrawn, before there was a new text",
      "consent_withdrawn",
      { consents: [TERMS, { ...HEALTH, ...OLD, withdrawn: true }] },
    ],
    [
      "agreed again after withdrawing",
      "ready",
      { consents: [TERMS, { ...HEALTH, withdrawn: true }, HEALTH] },
    ],
    [
      "agreed again after withdrawing, before there was a new text",
      "needs_consent",
      { consents: [TERMS, { ...HEALTH, ...OLD, withdrawn: true }, { ...HEALTH, ...OLD }] },
    ],
    // What comes first when more than one is true.
    ["restricted, with all the rest", "restricted", { restrictedReason: "country_closed" }],
    [
      "restricted, with nothing else",
      "restricted",
      { restrictedReason: "under_18", country: null, dateOfBirth: null, consents: [] },
    ],
    [
      "withdrawn, without a country",
      "needs_details",
      { country: null, consents: [TERMS, { ...HEALTH, withdrawn: true }] },
    ],
    [
      "withdrawn, without the terms",
      "consent_withdrawn",
      { consents: [{ ...HEALTH, withdrawn: true }] },
    ],
  ])("%s: %s", async (_name, state, account) => {
    const { email, userId } = await person(account);
    expect(await app.get(UserDbService).run(userId, (tx) => accountState(tx, userId))).toBe(state);
    const as = await flow.signInOnPhone(email);
    expect((await flow.send("get", "/users/me", as).expect(200)).body.accountState).toBe(state);
    await flow.send("get", "/health/conditions", as).expect(state === "ready" ? 200 : 403);
  });
});

it("tells people where they are, and what they agreed to when", async () => {
  const account = { consents: [TERMS, { ...HEALTH, withdrawn: true }] };
  const as = await flow.signInOnPhone((await person(account)).email);
  const { body } = await flow.send("get", "/users/me", as).expect(200);
  expect(body).toMatchObject({ accountState: "consent_withdrawn", country: "US" });
  expect(body.consents).toEqual([
    {
      kind: "terms",
      version: LEGAL.terms.version,
      acceptedAt: "2026-01-01T00:00:00.000Z",
      withdrawnAt: null,
    },
    {
      kind: "health_data",
      version: LEGAL.health_data.version,
      acceptedAt: "2026-01-02T00:00:00.000Z",
      withdrawnAt: "2026-06-01T00:00:00.000Z",
    },
  ]);
});

it("does not say why an account is restricted", async () => {
  const account = { dateOfBirth: null, restrictedReason: "under_18" };
  const as = await flow.signInOnPhone((await person(account)).email);
  const { body, text } = await flow.send("get", "/users/me", as).expect(200);
  expect(body.accountState).toBe("restricted");
  expect(text).not.toMatch(/under_18|restrictedReason/);
});

// The document worker, the sweep and alerts ask the database, and the API asks stateOf().
it("is the same in the database and in the API, in every combination", async () => {
  const now = LEGAL.terms.version;
  expect(LEGAL.health_data.version).toBe(now);
  // Of three versions, each never agreed to, agreed to, or withdrawn.
  const [never, open, withdrawn] = [[], [null], [new Date()]];
  const each = [never, open, withdrawn];
  const agreements = each.flatMap((first) =>
    each.flatMap((second) =>
      each.map((third) => [
        ...first.map((withdrawnAt) => ({ version: "first", withdrawnAt })),
        ...second.map((withdrawnAt) => ({ version: "second", withdrawnAt })),
        ...third.map((withdrawnAt) => ({ version: now, withdrawnAt })),
      ]),
    ),
  );
  // Withdrawn, and then agreed to again.
  agreements.push([
    { version: now, withdrawnAt: new Date() },
    { version: now, withdrawnAt: null },
  ]);

  const users: Prisma.UserCreateManyInput[] = [];
  const consents: Prisma.ConsentRecordCreateManyInput[] = [];
  for (const restrictedReason of [null, "under_18", "country_closed"]) {
    for (const dateOfBirth of [null, new Date("1980-02-03")]) {
      for (const country of [null, "US"]) {
        for (const terms of agreements) {
          for (const health of agreements) {
            const id = randomUUID();
            users.push({ id, firstName: "Parity", restrictedReason, dateOfBirth, country });
            consents.push(
              ...terms.map((record) => ({ ...record, userId: id, kind: "terms" })),
              ...health.map((record) => ({ ...record, userId: id, kind: "health_data" })),
              // Never counts, whatever else there is.
              { userId: id, kind: "family_name_age", version: now },
            );
          }
        }
      }
    }
  }
  await owner.user.createMany({ data: users });
  for (let i = 0; i < consents.length; i += 5000) {
    await owner.consentRecord.createMany({ data: consents.slice(i, i + 5000) });
  }
  const read = await owner.user.findMany({
    where: { firstName: "Parity" },
    select: { id: true, ...ACCOUNT_STATE_FIELDS },
  });
  expect(read).toHaveLength(3 * 2 * 2 * 28 * 28);

  const history = [
    { version: "first", asksAgain: true },
    { version: "second", asksAgain: true },
    { version: now, asksAgain: false },
  ];
  // The first has ended, and the second still counts beside the newest.
  const madeUp = { ...VERSIONS, terms: history, health_data: history };
  for (const versions of [VERSIONS, madeUp]) {
    const { terms, health_data } = countingVersions(versions);
    const answers = await owner.$queryRaw<{ id: string; state: string }[]>`
      SELECT id, app.account_state(id, ${terms}::text[], ${health_data}::text[]) AS state
      FROM "User" WHERE "firstName" = 'Parity'`;
    const inDatabase = new Map(answers.map(({ id, state }) => [id, state]));
    const different = read.filter((user) => inDatabase.get(user.id) !== stateOf(user, versions));
    expect(different).toEqual([]);
    expect(new Set(inDatabase.values()).size).toBe(5);
  }
}, 120_000);
