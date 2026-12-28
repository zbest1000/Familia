// Teen accounts over HTTP and in the database: who can sign up, what a teen without a guardian
// gets (nothing), how a guardian confirms and ends it, the little that a guardian sees, and the
// 18th birthday. account-state.test.ts asks every route in the state "needs_guardian".

import { randomInt, randomUUID } from "node:crypto";

import { LEGAL } from "@familia/copy";
import { sha256 } from "@familia/crypto";
import {
  ageGroup,
  GUARDIAN_STATEMENT,
  GuardianRelationship,
  RELATIONSHIP_BACK,
} from "@familia/domain";
import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { connectEnv, SYSTEM_ID } from "./support/fake-health-system";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { shareFamily } from "./support/families";
import { DETAILS, type SignInFlow, signInFlow } from "./support/sign-in";
import { bornYearsAgo, confirmTeen } from "./support/teens";

import type { INestApplication } from "@nestjs/common";

type Person = Awaited<ReturnType<typeof createUser>> & { email: string };
type Method = "get" | "post" | "patch" | "delete";

const originalEnv = { ...process.env };
const SECRET = "Quillfeather";
const LINK_OVER = { error: "link_over" };
const PAUSED = { error: "account_not_ready", state: "needs_guardian" };
const NOTHING = { guardian: null, teens: [], notices: [] };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;
let teen: Person;
let grownUp: Person;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, connectEnv("https://lab.invalid"), {
    ...{ TRUSTED_PROXY_HOPS: "1", TESTERS_ONLY: "1", OPEN_COUNTRIES: "US,DE" },
  });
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
  process.env = { ...originalEnv };
});

async function person(firstName: string, years: number): Promise<Person> {
  const email = `${randomUUID()}@example.com`;
  const user = await createUser(db, email);
  const data = { firstName, lastName: "Zebra", dateOfBirth: bornYearsAgo(years) };
  await owner.user.update({ where: { id: user.userId }, data });
  return { ...user, email };
}

beforeEach(async () => {
  teen = await person("Tess", 15);
  grownUp = await person("Gwen", 45);
});
afterEach(() => vi.restoreAllMocks());

const send = (me: Person, method: Method, path: string, body?: object) =>
  request(app.getHttpServer())
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
    [method](path)
    .set("X-Forwarded-For", `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
    .set("Authorization", `Bearer ${me.bearer}`)
    .send(body);

const mine = async (me: Person) => (await send(me, "get", "/guardians").expect(200)).body;
const stateOf = async (me: Person) =>
  (await send(me, "get", "/users/me").expect(200)).body.accountState as string;
const kindsOf = async (me: Person): Promise<string[]> =>
  (await mine(me)).notices.map(({ kind }: { kind: string }) => kind);

/** The secret of a new link that the teen made. */
async function newToken(me = teen): Promise<string> {
  const { body } = await send(me, "post", "/guardians/invite").expect(201);
  return (body.url as string).split("#")[1] ?? "";
}
const said = (token: string, more: object = {}) => ({
  ...{ token, relationship: "parent", statement: GUARDIAN_STATEMENT },
  ...more,
});
const preview = (me: Person, token: string) => send(me, "post", "/guardians/preview", { token });
const confirm = (me: Person, token: string, more?: object) =>
  send(me, "post", "/guardians/confirm", said(token, more));

/** Returns the ID of what connects them. */
async function connect(me = teen, guardian = grownUp): Promise<string> {
  return (await confirm(guardian, await newToken(me)).expect(200)).body.id;
}

const born = (me: Person, dateOfBirth: Date) =>
  owner.user.update({ where: { id: me.userId }, data: { dateOfBirth } });

/** As the app's own restricted database user, for this person. */
const asPerson = <T>(me: Person, fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
  app.get(UserDbService).runForAnyAccount(me.userId, fn);

const emailsTo = ({ email }: Person) =>
  ses.requests.filter(({ to }) => to === email).map(({ subject, text }) => `${subject}\n${text}`);

describe("the ages in the database", () => {
  it("are the ones in @familia/domain, around every birthday and everywhere", async () => {
    const zones = [null, "UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Nowhere/Atall"];
    const now = new Date();
    const [y, m, d] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
    const days = [12, 13, 14, 17, 18, 19].flatMap((years) =>
      [-2, -1, 0, 1, 2].map((off) => new Date(Date.UTC(y - years, m, d + off))),
    );
    // Someone born on a leap day has a birthday on 1 March of the other years.
    for (const year of [2008, 2012]) days.push(new Date(Date.UTC(year, 1, 29)));
    for (const zone of zones) {
      for (const day of days.map((date) => date.toISOString().slice(0, 10))) {
        const [row] = await owner.$queryRaw<{ grp: string }[]>`
          SELECT app.age_group(${day}::date, ${zone}) AS grp`;
        expect([day, zone, row?.grp]).toEqual([day, zone, ageGroup(day, zone)]);
      }
    }
  });
});

describe("signing up", () => {
  const isoBorn = (years: number) => bornYearsAgo(years).toISOString().slice(0, 10);
  let count = 0;
  const complete = async (details: object) => {
    const email = `signs-up-${++count}@example.com`;
    const token = await flow.confirmEmail(email);
    const res = await flow
      .signingUp("post", "/web/auth/signup/complete", token)
      .send({ ...DETAILS, email, ...details });
    return { res, account: await owner.user.findUnique({ where: { email } }) };
  };

  it.each([13, 17])("at %i makes an account that waits for a guardian", async (years) => {
    const { res, account } = await complete({ dateOfBirth: isoBorn(years) });
    expect(res.status).toBe(201);
    expect(account?.restrictedReason).toBeNull();
    const as = await flow.signInOnPhone(account?.email ?? "");
    const me = await flow.send("get", "/users/me", as).expect(200);
    expect(me.body.accountState).toBe("needs_guardian");
    await flow.send("get", "/health/conditions", as).expect(403, PAUSED);
  });

  it.each([
    ["under 13", "too_young", { dateOfBirth: "2019-01-02" }],
    ["at 15 in a country where teens can't", "adults_only", { country: "DE" }],
    ["under 13 in such a country", "adults_only", { dateOfBirth: "2019-01-02", country: "DE" }],
  ])("%s makes none", async (_, error, details) => {
    const { res, account } = await complete({ dateOfBirth: isoBorn(15), ...details });
    expect([res.status, res.body]).toEqual([403, { error }]);
    expect(account).toBeNull();
  });

  it("is for adults outside the test version, until a lawyer has checked the rules", async () => {
    process.env.TESTERS_ONLY = "0";
    const other = await createLiveApp();
    try {
      const live = signInFlow(other, ses);
      const email = "live-teen@example.com";
      const res = await live
        .signingUp("post", "/web/auth/signup/complete", await live.confirmEmail(email))
        .send({ ...DETAILS, email, dateOfBirth: isoBorn(15) });
      expect([res.status, res.body]).toEqual([403, { error: "adults_only" }]);
      expect(await owner.user.count({ where: { email } })).toBe(0);
    } finally {
      await other.close();
      process.env.TESTERS_ONLY = "1";
    }
  });
});

describe("the teen's link", () => {
  it("is shown again until it is replaced or switched off, and works once", async () => {
    const first = await newToken();
    const { body } = await send(teen, "get", "/guardians/invite").expect(200);
    expect(body.link.url).toMatch(new RegExp(`/guardian#${first}$`));
    const days = (Date.parse(body.link.expiresAt) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(7);
    await preview(grownUp, first).expect(200, { firstName: "Tess", lastName: "Zebra", age: 15 });

    const second = await newToken();
    await preview(grownUp, first).expect(404, LINK_OVER);
    await send(teen, "delete", "/guardians/invite").expect(204);
    await confirm(grownUp, second).expect(404, LINK_OVER);
    expect((await send(teen, "get", "/guardians/invite")).body).toEqual({ link: null });

    const third = await newToken();
    await confirm(grownUp, third).expect(200);
    await confirm(await person("Gus", 50), third).expect(404, LINK_OVER);
  });

  it("is only a hash and an encrypted text in the database", async () => {
    const token = await newToken();
    const row = await owner.guardianInvite.findUniqueOrThrow({
      where: { teenUserId: teen.userId },
    });
    expect(row.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("is over after 7 days, and is no use to an adult or a teen", async () => {
    const token = await newToken();
    const other = await person("Tom", 16);
    await connect(other);
    await preview(other, token).expect(404, LINK_OVER);
    await confirm(other, token).expect(404, LINK_OVER);
    await send(other, "post", "/guardians/invite").expect(409, { error: "no_guardian_needed" });
    await send(grownUp, "post", "/guardians/invite").expect(409, { error: "no_guardian_needed" });

    await owner.guardianInvite.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await preview(grownUp, token).expect(404, LINK_OVER);
    await confirm(grownUp, token).expect(404, LINK_OVER);
    expect(await stateOf(teen)).toBe("needs_guardian");
  });

  it("does nothing between two people where one blocked the other", async () => {
    const token = await newToken();
    await owner.personBlock.create({
      data: { blockerId: teen.userId, blockedId: grownUp.userId },
    });
    await preview(grownUp, token).expect(404, LINK_OVER);
    await confirm(grownUp, token).expect(404, LINK_OVER);
  });

  it("takes only a known relationship, and the statement as it is now", async () => {
    const token = await newToken();
    await confirm(grownUp, token, { relationship: "friend" }).expect(400);
    await confirm(grownUp, token, { statement: "2020-01-01" }).expect(409, {
      error: "text_changed",
    });
    await confirm(grownUp, token, { relationship: "grandparent" }).expect(200);
    const link = await owner.guardianLink.findFirstOrThrow({ where: { teenUserId: teen.userId } });
    expect(link).toMatchObject({ relationship: "grandparent", statement: GUARDIAN_STATEMENT });
  });

  it("makes one guardian when two confirm at the same moment", async () => {
    const token = await newToken();
    const other = await person("Gus", 50);
    const answers = await Promise.all([confirm(grownUp, token), confirm(other, token)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 404]);
    expect(await owner.guardianLink.count({ where: { teenUserId: teen.userId } })).toBe(1);
  });

  it("ends at 10 teens for one guardian", async () => {
    for (let i = 0; i < 10; i++) {
      await confirmTeen(owner, (await person("Tom", 15)).userId, grownUp.userId);
    }
    await confirm(grownUp, await newToken()).expect(409, { error: "too_many_teens" });
    expect(await stateOf(teen)).toBe("needs_guardian");
  });
});

describe("once a guardian confirmed", () => {
  it("the account works, and both see who the other is", async () => {
    await send(teen, "get", "/health/conditions").expect(403, PAUSED);
    const id = await connect();
    expect(await stateOf(teen)).toBe("ready");
    await send(teen, "get", "/health/conditions").expect(200, []);

    expect(await mine(teen)).toEqual({
      guardian: {
        ...{ firstName: "Gwen", lastName: "Zebra", relationship: "parent" },
        ...{ confirmedAt: expect.any(String), cardOpenedAt: null },
      },
      teens: [],
      notices: [
        expect.objectContaining({ kind: "confirmed", name: "Gwen", id: expect.any(String) }),
      ],
    });
    expect(await mine(grownUp)).toEqual({
      guardian: null,
      teens: [
        {
          ...{ id, firstName: "Tess", lastName: "Zebra", age: 15, relationship: "parent" },
          ...{ confirmedAt: expect.any(String), shares: [] },
        },
      ],
      notices: [],
    });
    await send(teen, "delete", "/guardians/notices").expect(204);
    expect(await kindsOf(teen)).toEqual([]);
  });

  it("another person gets nothing", async () => {
    const id = await connect();
    const stranger = await person("Sam", 40);
    expect(await mine(stranger)).toEqual(NOTHING);
    await send(stranger, "delete", `/guardians/${id}`).expect(404);
    await send(stranger, "get", `/guardians/${id}/emergency-card`).expect(404);
    // Nor can the teen do what only the guardian can.
    await send(teen, "delete", `/guardians/${id}`).expect(404);
    await send(teen, "get", `/guardians/${id}/emergency-card`).expect(404);
    expect(await stateOf(teen)).toBe("ready");
  });

  it("the guardian can't read the teen's private records, by any route or table", async () => {
    await connect();
    const own = { userId: teen.userId, profileId: teen.profileId, source: "manual" };
    const condition = await owner.condition.create({
      data: { ...own, name: SECRET, status: "active" },
    });
    await owner.checkIn.create({
      data: {
        ...{ userId: teen.userId, profileId: teen.profileId },
        ...{ scoredAt: new Date(), freeText: SECRET },
      },
    });
    await owner.cycleSettings.create({ data: { userId: teen.userId, on: true } });
    const day = await owner.cycleDay.create({
      data: { userId: teen.userId, date: new Date("2026-12-03"), bleeding: "light" },
    });
    const pregnancy = await owner.pregnancy.create({
      data: {
        ...{ userId: teen.userId, basis: "due_date", basisDate: new Date() },
        checkIns: { create: { day: new Date(), note: SECRET } },
      },
    });
    const document = await owner.vaultDocument.create({
      data: {
        ...{ ...own, kind: "lab_report", title: SECRET, storageKey: "x", sizeBytes: 1 },
        ...{ contentType: "text/plain", contentHash: "test" },
      },
    });

    for (const path of [
      `/health/conditions/${condition.id}`,
      `/weeks/${pregnancy.id}/check-ins`,
      `/vault/documents/${document.id}`,
    ]) {
      await send(teen, "get", path).expect(200);
      await send(grownUp, "get", path).expect(404);
    }
    await send(grownUp, "delete", `/cycle/days/${day.id}?permanent=true`).expect(404);

    // Every table, as the database user of the app: a guardian sees nothing of the teen but
    // that they confirmed them.
    const seen: string[] = [];
    for (const model of Object.values(Prisma.ModelName)) {
      const name = `${model[0]?.toLowerCase()}${model.slice(1)}` as "session";
      // eslint-disable-next-line security/detect-object-injection -- from the schema
      const rows = await asPerson(grownUp, (tx) => tx[name].findMany()).catch((err: unknown) => {
        expect(String(err), model).toMatch(/permission denied/);
        return [];
      });
      const text = JSON.stringify(rows);
      if ([teen.userId, teen.profileId, SECRET].some((mark) => text.includes(mark))) {
        seen.push(model);
      }
    }
    expect(seen).toEqual(["GuardianLink"]);
  });

  it("the guardian opens the emergency card, and the teen can see that they did", async () => {
    const id = await connect();
    const card = () => send(grownUp, "get", `/guardians/${id}/emergency-card`);
    await card().expect(200, { card: null });
    expect((await mine(teen)).guardian.cardOpenedAt).toBeNull();

    const choice = {
      ...{ showName: true, showBirthDate: false, bloodType: "O-", items: [] },
      contacts: [{ name: "Gwen", relation: "Mother", phone: "555 0100" }],
    };
    await send(teen, "patch", "/emergency/card", { choice, since: null }).expect(200);
    const { body } = await card().expect(200);
    const { card: shown } = (await send(teen, "get", "/emergency/shown").expect(200)).body;
    expect(body.card).toEqual(shown);
    expect(body.card).not.toBeNull();

    expect((await mine(teen)).guardian.cardOpenedAt).toEqual(expect.any(String));
    const log = (await send(teen, "get", "/audit").expect(200)).body.items;
    expect(log).toContainEqual(
      expect.objectContaining({ eventType: "guardian.card_viewed", byMe: false }),
    );
  });

  it("the teen stays as old as they said, in the API and in the database", async () => {
    await connect();
    const adult = "1990-01-01";
    await send(teen, "patch", "/account", { dateOfBirth: adult }).expect(422, {
      error: "birth_date_locked",
    });
    await expect(
      asPerson(teen, (tx) =>
        tx.user.update({ where: { id: teen.userId }, data: { dateOfBirth: new Date(adult) } }),
      ),
    ).rejects.toThrow(/birth date of someone under 18/);
    // The same date again, with something else, is no change.
    const same = bornYearsAgo(15).toISOString().slice(0, 10);
    await send(teen, "patch", "/account", { dateOfBirth: same, firstName: "Tessa" }).expect(204);
  });

  it("the teen can't connect a health system, in the API and in the database", async () => {
    await connect();
    const offered = async (me: Person) =>
      (await send(me, "get", "/connections").expect(200)).body.systems.length;
    expect([await offered(teen), await offered(grownUp)]).toEqual([0, 1]);
    await send(teen, "post", "/connections/start", { system: SYSTEM_ID }).expect(403, {
      error: "adults_only",
    });
    const expiresAt = new Date(Date.now() + 60_000);
    await expect(
      asPerson(teen, (tx) =>
        tx.connectionAttempt.create({
          data: {
            ...{ userId: teen.userId, system: SYSTEM_ID, stateHash: "x", verifierEnc: "x" },
            ...{ redirectUri: "x", expiresAt },
          },
        }),
      ),
    ).rejects.toThrow(/under 18 cannot connect/);
  });

  it("the teen can use the code for strangers, the period calendar and pregnancy", async () => {
    await connect();
    const choice = {
      ...{ showName: true, showBirthDate: false, bloodType: null, items: [] },
      contacts: [{ name: "Gwen", relation: "Mother", phone: "555 0100" }],
    };
    await send(teen, "patch", "/emergency/card", { choice, since: null }).expect(200);
    const link = await send(teen, "post", "/emergency/link", {}).expect(201);
    const token = (link.body.url as string).split("#")[1];
    await send(grownUp, "post", "/emergency/open", { token }).expect(200);
    await send(teen, "get", "/cycle").expect(200);
    await send(teen, "get", "/weeks").expect(200);

    // While the account is paused, nobody opens the card, with a code or without.
    const { id } = await owner.guardianLink.findFirstOrThrow({
      where: { teenUserId: teen.userId },
    });
    await send(grownUp, "delete", `/guardians/${id}`).expect(204);
    await send(grownUp, "post", "/emergency/open", { token }).expect(404);
  });
});

describe("ending it", () => {
  it("pauses the account at once, and tells the teen in the app and by email", async () => {
    const id = await connect();
    await send(teen, "post", "/health/conditions", { name: SECRET, status: "active" }).expect(201);
    await send(teen, "delete", "/guardians/notices").expect(204);

    await send(grownUp, "delete", `/guardians/${id}`).expect(204);
    await send(teen, "get", "/health/conditions").expect(403, PAUSED);
    expect(await mine(teen)).toMatchObject({
      guardian: null,
      notices: [{ kind: "ended", name: "Gwen" }],
    });
    await vi.waitFor(() => expect(emailsTo(teen)).toHaveLength(1));
    const [email = ""] = emailsTo(teen);
    expect(email).toContain("/setup/guardian");
    expect(email).not.toMatch(/Gwen|Tess|Quillfeather/);

    // The guardian has nothing left of it, and it is in both logs.
    expect(await mine(grownUp)).toEqual(NOTHING);
    await send(grownUp, "delete", `/guardians/${id}`).expect(404);
    await send(grownUp, "get", `/guardians/${id}/emergency-card`).expect(404);
    for (const { userId } of [teen, grownUp]) {
      const where = { eventType: "guardian.ended", targetUserId: userId };
      expect(await owner.auditEntry.findMany({ where })).toMatchObject([
        { actorUserId: grownUp.userId, subjectId: id, metadata: {} },
      ]);
    }

    // Another guardian confirms, and everything is there again.
    await connect(teen, await person("Gus", 50));
    const { body } = await send(teen, "get", "/health/conditions").expect(200);
    expect(body).toMatchObject([{ name: SECRET }]);
  });

  it.each([
    [
      "withdraws their agreement",
      () => send(grownUp, "delete", "/account/consents/health_data").expect(204),
      "Gwen",
    ],
    [
      "deletes their account",
      () => owner.$queryRaw`SELECT app.delete_account(${grownUp.userId}, ${grownUp.email})`,
      null,
    ],
  ])("also when the guardian %s", async (_, leave, name) => {
    await connect();
    await send(teen, "delete", "/guardians/notices").expect(204);
    await leave();
    expect(await stateOf(teen)).toBe("needs_guardian");
    expect((await mine(teen)).notices).toMatchObject([{ kind: "guardian_gone", name }]);
  });

  it("leaves a guardian nothing when the teen deletes their account", async () => {
    await connect();
    await owner.$queryRaw`SELECT app.delete_account(${teen.userId}, ${teen.email})`;
    expect(await mine(grownUp)).toEqual(NOTHING);
  });

  it("is not something the app's database user can do around the functions", async () => {
    const id = await connect();
    for (const statement of [
      `UPDATE "GuardianLink" SET state = 'ended'`,
      `DELETE FROM "GuardianLink"`,
      `INSERT INTO "GuardianLink" (id, "teenUserId", "guardianUserId", relationship, statement)
       VALUES ('x', '${teen.userId}', '${grownUp.userId}', 'parent', 'x')`,
      `SELECT * FROM "GuardianInvite"`,
      `SELECT app.finish_grown_up_links(10, true, 'x')`,
    ]) {
      await expect(asPerson(teen, (tx) => tx.$executeRawUnsafe(statement))).rejects.toThrow(
        /permission denied/,
      );
    }
    expect((await owner.guardianLink.findUniqueOrThrow({ where: { id } })).state).toBe("active");
  });
});

describe("the 18th birthday", () => {
  const sweep = () => app.get(DocumentSweepService, { strict: false }).run();
  const proposed = async (me: Person) =>
    (await send(me, "get", "/families/proposed").expect(200)).body;

  it("ends what the guardian sees at once, and then tells both", async () => {
    const id = await connect();
    await send(teen, "delete", "/guardians/notices").expect(204);
    await born(teen, bornYearsAgo(18));
    // Before anything has run.
    expect(await stateOf(teen)).toBe("ready");
    await send(grownUp, "get", `/guardians/${id}/emergency-card`).expect(404);
    await send(grownUp, "delete", `/guardians/${id}`).expect(404);
    expect(await mine(grownUp)).toEqual(NOTHING);

    await Promise.all([sweep(), sweep()]);
    expect(await stateOf(teen)).toBe("ready");
    expect(await mine(teen)).toMatchObject({
      guardian: null,
      notices: [{ kind: "grown_up", name: "Gwen" }],
    });
    expect((await mine(grownUp)).notices).toMatchObject([{ kind: "grown_up", name: "Tess" }]);

    // An ordinary connection from now on, once both say yes, as after an old invite.
    const [family] = await proposed(teen);
    expect(family).toMatchObject({ firstName: "Gwen", iAgreed: false });
    expect(await proposed(grownUp)).toMatchObject([{ id: family.id, firstName: "Tess" }]);
    const accept = { family_name_age: LEGAL.family_name_age.version };
    for (const me of [teen, grownUp]) {
      await send(me, "post", `/families/proposed/${family.id}/agree`, { accept }).expect(200);
    }
    expect(
      (await send(teen, "get", `/families/people/${grownUp.userId}`).expect(200)).body,
    ).toMatchObject({ mine: { type: "parent" } });
    expect(
      (await send(grownUp, "get", `/families/people/${teen.userId}`).expect(200)).body,
    ).toMatchObject({ mine: { type: "child" } });
    // Once is enough.
    await sweep();
    expect(await owner.guardianNotice.count({ where: { userId: grownUp.userId } })).toBe(1);
  });

  it("proposes nothing to two who share a family, or where one blocked the other", async () => {
    await connect();
    await shareFamily(owner, grownUp.userId, teen.userId);
    const other = await person("Tom", 16);
    await connect(other);
    await owner.personBlock.create({
      data: { blockerId: other.userId, blockedId: grownUp.userId },
    });
    for (const me of [teen, other]) await born(me, bornYearsAgo(18));
    await sweep();
    for (const me of [teen, other, grownUp]) expect(await proposed(me)).toEqual([]);
    expect(await kindsOf(other)).toContain("grown_up");
  });

  it("knows what every relationship is the other way round", async () => {
    for (const relationship of GuardianRelationship.options) {
      const child = await person("Tom", 16);
      await confirm(grownUp, await newToken(child), { relationship }).expect(200);
      await born(child, bornYearsAgo(18));
      await sweep();
      const back = await owner.familyRelationship.findFirstOrThrow({
        where: { userId: grownUp.userId, relatedUserId: child.userId },
      });
      // eslint-disable-next-line security/detect-object-injection -- one of a few names
      expect(back.type).toBe(RELATIONSHIP_BACK[relationship]);
    }
  });
});

/** The same API as a live site, where drafts of the texts would stop it. */
async function createLiveApp(): Promise<INestApplication> {
  const copy = Object.values(LEGAL);
  const drafts = copy.map(({ draft }) => draft);
  for (const text of copy) text.draft = false;
  try {
    const live = await createTestApp(db);
    await live.listen(0, "127.0.0.1");
    return live;
  } finally {
    copy.forEach((text, i) => (text.draft = drafts[i] ?? true));
  }
}
