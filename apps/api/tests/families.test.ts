// Families over HTTP: creating one, joining by link, leaving, and the emails about it. What
// the functions in the database allow is tested in invariants/families.test.ts.

import { randomUUID } from "node:crypto";

import { APP_NAME, LEGAL } from "@familia/copy";
import { sha256 } from "@familia/crypto";
import { ageOn, FAMILY_LIMITS } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AuditService } from "../src/audit/audit.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { DETAILS, type SignInFlow, signInFlow } from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";

const originalEnv = { ...process.env };
const DAY = 86_400_000;
const ACCEPT = { family_name_age: LEGAL.family_name_age.version };
const NOT_FOUND = { error: "not_found" };
const NOT_WORKING = { error: "link_not_working" };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, {
    TRUSTED_PROXY_HOPS: "1",
    WEB_ORIGINS: "http://localhost:3001,http://127.0.0.1:3001",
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

beforeEach(() => {
  ses.reply = "ok";
  ses.requests.length = 0;
});

type Person = { userId: string; bearer: string; email: string; firstName: string };

/** Someone with a finished account, and a name that nobody else has. */
async function person(firstName: string): Promise<Person> {
  const email = `${randomUUID()}@example.com`;
  const user = await createUser(db, email);
  const lastName = `Last-${user.userId}`;
  await owner.user.update({ where: { id: user.userId }, data: { firstName, lastName } });
  return { ...user, email, firstName };
}
const AGE = ageOn("1980-02-03", new Date().toISOString().slice(0, 10));
const shown = (who: Person) => ({
  firstName: who.firstName,
  lastName: `Last-${who.userId}`,
  age: AGE,
});

type Method = "get" | "post" | "delete";
const send = (me: Person, method: Method, path: string, body?: object) =>
  flow.send(method, path, { bearer: me.bearer }).send(body);

const tokenOf = (res: Response) => (res.body.url as string).split("#")[1] ?? "";
const newLink = async (me: Person, id: string) =>
  tokenOf(await send(me, "post", `/families/${id}/link`).expect(201));
const preview = (token: unknown) => flow.send("post", "/families/preview").send({ token });
const ask = (me: Person, token: unknown, accept: object = ACCEPT) =>
  send(me, "post", "/families/requests", { token, accept });
const answer = (me: Person, id: string, requestId: string, approve = true) =>
  send(me, "post", `/families/${id}/requests/${requestId}`, { approve });
const people = async (me: Person, id: string) =>
  (await send(me, "get", `/families/${id}/people`).expect(200)).body as { userId: string }[];
const families = async (me: Person) =>
  (await send(me, "get", "/families").expect(200)).body as { id: string; offerId: string | null }[];
const notices = async (me: Person) =>
  (await send(me, "get", "/notices").expect(200)).body as {
    unseen: number;
    notices: { id: string; kind: string; seenAt: string | null }[];
  };

async function newFamily(creator: Person, name = "The Tests"): Promise<string> {
  const res = await send(creator, "post", "/families", { name, accept: ACCEPT }).expect(201);
  return res.body.id as string;
}
async function askOk(me: Person, token: string): Promise<string> {
  const { body } = await ask(me, token).expect(200);
  expect(body).toEqual({ state: "waiting", requestId: expect.any(String) });
  return body.requestId as string;
}
/** A family of `creator` with these members, and the token of its link. */
async function familyOf(creator: Person, ...members: Person[]) {
  const id = await newFamily(creator);
  const token = await newLink(creator, id);
  for (const member of members) {
    await answer(creator, id, await askOk(member, token)).expect(204);
  }
  return { id, token };
}

const requestState = async (id: string) =>
  (await owner.familyJoinRequest.findUniqueOrThrow({ where: { id } })).state;
const consentsOf = (who: Person) =>
  owner.consentRecord.findMany({ where: { userId: who.userId, kind: "family_name_age" } });
const events = async (who: Person) => {
  const where = { targetUserId: who.userId };
  const log = await owner.auditEntry.findMany({ where, orderBy: { createdAt: "asc" } });
  return log.map((entry) => entry.eventType);
};
/** Emails go out after the answer, so this waits for them, and for one too many. */
async function emails(count: number) {
  await vi.waitFor(() => expect(ses.requests.length).toBeGreaterThanOrEqual(count));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(ses.requests).toHaveLength(count);
  return ses.requests;
}
const EMAIL = {
  subject: "You have something to review",
  text: `There is something new for you in ${APP_NAME}. Sign in to see it:\nhttp://localhost:3001/home\n\n— ${APP_NAME}`,
};

it("lets people create a family, share its link, ask, approve, and see name and age", async () => {
  const [ada, ben] = [await person("Ada"), await person("Ben")];
  const id = await newFamily(ada, "  Zebra family ");
  expect((await send(ada, "get", "/families").expect(200)).body).toEqual([
    {
      id,
      name: "Zebra family",
      isCreator: true,
      creatorFirstName: "Ada",
      openRequests: 0,
      offerId: null,
      offeredToUserId: null,
    },
  ]);

  const link = await send(ada, "post", `/families/${id}/link`).expect(201);
  expect(link.body).toEqual({
    url: expect.stringMatching(/^http:\/\/localhost:3001\/join#[\w-]{43}$/),
    expiresAt: expect.any(String),
  });
  const days = (Date.parse(link.body.expiresAt as string) - Date.now()) / DAY;
  expect(days).toBeCloseTo(FAMILY_LIMITS.linkDays, 2);
  const token = tokenOf(link);

  // Before signing in.
  const seen = await preview(token).expect(200);
  expect(seen.body).toEqual({ name: "Zebra family", creatorFirstName: "Ada", members: 1 });

  const requestId = await askOk(ben, token);
  expect((await send(ben, "get", "/families/requests/mine").expect(200)).body).toEqual([
    { id: requestId, familyName: "Zebra family", expiresAt: expect.any(String) },
  ]);
  expect(await families(ben)).toEqual([]);
  expect(await people(ada, id)).toEqual([]);

  expect((await send(ada, "get", `/families/${id}/requests`).expect(200)).body).toEqual([
    { id: requestId, ...shown(ben), iBlockedThem: false },
  ]);
  await answer(ada, id, requestId).expect(204);

  expect(await people(ada, id)).toEqual([{ userId: ben.userId, ...shown(ben), state: "member" }]);
  expect(await people(ben, id)).toEqual([{ userId: ada.userId, ...shown(ada), state: "member" }]);
  expect((await send(ben, "get", "/families/requests/mine").expect(200)).body).toEqual([]);
  expect(await families(ben)).toEqual([
    {
      id,
      name: "Zebra family",
      isCreator: false,
      creatorFirstName: "Ada",
      openRequests: null,
      offerId: null,
      offeredToUserId: null,
    },
  ]);
  expect((await preview(token).expect(200)).body.members).toBe(2);

  expect((await notices(ada)).notices.map((n) => n.kind)).toEqual(["request_waiting"]);
  expect((await notices(ben)).notices.map((n) => n.kind)).toEqual(["joined"]);
  expect(await events(ada)).toEqual([
    "consent.accepted",
    "family.created",
    "family.link_created",
    "family.request_approved",
  ]);
  expect(await events(ben)).toEqual(["consent.accepted", "family.join_requested"]);

  // To the creator, and then to the person who joined. Both say the same and name nobody.
  const sent = await emails(2);
  expect(sent.map(({ to, subject, text }) => ({ to, subject, text }))).toEqual([
    { to: ada.email, ...EMAIL },
    { to: ben.email, ...EMAIL },
  ]);
  expect(`${EMAIL.subject} ${EMAIL.text}`).not.toMatch(/\bfamily\b|zebra|ada|\bben\b|health/i);
});

describe("the link", () => {
  it("is stored so that only the API can read it", async () => {
    const ada = await person("Ada");
    const { id, token } = await familyOf(ada);
    const stored = await owner.familyLink.findFirstOrThrow({ where: { familyId: id } });
    expect(stored.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("can be shown again, replaced and switched off", async () => {
    const ada = await person("Ada");
    const id = await newFamily(ada);
    const show = () => send(ada, "get", `/families/${id}/link`);
    const end = () => send(ada, "delete", `/families/${id}/link`);
    await show().expect(404, NOT_FOUND);
    await end().expect(404, NOT_FOUND);

    const made = await send(ada, "post", `/families/${id}/link`).expect(201);
    expect((await show().expect(200)).body).toEqual(made.body);
    const second = await newLink(ada, id);
    expect(second).not.toBe(tokenOf(made));
    expect(tokenOf(await show().expect(200))).toBe(second);
    await preview(tokenOf(made)).expect(404, NOT_WORKING);

    await end().expect(204);
    await show().expect(404, NOT_FOUND);
    await preview(second).expect(404, NOT_WORKING);
    expect((await events(ada)).filter((type) => type.startsWith("family.link"))).toEqual([
      "family.link_created",
      "family.link_created",
      "family.link_ended",
    ]);
  });

  it("gives the same answer, as fast, when it is wrong, old, replaced or ended", async () => {
    const ada = await person("Ada");
    const ben = await person("Ben");
    const old = await familyOf(ada);
    await owner.familyLink.updateMany({
      where: { familyId: old.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const replaced = await familyOf(ada);
    await newLink(ada, replaced.id);
    const ended = await familyOf(ada);
    await send(ada, "delete", `/families/${ended.id}/link`).expect(204);
    const closed = await familyOf(ada);
    await send(ada, "delete", `/families/${closed.id}`).expect(204);
    const dead = {
      wrong: "x".repeat(43),
      "not a token": "%",
      empty: "",
      missing: undefined,
      "a number": 7,
      "an object": { token: old.token },
      "far too long": "x".repeat(50_000),
      old: old.token,
      replaced: replaced.token,
      ended: ended.token,
      closed: closed.token,
    };

    const visible = ({ status, body, headers }: Response) => {
      const { date: _date, ...rest } = headers;
      return { status, body, headers: rest };
    };
    const times = new Map<string, number[]>();
    const answers: Record<"preview" | "ask", unknown[]> = { preview: [], ask: [] };
    // In turns, so that a slow moment of this computer touches all of them.
    for (let round = 0; round < 25; round++) {
      for (const [why, token] of Object.entries(dead)) {
        const start = performance.now();
        const res = await preview(token);
        times.set(why, [...(times.get(why) ?? []), performance.now() - start]);
        if (round > 0) continue;
        const { headers, ...seen } = visible(res);
        // How many tries are left is for each address, and each of these has its own.
        answers.preview.push({ ...seen, headers });
        answers.ask.push(visible(await ask(ben, token)));
      }
    }
    for (const same of Object.values(answers)) {
      expect(same[0]).toMatchObject({ status: 404, body: NOT_WORKING });
      for (const one of same) expect(one).toEqual(same[0]);
    }
    const middle = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0;
    const medians = [...times.values()].map(middle);
    expect(Math.max(...medians) - Math.min(...medians)).toBeLessThan(15);

    // Nobody agreed to anything by trying.
    expect(await consentsOf(ben)).toEqual([]);
    expect(await events(ben)).toEqual([]);
  });

  it("can be tried 20 times a minute from one address", async () => {
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      const res = await request(app.getHttpServer())
        .post("/families/preview")
        .set("X-Forwarded-For", "192.0.2.90")
        .send({ token: "wrong" });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([...Array(20).fill(404), 429]);
  });
});

it("limits every route that writes, before anything else happens", async () => {
  const id = randomUUID();
  for (const [method, path, limit] of [
    ["post", "/families", 10],
    ["post", "/families/requests", 10],
    ["post", `/families/${id}/handover`, 10],
    ["delete", "/account/consents/family_name_age", 10],
    ["post", `/families/${id}/link`, 30],
    ["delete", `/families/${id}/link`, 30],
    ["delete", `/families/requests/${id}`, 30],
    ["post", `/families/${id}/requests/${id}`, 30],
    ["delete", `/families/${id}/me`, 30],
    ["delete", `/families/${id}/people/${id}`, 30],
    ["post", `/families/handovers/${id}`, 30],
    ["delete", `/families/${id}/handover`, 30],
    ["delete", `/families/${id}`, 30],
    ["post", `/notices/${id}/seen`, 30],
  ] as const) {
    const statuses = [];
    for (let i = 0; i <= limit; i++) {
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- one of two names
      const res = await http[method](path).set("X-Forwarded-For", "192.0.2.91");
      statuses.push(res.status);
    }
    expect(statuses, path).toEqual([...Array(limit).fill(401), 429]);
  }
});

describe("the agreement to show a name and age", () => {
  it("is needed to create and to ask, in the newest version, and nothing is saved without", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { token } = await familyOf(ada);
    for (const [accept, status, error] of [
      [undefined, 400, "validation_error"],
      [{}, 400, "validation_error"],
      [{ ...ACCEPT, terms: LEGAL.terms.version }, 400, "validation_error"],
      [{ family_name_age: "2020-01-01" }, 409, "text_changed"],
    ] as const) {
      const create = await send(ben, "post", "/families", { name: "Mine", accept });
      const asked = await send(ben, "post", "/families/requests", { token, accept });
      for (const res of [create, asked]) {
        expect([res.status, res.body.error]).toEqual([status, error]);
      }
    }
    expect(await consentsOf(ben)).toEqual([]);
    expect(await events(ben)).toEqual([]);
    expect(await families(ben)).toEqual([]);
    expect(await owner.familyJoinRequest.count({ where: { userId: ben.userId } })).toBe(0);
  });

  it("is saved once, with the version, however often they create or ask", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { token } = await familyOf(ada);
    await askOk(ben, token);
    await newFamily(ben);
    expect(await consentsOf(ben)).toMatchObject([
      { version: ACCEPT.family_name_age, withdrawnAt: null },
    ]);
    const where = { targetUserId: ben.userId, eventType: "consent.accepted" };
    expect(await owner.auditEntry.findMany({ where })).toMatchObject([
      { metadata: { kind: "family_name_age", version: ACCEPT.family_name_age } },
    ]);
  });

  it("does not make two requests at once wait for each other", async () => {
    const ada = await person("Ada");
    const { id, token } = await familyOf(ada);
    for (let round = 0; round < 8; round++) {
      const ben = await person("Ben");
      const answers = await Promise.all([ask(ben, token), ask(ben, token), ask(ben, token)]);
      expect(answers.map((res) => res.status)).toEqual([200, 200, 200]);
      expect(new Set(answers.map((res) => res.body.requestId)).size).toBe(1);
      expect(await consentsOf(ben)).toHaveLength(1);
      expect((await events(ben)).sort()).toEqual(["consent.accepted", "family.join_requested"]);
      await answer(ada, id, answers[0]?.body.requestId as string).expect(204);
    }
  });

  it("is refused to someone whose account is not ready", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { token } = await familyOf(ada);
    await send(ben, "delete", "/account/consents/health_data").expect(204);
    const refused = { error: "account_not_ready", state: "consent_withdrawn" };
    await ask(ben, token).expect(403, refused);
    await send(ben, "post", "/families", { name: "Mine", accept: ACCEPT }).expect(403, refused);
    expect(await consentsOf(ben)).toEqual([]);
  });
});

describe("a request", () => {
  it("can be declined, and then needs a new link", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada);
    await answer(ada, id, await askOk(ben, token), false).expect(204);
    expect((await notices(ben)).notices.map((n) => n.kind)).toEqual(["not_accepted"]);
    await ask(ben, token).expect(409, { error: "request_declined" });
    await emails(1); // only the one to the creator
    await askOk(ben, await newLink(ada, id));
    expect(await events(ada)).toContain("family.request_declined");
  });

  it("can be taken back by whoever made it, and then not be approved", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada);
    const requestId = await askOk(ben, token);
    await send(ada, "delete", `/families/requests/${requestId}`).expect(404, NOT_FOUND);
    await send(ben, "delete", `/families/requests/${requestId}`).expect(204);
    await send(ben, "delete", `/families/requests/${requestId}`).expect(404, NOT_FOUND);
    expect(await events(ben)).toContain("family.join_cancelled");
    await answer(ada, id, requestId).expect(409, { error: "request_ended" });
    expect(await people(ada, id)).toEqual([]);
  });

  it("of a member says which family it is, and is none", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada, ben);
    for (const member of [ada, ben]) {
      expect((await ask(member, token).expect(200)).body).toEqual({
        state: "member",
        familyId: id,
      });
    }
    expect((await send(ada, "get", `/families/${id}/requests`).expect(200)).body).toEqual([]);
  });

  it("ends if the person can't join any more, and the creator does not learn why", async () => {
    const ada = await person("Ada");
    const { id, token } = await familyOf(ada);
    const byRoute = await person("Ben");
    const byState = await person("Cem");
    const inTen = await person("Dia");
    const requests = [];
    for (const who of [byRoute, byState, inTen]) requests.push(await askOk(who, token));
    await send(byRoute, "delete", "/account/consents/health_data").expect(204);
    // As after a new version of our terms, which ends no request by itself.
    await owner.consentRecord.deleteMany({ where: { userId: byState.userId, kind: "terms" } });
    for (let i = 0; i < FAMILY_LIMITS.familiesPerPerson; i++) await newFamily(inTen);
    await emails(3);

    for (const requestId of requests) {
      await answer(ada, id, requestId).expect(409, { error: "request_ended" });
      expect(await requestState(requestId)).toBe("ended");
      await answer(ada, id, requestId).expect(409, { error: "request_ended" });
    }
    expect(await people(ada, id)).toEqual([]);
    expect(await events(ada)).not.toContain("family.request_approved");
    await emails(3);
  });

  it("is only for the family in the address", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const [one, two] = [await familyOf(ada), await familyOf(ada)];
    const requestId = await askOk(ben, one.token);
    const unknown = await answer(ada, two.id, randomUUID()).expect(409);
    await answer(ada, two.id, requestId).expect(409, unknown.body);
    expect(await requestState(requestId)).toBe("waiting");
  });

  it("is refused when there is no room, with the reason that is theirs to know", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada);
    const waiting = await askOk(await person("Cem"), token);
    const extra = Array.from({ length: FAMILY_LIMITS.membersPerFamily - 1 }, () => ({
      id: randomUUID(),
      firstName: "Extra",
    }));
    await owner.user.createMany({ data: extra });
    await owner.familyMember.createMany({
      data: extra.map((u) => ({
        familyId: id,
        userId: u.id,
        state: "member",
        joinedAt: new Date(),
      })),
    });
    await ask(ben, token).expect(409, { error: "family_full" });
    expect(await consentsOf(ben)).toEqual([]);
    await answer(ada, id, waiting).expect(409, { error: "family_full" });
    expect(await requestState(waiting)).toBe("waiting");

    const other = await familyOf(ada);
    for (let i = 0; i < FAMILY_LIMITS.familiesPerPerson; i++) await newFamily(ben);
    await ask(ben, other.token).expect(409, { error: "too_many_families" });
    const more = { name: "One more", accept: ACCEPT };
    await send(ben, "post", "/families", more).expect(409, { error: "too_many_families" });
  });
});

describe("the emails", () => {
  it("reach a creator once a day for the same person and family, however often they ask", async () => {
    const [ada, ben, cem] = [await person("Ada"), await person("Ben"), await person("Cem")];
    const { token } = await familyOf(ada);
    const askAndCancel = async (who: Person, link = token) =>
      send(who, "delete", `/families/requests/${await askOk(who, link)}`).expect(204);
    for (let i = 0; i < 3; i++) await askAndCancel(ben);
    await emails(1);
    // Another person, and another family.
    await askAndCancel(cem);
    await askAndCancel(ben, (await familyOf(ada)).token);
    await emails(3);

    const age = async (ms: number) => {
      await owner.$executeRaw`
        UPDATE "AuditEntry" SET "createdAt" = "createdAt" - ${ms / 1000} * interval '1 second'
        WHERE "actorUserId" = ${ben.userId}`;
    };
    await age(DAY - 60_000);
    await askAndCancel(ben);
    await emails(3);
    // The day starts with the last email, not with the last request.
    await age(120_000);
    await askAndCancel(ben);
    await emails(4);
  });

  it("reach someone who was let in once a day for the same family", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada, ben);
    await emails(2);
    for (let i = 0; i < 2; i++) {
      await send(ben, "delete", `/families/${id}/me`).expect(204);
      await answer(ada, id, await askOk(ben, token)).expect(204);
    }
    await emails(2);
    await familyOf(ada, ben);
    await emails(4);
  });

  it("leave no trace in the log that people can read", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    await familyOf(ada, ben);
    for (const who of [ada, ben]) {
      const log = await send(who, "get", "/audit").expect(200);
      const entries = (log.body.items as { eventType: string; metadata: object }[]).filter((e) =>
        /^family\.(join_requested|request_approved)$/.test(e.eventType),
      );
      expect(entries.map((e) => e.metadata)).toEqual([{}]);
    }
  });

  it("are not sent when something fails after the address was read", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada);
    const audit = app.get(AuditService);
    const write = audit.write.bind(audit);
    const failOn = (type: string) =>
      vi.spyOn(audit, "write").mockImplementation(async (entry, tx) => {
        if (entry.eventType === type) throw new Error("synthetic");
        await write(entry, tx);
      });

    const asking = failOn("family.join_requested");
    await ask(ben, token).expect(500);
    asking.mockRestore();
    expect(await owner.familyJoinRequest.count({ where: { userId: ben.userId } })).toBe(0);
    expect(await consentsOf(ben)).toEqual([]);
    expect((await notices(ada)).unseen).toBe(0);
    await emails(0);

    const requestId = await askOk(ben, token);
    await emails(1);
    const approving = failOn("family.request_approved");
    await answer(ada, id, requestId).expect(500);
    approving.mockRestore();
    expect(await requestState(requestId)).toBe("waiting");
    expect(await people(ada, id)).toEqual([]);
    await emails(1);
    // The one that failed does not count.
    await answer(ada, id, requestId).expect(204);
    await emails(2);
  });

  it("change nothing when they can't be sent", async () => {
    ses.reply = "reject";
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id } = await familyOf(ada, ben);
    await emails(2);
    expect(await people(ada, id)).toHaveLength(1);
  });

  it("do not hold up the answer", async () => {
    const ada = await person("Ada");
    const { token } = await familyOf(ada);
    ses.reply = "hang";
    const start = performance.now();
    await askOk(await person("Ben"), token);
    expect(performance.now() - start).toBeLessThan(3000);
    await emails(1);
  });
});

describe("ending it", () => {
  it("leaves at once, and a creator hands over or closes the family first", async () => {
    const [ada, ben, cem] = [await person("Ada"), await person("Ben"), await person("Cem")];
    const { id } = await familyOf(ada, ben, cem);
    await send(cem, "delete", `/families/${id}/me`).expect(204);
    expect(await families(cem)).toEqual([]);
    expect(await people(ben, id)).toContainEqual({
      userId: cem.userId,
      ...shown(cem),
      age: null,
      state: "ended",
    });
    await send(cem, "delete", `/families/${id}/me`).expect(404, NOT_FOUND);
    expect(await events(cem)).toContain("family.left");

    const leave = () => send(ada, "delete", `/families/${id}/me`);
    await leave().expect(409, { error: "creator_must_hand_over" });
    const offer = () => send(ada, "post", `/families/${id}/handover`, { userId: ben.userId });
    const reply = (offerId: string | null | undefined, accept: boolean) =>
      send(ben, "post", `/families/handovers/${offerId}`, { accept });
    for (const userId of [ada.userId, cem.userId, randomUUID()]) {
      await send(ada, "post", `/families/${id}/handover`, { userId }).expect(404, NOT_FOUND);
    }
    await offer().expect(204);
    const [{ offerId } = { offerId: null }] = await families(ben);
    expect((await families(ada))[0]?.offerId).toBeNull();
    await reply(offerId, false).expect(204);
    await reply(offerId, true).expect(404, NOT_FOUND);
    await offer().expect(204);
    await reply((await families(ben))[0]?.offerId, true).expect(204);
    expect(await families(ben)).toMatchObject([{ isCreator: true, offerId: null }]);
    await leave().expect(204);

    // The last one closes it.
    await send(ben, "delete", `/families/${id}/me`).expect(204);
    expect((await owner.family.findUniqueOrThrow({ where: { id } })).state).toBe("closed");
    expect((await events(ada)).filter((type) => type.startsWith("family.handover"))).toEqual([
      "family.handover_offered",
      "family.handover_offered",
    ]);
    expect((await events(ben)).filter((type) => type.startsWith("family.handover"))).toEqual([
      "family.handover_declined",
      "family.handover_accepted",
    ]);
  });

  it("removes a member, replaces the link, and logs who was removed nowhere", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada, ben);
    const remove = () => send(ada, "delete", `/families/${id}/people/${ben.userId}`);
    await remove().expect(204);
    expect(await families(ben)).toEqual([]);
    await ask(ben, token).expect(404, NOT_WORKING);
    const link = await send(ada, "get", `/families/${id}/link`).expect(200);
    expect(tokenOf(link)).not.toBe(token);
    await preview(tokenOf(link)).expect(200);
    await remove().expect(404, NOT_FOUND);

    const log = await owner.auditEntry.findMany({ where: { targetUserId: ada.userId } });
    expect(log.map((entry) => entry.eventType)).toContain("family.member_removed");
    expect(JSON.stringify(log)).not.toContain(ben.userId);
  });

  it("removes a member also if the link can't be read any more", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id, token } = await familyOf(ada, ben);
    await owner.familyLink.updateMany({ where: { familyId: id }, data: { tokenEncrypted: "?" } });
    await send(ada, "delete", `/families/${id}/people/${ben.userId}`).expect(204);
    expect(await families(ben)).toEqual([]);
    const link = await send(ada, "get", `/families/${id}/link`).expect(200);
    expect(tokenOf(link)).not.toBe(token);
  });

  it("makes no new link on removing someone if there was none", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id } = await familyOf(ada, ben);
    await send(ada, "delete", `/families/${id}/link`).expect(204);
    await send(ada, "delete", `/families/${id}/people/${ben.userId}`).expect(204);
    await send(ada, "get", `/families/${id}/link`).expect(404, NOT_FOUND);
  });

  it("closes a family for everyone, and tells them", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id } = await familyOf(ada, ben);
    await send(ada, "delete", `/families/${id}`).expect(204);
    expect(await families(ada)).toEqual([]);
    expect(await families(ben)).toEqual([]);
    expect((await notices(ben)).notices.map((n) => n.kind)).toContain("family_closed");
    expect(await events(ada)).toContain("family.closed");
  });

  it("logs a grant that ended once for each of the two", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { id } = await familyOf(ada, ben);
    const consent = { preset: "emergency", consentTermsVersion: "test", state: "active" };
    await owner.consentGrant.create({
      data: { ...consent, grantorUserId: ada.userId, recipientUserId: ben.userId },
    });
    await send(ben, "delete", `/families/${id}/me`).expect(204);
    for (const who of [ada, ben]) {
      expect((await events(who)).filter((type) => type === "consent.revoked")).toHaveLength(1);
    }
  });
});

describe("leaving all families", () => {
  const withdraw = (me: Person, kind: string) => send(me, "delete", `/account/consents/${kind}`);

  it.each<[string, (me: Person) => Promise<unknown>]>([
    [
      "withdrawing the agreement to show a name and age",
      (me) => withdraw(me, "family_name_age").expect(204),
    ],
    [
      "withdrawing the agreement about health data",
      (me) => withdraw(me, "health_data").expect(204),
    ],
    [
      "being restricted",
      async (me) => {
        await owner.consentRecord.deleteMany({ where: { userId: me.userId, kind: "terms" } });
        // From before we asked for a country. An adult who was let in can't restrict their own
        // account with a wrong birth date: see teen-accounts.test.ts.
        await owner.user.update({ where: { id: me.userId }, data: { country: null } });
        const young = { ...DETAILS, firstName: undefined, dateOfBirth: "2015-08-09" };
        await send(me, "post", "/account/setup", young).expect(403, { error: "adults_only" });
      },
    ],
  ])("happens on %s", async (_, act) => {
    const [ada, ben, cem] = [await person("Ada"), await person("Ben"), await person("Cem")];
    const mine = await familyOf(ada, ben, cem);
    const alone = await familyOf(ada);
    const theirs = await familyOf(ben);
    const requestId = await askOk(ada, theirs.token);
    await act(ada);

    const member = { familyId_userId: { familyId: mine.id, userId: ada.userId } };
    expect((await owner.familyMember.findUniqueOrThrow({ where: member })).state).toBe("ended");
    // Ben has been there longest.
    expect(await families(ben)).toContainEqual(
      expect.objectContaining({ id: mine.id, isCreator: true }),
    );
    expect((await notices(ben)).notices.map((n) => n.kind)).toContain("now_creator");
    expect((await owner.family.findUniqueOrThrow({ where: { id: alone.id } })).state).toBe(
      "closed",
    );
    expect(await requestState(requestId)).toBe("ended");
  });

  it("keeps the account open when only the name and age are withdrawn, and can be undone", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    const { token } = await familyOf(ada);
    await askOk(ben, token);
    for (let i = 0; i < 2; i++) await withdraw(ben, "family_name_age").expect(204);
    await send(ben, "get", "/health/conditions").expect(200);
    const where = { targetUserId: ben.userId, eventType: "consent.withdrawn" };
    expect(await owner.auditEntry.findMany({ where })).toMatchObject([
      { metadata: { kind: "family_name_age", version: ACCEPT.family_name_age } },
    ]);
    await askOk(ben, token);
    expect((await consentsOf(ben)).filter((c) => c.withdrawnAt === null)).toHaveLength(1);
  });

  it.each(["health_data", "family_name_age"])(
    "leaves nothing behind when %s is withdrawn while asking or being approved",
    async (kind) => {
      const ada = await person("Ada");
      const { id, token } = await familyOf(ada);
      const open = async (who: Person) => ({
        agreed: (await consentsOf(who)).some((c) => c.withdrawnAt === null),
        member: await owner.familyMember.count({ where: { userId: who.userId, state: "member" } }),
        waiting: await owner.familyJoinRequest.count({
          where: { userId: who.userId, state: "waiting" },
        }),
      });
      for (let round = 0; round < 8; round++) {
        const [ben, cem] = [await person("Ben"), await person("Cem")];
        const [asked, withdrawn] = await Promise.all([ask(ben, token), withdraw(ben, kind)]);
        expect(withdrawn.status).toBe(204);
        expect([200, 403]).toContain(asked.status);
        const after = await open(ben);
        // Asking after withdrawing the family text agrees to it again. Then both are there.
        if (kind === "health_data") expect(after).toMatchObject({ member: 0, waiting: 0 });
        else
          expect(after).toEqual({ agreed: after.waiting === 1, member: 0, waiting: after.waiting });

        const requestId = await askOk(cem, token);
        const [approved, left] = await Promise.all([
          answer(ada, id, requestId),
          withdraw(cem, kind),
        ]);
        expect(left.status).toBe(204);
        expect([204, 409]).toContain(approved.status);
        expect(await open(cem)).toMatchObject({ member: 0, waiting: 0 });
      }
    },
  );

  it("works for an account that is not ready", async () => {
    const [ada, ben] = [await person("Ada"), await person("Ben")];
    await familyOf(ada, ben);
    await owner.consentRecord.deleteMany({ where: { userId: ben.userId, kind: "terms" } });
    await withdraw(ben, "family_name_age").expect(204);
    expect(await owner.familyMember.count({ where: { userId: ben.userId, state: "member" } })).toBe(
      0,
    );
  });
});

it("answers about a family that is not yours as about one that does not exist", async () => {
  const [ada, ben, eve] = [await person("Ada"), await person("Ben"), await person("Eve")];
  const { id, token } = await familyOf(ada, ben);
  const requestId = await askOk(await person("Cem"), token);
  const forCreator = (family: string): [Method, string, object?][] => [
    ["post", `/families/${family}/link`],
    ["get", `/families/${family}/link`],
    ["delete", `/families/${family}/link`],
    ["get", `/families/${family}/requests`],
    ["post", `/families/${family}/requests/${requestId}`, { approve: true }],
    ["delete", `/families/${family}/people/${ada.userId}`],
    ["post", `/families/${family}/handover`, { userId: ada.userId }],
    ["delete", `/families/${family}/handover`],
    ["delete", `/families/${family}`],
  ];
  const forMember = (family: string): [Method, string, object?][] => [
    ["get", `/families/${family}/people`],
    ["delete", `/families/${family}/me`],
  ];
  const nowhere = randomUUID();
  for (const [who, calls] of [
    [eve, [...forCreator(id), ...forMember(id), ...forCreator(nowhere), ...forMember(nowhere)]],
    [ben, forCreator(id)],
  ] as const) {
    for (const [method, path, body] of calls) {
      const res = await send(who, method, path, body);
      expect([res.status, res.body], `${method} ${path}`).toEqual([404, NOT_FOUND]);
    }
  }
  expect(await requestState(requestId)).toBe("waiting");
  expect(await people(ben, id)).toHaveLength(1);
});

it("counts the notices that a person has not seen", async () => {
  const [ada, ben] = [await person("Ada"), await person("Ben")];
  const { id } = await familyOf(ada, ben);
  const before = await notices(ben);
  expect(before).toEqual({
    unseen: 1,
    notices: [
      {
        id: expect.any(String),
        kind: "joined",
        familyId: id,
        createdAt: expect.any(String),
        seenAt: null,
      },
    ],
  });
  const seen = `/notices/${before.notices[0]?.id}/seen`;
  await send(ada, "post", seen).expect(404, NOT_FOUND);
  expect((await notices(ben)).unseen).toBe(1);
  await send(ben, "post", seen).expect(204);
  const after = await notices(ben);
  expect(after).toMatchObject({ unseen: 0, notices: [{ seenAt: expect.any(String) }] });
  await send(ben, "post", seen).expect(204);
  expect(await notices(ben)).toEqual(after);
});
