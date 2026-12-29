// Until an account is finished, and once it is restricted or its owner withdrew, no route
// answers it but the few listed here.

import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { type IncomingMessage, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { countingVersions, LEGAL, VERSIONS } from "@familia/copy";
import { User } from "@familia/domain";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ACCOUNT_STATE_FIELDS, accountState, stateOf } from "../src/account/account-state";
import { SessionService } from "../src/auth/session.service";
import { UserDbService } from "../src/common/user-db.service";
import { ConditionsService } from "../src/health-records/conditions.service";
import { StorageService } from "../src/storage/storage.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { type Credential, FROM_PAGE, type SignInFlow, signInFlow } from "./support/sign-in";
import { bornYearsAgo } from "./support/teens";

import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";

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
  "POST /families/preview",
  // For whoever scans the code of an emergency card. No session is looked at.
  "POST /emergency/open",
  // For a doctor who has the link and the code of a visit share. Likewise.
  "POST /doctor-shares/open",
  "POST /doctor-shares/notes",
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
  "DELETE /account/consents/family_name_age",
  // How a teen gets a guardian. Whoever confirms needs an account that is ready.
  "GET /guardians",
  "DELETE /guardians/notices",
  "POST /guardians/invite",
  "GET /guardians/invite",
  "DELETE /guardians/invite",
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
  dateOfBirth?: Date | null;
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
  ["needs_guardian", { dateOfBirth: bornYearsAgo(15) }],
];

type ExpressLayer = { route?: { path: string; methods: Record<string, boolean> } };

/** Every route the running app serves, such as "GET /users/me". */
function servedRoutes(): string[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: ExpressLayer[] } };
  return express.router.stack.flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((m) => `${m.toUpperCase()} ${route.path}`) : [],
  );
}

type Method = "get" | "post" | "put" | "patch" | "delete";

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

    await userDb.runForAnyAccount(
      userId,
      (tx) => tx.$queryRaw`SELECT app.withdraw_consent('health_data')`,
    );
    await flow
      .send("get", "/health/conditions", as)
      .expect(403, { error: "account_not_ready", state: "consent_withdrawn" });

    const { version } = LEGAL.health_data;
    await userDb.runForAnyAccount(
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

// The guard let these requests in while the account was still ready.
describe.each([
  ["withdraws", "consent_withdrawn", "SELECT app.withdraw_consent('health_data')"],
  ["is restricted", "restricted", "SELECT app.restrict_my_account('under_18')"],
])("someone who %s during a request", (_, state, change) => {
  const changeAccount = (userId: string) =>
    app.get(UserDbService).runForAnyAccount(userId, (tx) => tx.$queryRawUnsafe(change));
  const REFUSED = { error: "account_not_ready", state };
  const files = async () =>
    (await readdir(uploads, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());

  async function nothingSaved(userId: string) {
    const where = { userId };
    expect(await owner.vaultDocument.count({ where })).toBe(0);
    expect(await owner.condition.count({ where })).toBe(0);
    expect(await owner.pendingUpload.count({ where })).toBe(0);
    expect(await files()).toEqual([]);
    const events = await owner.auditEntry.findMany({ where: { targetUserId: userId } });
    expect(events.filter(({ eventType }) => !/^(auth|security)\./.test(eventType))).toEqual([]);
  }
  async function signedIn() {
    const { email, userId } = await person();
    return { userId, as: await flow.signInOnPhone(email) };
  }
  afterEach(() => vi.restoreAllMocks());

  it("can't save a file that they are still sending", async () => {
    const { userId, as } = await signedIn();
    const guarded = new Promise<void>((done) => {
      const sessions = app.get(SessionService);
      const touch = sessions.touch.bind(sessions);
      vi.spyOn(sessions, "touch").mockImplementationOnce((session) => {
        done();
        return touch(session);
      });
    });
    const { port } = app.getHttpServer().address() as AddressInfo;
    const [boundary, name] = ["synthetic-boundary", 'name="file"; filename="x.pdf"'];
    const sending = httpRequest({
      ...{ port, method: "POST", path: "/vault/documents" },
      headers: {
        Authorization: `Bearer ${as.bearer}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
      },
    });
    const answered = new Promise<IncomingMessage>((done, fail) =>
      sending.once("response", done).once("error", fail),
    );
    sending.write(`--${boundary}\r\nContent-Disposition: form-data; ${name}\r\n`);
    sending.write("Content-Type: application/pdf\r\n\r\nthe first half, ");
    await guarded;
    await changeAccount(userId);
    sending.end(`and the second\r\n--${boundary}--\r\n`);
    const answer = await answered;
    let body = "";
    for await (const chunk of answer) body += String(chunk);
    expect([answer.statusCode, JSON.parse(body)]).toEqual([403, REFUSED]);
    await nothingSaved(userId);
  });

  it("keeps no file that was stored but not yet saved as a document", async () => {
    const { userId, as } = await signedIn();
    const storage = app.get(StorageService);
    const put = storage.put.bind(storage);
    vi.spyOn(storage, "put").mockImplementationOnce(async (...file) => {
      await put(...file);
      expect(await files()).toHaveLength(1);
      await changeAccount(userId);
    });
    await flow
      .send("post", "/vault/documents", as)
      .attach("file", Buffer.from("x"), { filename: "x.pdf", contentType: "application/pdf" })
      .expect(403, REFUSED);
    await nothingSaved(userId);
  });

  it("can't save a record", async () => {
    const { userId, as } = await signedIn();
    const conditions = app.get(ConditionsService);
    const create = conditions.create.bind(conditions);
    vi.spyOn(conditions, "create").mockImplementationOnce(async (...args) => {
      await changeAccount(userId);
      return create(...args);
    });
    await flow
      .send("post", "/health/conditions", as)
      .send({ name: "Asthma", status: "active" })
      .expect(403, REFUSED);
    await nothingSaved(userId);
  });

  it("is first or second, but never both, when it is the same moment", async () => {
    const { userId, as } = await signedIn();
    const post = () =>
      flow.send("post", "/health/conditions", as).send({ name: "Asthma", status: "active" });
    // First: the record waits for it, and is refused. Reading does not wait.
    const answer = await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
      await tx.$executeRawUnsafe(change);
      const saving = post().then((res) => res);
      await waitUntilBlocked(owner, 1);
      await flow.send("get", "/health/conditions", as).expect(200, []);
      return { saving };
    });
    const { status, body } = await answer.saving;
    expect([status, body]).toEqual([403, REFUSED]);

    // Second: it waits until the record is saved.
    const { userId: other, profileId } = await createUser(db, `${randomUUID()}@example.com`);
    let changing: Promise<unknown> = Promise.resolve();
    await app.get(UserDbService).run(other, async (tx) => {
      changing = changeAccount(other);
      await waitUntilBlocked(owner, 1);
      const data = { name: "Asthma", status: "active", source: "manual" };
      await tx.condition.create({ data: { ...data, userId: other, profileId } });
    });
    await changing;
    expect(await owner.condition.count({ where: { userId: other } })).toBe(1);
    await expect(
      app.get(UserDbService).run(other, (tx) => tx.condition.count()),
    ).rejects.toMatchObject({ response: REFUSED });
  });
});

it("lists all that may write for an account that is not ready", async () => {
  const src = join(__dirname, "../src");
  const found: string[] = [];
  for (const file of (await readdir(src, { recursive: true })).sort()) {
    if (!file.endsWith(".ts") || file === "common/user-db.service.ts") continue;
    const uses = (await readFile(join(src, file), "utf8")).match(/\brunForAnyAccount\b/g) ?? [];
    found.push(...uses.map(() => file));
  }
  // Add a use only if it saves no health or family data, or takes such data away.
  expect(found).toEqual([
    // These lock the row and check the state themselves.
    "account/account.service.ts", // POST /account/setup
    "account/account.service.ts", // PATCH /account, only for a ready one
    "account/account.service.ts", // DELETE /account/sensitive-notice, only for a ready one
    "account/account.service.ts", // POST /account/consents
    "account/account.service.ts", // DELETE /account/consents/health_data and family_name_age
    "family/families.service.ts", // creates a family or asks to join one, only for a ready one
    "guardian/guardians.service.ts", // GET /guardians
    "guardian/guardians.service.ts", // DELETE /guardians/notices
    "guardian/guardians.service.ts", // POST /guardians/invite, only for a teen without a guardian
    "guardian/guardians.service.ts", // GET /guardians/invite
    "guardian/guardians.service.ts", // DELETE /guardians/invite
    "users/users.service.ts", // GET /users/me
    "vault/vault.service.ts", // forgets a file that was stored and is deleted again
  ]);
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
    ["under 13", "restricted", { dateOfBirth: bornYearsAgo(12) }],
    ["from 13 to 17, without a guardian", "needs_guardian", { dateOfBirth: bornYearsAgo(13) }],
    [
      "from 13 to 17, without the texts",
      "needs_consent",
      { dateOfBirth: bornYearsAgo(17), consents: [] },
    ],
    ["18", "ready", { dateOfBirth: bornYearsAgo(18) }],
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
    expect(
      await app.get(UserDbService).runForAnyAccount(userId, (tx) => accountState(tx, userId)),
    ).toBe(state);
    const as = await flow.signInOnPhone(email);
    expect((await flow.send("get", "/users/me", as).expect(200)).body.accountState).toBe(state);
    await flow.send("get", "/health/conditions", as).expect(state === "ready" ? 200 : 403);
  });
});

it.each(UNFINISHED)(
  "tells someone in the state %s only what setting up needs",
  async (_, account) => {
    const { email } = await person(account);
    const { body } = await flow
      .send("get", "/users/me", await flow.signInOnPhone(email))
      .expect(200);
    expect(Object.keys(body).sort()).toEqual([
      "accountState",
      "consents",
      "country",
      "dateOfBirth",
      "email",
      "familyEnabled",
      "firstName",
      "id",
      "lastName",
      "testersOnly",
    ]);
  },
);

it("tells a ready person what User in @familia/domain has, and no other column", async () => {
  const as = await flow.signInOnPhone((await person()).email);
  const { body } = await flow.send("get", "/users/me", as).expect(200);
  expect(Object.keys(body).sort()).toEqual(
    [
      ...Object.keys(User.shape),
      "accountState",
      "consents",
      "familyEnabled",
      "sensitiveNoticeAt",
      "testersOnly",
    ].sort(),
  );
});

it("tells the phone app whether this is a test version, and that it is none unless it is set", async () => {
  const as = await flow.signInOnPhone((await person()).email);
  const before = process.env.TESTERS_ONLY;
  try {
    for (const [value, isTest] of [
      ["1", true] as const,
      ["0", false] as const,
      [undefined, false] as const,
    ]) {
      if (value === undefined) delete process.env.TESTERS_ONLY;
      else process.env.TESTERS_ONLY = value;
      const { body } = await flow.send("get", "/users/me", as).expect(200);
      expect(body.testersOnly).toBe(isTest);
    }
  } finally {
    if (before === undefined) delete process.env.TESTERS_ONLY;
    else process.env.TESTERS_ONLY = before;
  }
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
  // Of three versions of a text, each never agreed to, agreed to, or withdrawn.
  const [never, open, withdrawn] = [[], [null], [new Date()]];
  const each = [never, open, withdrawn];
  const agreementsTo = (now: string) => [
    ...each.flatMap((first) =>
      each.flatMap((second) =>
        each.map((third) => [
          ...first.map((withdrawnAt) => ({ version: "2026-01-01", withdrawnAt })),
          ...second.map((withdrawnAt) => ({ version: "2026-01-02", withdrawnAt })),
          ...third.map((withdrawnAt) => ({ version: now, withdrawnAt })),
        ]),
      ),
    ),
    // Withdrawn, and then agreed to again.
    [
      { version: now, withdrawnAt: new Date() },
      { version: now, withdrawnAt: null },
    ],
  ];

  const users: Prisma.UserCreateManyInput[] = [];
  const consents: Prisma.ConsentRecordCreateManyInput[] = [];
  for (const restrictedReason of [null, "under_18", "country_closed"]) {
    for (const dateOfBirth of [null, new Date("1980-02-03")]) {
      for (const country of [null, "US"]) {
        for (const terms of agreementsTo(LEGAL.terms.version)) {
          for (const health of agreementsTo(LEGAL.health_data.version)) {
            const id = randomUUID();
            users.push({ id, firstName: "Parity", restrictedReason, dateOfBirth, country });
            consents.push(
              ...terms.map((record) => ({ ...record, userId: id, kind: "terms" })),
              ...health.map((record) => ({ ...record, userId: id, kind: "health_data" })),
              // Never counts, whatever else there is.
              { userId: id, kind: "family_name_age", version: LEGAL.family_name_age.version },
            );
          }
        }
      }
    }
  }
  // Every age around the two that count, somewhere where it is another day than here, and with a
  // guardian, without one, and with one who ended it.
  const today = new Date();
  const guardian = randomUUID();
  users.push({ id: guardian, firstName: "Guardian" });
  const links: Prisma.GuardianLinkCreateManyInput[] = [];
  const zones = [null, "Pacific/Kiritimati", "Pacific/Pago_Pago", "Nowhere/Atall"];
  for (const years of [12, 13, 14, 17, 18]) {
    for (const days of [-1, 0, 1]) {
      for (const timezone of zones) {
        for (const states of [[], ["active"], ["ended"], ["ended", "active"], ["grown_up"]]) {
          const [y, m, d] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()];
          const dateOfBirth = new Date(Date.UTC(y - years, m, d + days));
          const id = randomUUID();
          users.push({ id, firstName: "Parity", dateOfBirth, country: "US", timezone });
          for (const kind of ["terms", "health_data"] as const) {
            // eslint-disable-next-line security/detect-object-injection -- one of two names
            consents.push({ userId: id, kind, version: LEGAL[kind].version });
          }
          for (const state of states) {
            const endedAt = state === "active" ? null : today;
            const said = { relationship: "parent", statement: "test", state, endedAt };
            links.push({ teenUserId: id, guardianUserId: guardian, ...said });
          }
        }
      }
    }
  }
  await owner.user.createMany({ data: users });
  await owner.guardianLink.createMany({ data: links });
  for (let i = 0; i < consents.length; i += 5000) {
    await owner.consentRecord.createMany({ data: consents.slice(i, i + 5000) });
  }
  const read = await owner.user.findMany({
    where: { firstName: "Parity" },
    select: { id: true, ...ACCOUNT_STATE_FIELDS },
  });
  expect(read).toHaveLength(3 * 2 * 2 * 28 * 28 + 5 * 3 * 4 * 5);

  const history = (now: string) => [
    { version: "2026-01-01", asksAgain: true },
    { version: "2026-01-02", asksAgain: true },
    { version: now, asksAgain: false },
  ];
  // The first has ended, and the second still counts beside the newest.
  const madeUp = {
    ...VERSIONS,
    terms: history(LEGAL.terms.version),
    health_data: history(LEGAL.health_data.version),
  };
  for (const versions of [VERSIONS, madeUp]) {
    const { terms, health_data } = countingVersions(versions);
    const answers = await owner.$queryRaw<{ id: string; state: string }[]>`
      SELECT id, app.account_state(id, ${terms}::text[], ${health_data}::text[]) AS state
      FROM "User" WHERE "firstName" = 'Parity'`;
    const inDatabase = new Map(answers.map(({ id, state }) => [id, state]));
    const different = read.filter((user) => inDatabase.get(user.id) !== stateOf(user, versions));
    expect(different).toEqual([]);
    expect(new Set(inDatabase.values()).size).toBe(6);
  }
}, 120_000);
