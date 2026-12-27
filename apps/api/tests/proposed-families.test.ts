// Two people whom an invite once connected, over HTTP: they are asked to be a family of two.
// What the functions in the database allow is tested in invariants/families.test.ts, and how
// old data becomes such a family in family-migration.test.ts.

import { randomInt, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { LEGAL } from "@familia/copy";
import { FAMILY_LIMITS } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { comparable, proposeFamily, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type Person = Awaited<ReturnType<typeof createUser>>;
type Method = "get" | "post" | "put" | "delete";

const ACCEPT = { family_name_age: LEGAL.family_name_age.version };
const NOT_FOUND = { error: "not_found" };

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;

beforeAll(async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  delete process.env.TRUSTED_PROXY_HOPS;
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

let ada: Person;
let ben: Person;
let family: string;

beforeEach(async () => {
  // No jobs: another worker on this Redis server must not pick them up.
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
  [ada, ben] = [await person("Ada"), await person("Ben")];
  family = await proposeFamily(owner, ada.userId, ben.userId);
  await owner.familyRelationship.createMany({
    data: [
      { userId: ada.userId, relatedUserId: ben.userId, type: "parent", biologicalLink: true },
      { userId: ben.userId, relatedUserId: ada.userId, type: "child" },
    ],
  });
});

async function person(firstName: string): Promise<Person> {
  const user = await createUser(db, `${randomUUID()}@example.com`);
  await owner.user.update({ where: { id: user.userId }, data: { firstName, lastName: "Zebra" } });
  return user;
}

/** From a new address each time, so that no rate limit applies. */
const send = (me: Person, method: Method, path: string, body?: object) =>
  request(app.getHttpServer())
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
    [method](path)
    .set("X-Forwarded-For", `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
    .set("Authorization", `Bearer ${me.bearer}`)
    .send(body);

const get = async (me: Person, path: string) => (await send(me, "get", path).expect(200)).body;
const proposed = (me: Person) => get(me, "/families/proposed");
const agree = (me: Person, id = family, accept: object = ACCEPT) =>
  send(me, "post", `/families/proposed/${id}/agree`, { accept });
const decline = (me: Person, id = family) => send(me, "delete", `/families/proposed/${id}`);
const alert = (me: Person, them: Person) =>
  send(me, "post", "/family/alerts", {
    type: "emergency",
    topic: "Test",
    recipientUserIds: [them.userId],
  });
const nameAndAge = ({ userId }: Person) =>
  owner.consentRecord.findMany({ where: { userId, kind: "family_name_age" } });
const did = async (me: Person) =>
  (await get(me, "/audit?scope=by_me")).items.map((e: { eventType: string }) => e.eventType);

describe("two people whom an invite connected", () => {
  it("see each other's name only, and are not connected yet", async () => {
    const res = await send(ada, "get", "/families/proposed").expect(200);
    expect(res.body).toEqual([
      {
        id: family,
        name: "Family",
        userId: ben.userId,
        firstName: "Ben",
        lastName: "Zebra",
        iAgreed: false,
      },
    ]);
    expect(await get(ada, "/families")).toEqual([]);
    expect(await get(ada, "/family/relationships")).toEqual([]);
    expect(await get(ada, "/family/notes")).toEqual([]);
    await send(ada, "get", `/families/${family}/people`).expect(404, NOT_FOUND);
    await send(ada, "get", `/families/people/${ben.userId}`).expect(404, NOT_FOUND);
    await alert(ada, ben).expect(403);
  });

  it("are a family once both agree, with ages, alerts and what they said before", async () => {
    await agree(ben).expect(200, { state: "waiting" });
    await alert(ben, ada).expect(403);
    // The other one can't tell that he agreed.
    expect(await proposed(ada)).toMatchObject([{ iAgreed: false }]);
    expect(await proposed(ben)).toMatchObject([{ iAgreed: true }]);
    await agree(ada).expect(200, { state: "open" });

    for (const [me, them] of [
      [ada, ben],
      [ben, ada],
    ] as const) {
      expect(await proposed(me)).toEqual([]);
      expect(await get(me, "/families")).toMatchObject([
        { id: family, name: "Family", isCreator: me === ada, creatorFirstName: "Ada" },
      ]);
      expect(await get(me, `/families/${family}/people`)).toMatchObject([
        { userId: them.userId, age: expect.any(Number), state: "member" },
      ]);
      await alert(me, them).expect(201);
      expect(await nameAndAge(me)).toMatchObject([
        { version: ACCEPT.family_name_age, withdrawnAt: null },
      ]);
    }
    expect(await get(ada, "/family/relationships")).toMatchObject([
      { type: "parent", biologicalLink: true, relatedUser: { id: ben.userId, firstName: "Ben" } },
    ]);
  });

  it("agree to the text as it is now, or nothing is saved", async () => {
    await agree(ada, family, { family_name_age: "2020-01-01" }).expect(409, {
      error: "text_changed",
    });
    await agree(ada, family, {}).expect(400);
    expect(await nameAndAge(ada)).toEqual([]);
    expect(await proposed(ada)).toMatchObject([{ iAgreed: false }]);
  });

  it("can't agree to an eleventh family, and nothing is saved", async () => {
    for (let i = 0; i < FAMILY_LIMITS.familiesPerPerson; i++) await shareFamily(owner, ada.userId);
    await agree(ada).expect(409, { error: "too_many_families" });
    expect(await nameAndAge(ada)).toEqual([]);
    expect(await did(ada)).toEqual([]);
  });

  it("are told that it has just opened, whatever they press then", async () => {
    await agree(ada).expect(200);
    await agree(ben).expect(200, { state: "open" });
    for (const me of [ada, ben]) {
      await agree(me).expect(409, { error: "already_open" });
      await decline(me).expect(409, { error: "already_open" });
      expect(await get(me, "/families")).toHaveLength(1);
    }
    // Nobody else learns that.
    const cem = await person("Cem");
    await decline(cem).expect(404, NOT_FOUND);
    await agree(cem).expect(404, NOT_FOUND);
  });

  it("can decline, and the other one finds nothing any more", async () => {
    const grant = { preset: "emergency", consentTermsVersion: "test", state: "active" };
    await owner.consentGrant.create({
      data: { ...grant, grantorUserId: ada.userId, recipientUserId: ben.userId },
    });
    await agree(ada).expect(200);
    await decline(ben).expect(204);
    for (const me of [ada, ben]) {
      expect(await proposed(me)).toEqual([]);
      expect(await get(me, "/family/notes")).toEqual([]);
      await agree(me).expect(404, NOT_FOUND);
      await decline(me).expect(404, NOT_FOUND);
    }
    expect(await get(ada, "/notices")).toMatchObject({ notices: [] });
    expect(await get(ada, "/family/grants")).toMatchObject([{ state: "revoked" }]);
    expect(await owner.familyRelationship.count({ where: { userId: ada.userId } })).toBe(0);
  });

  it.each(["health_data", "family_name_age"])(
    "are no longer asked when one withdraws the agreement about %s",
    async (kind) => {
      await agree(ada).expect(200);
      await send(ada, "delete", `/account/consents/${kind}`).expect(204);
      expect(await proposed(ben)).toEqual([]);
      await agree(ben).expect(404, NOT_FOUND);
      expect(await owner.familyRelationship.count({ where: { userId: ben.userId } })).toBe(0);
    },
  );

  it("can block each other, which ends it too", async () => {
    await send(ada, "post", "/blocks", { userId: ben.userId }).expect(204);
    expect(await get(ada, "/blocks")).toMatchObject([{ firstName: "Ben", lastName: "Zebra" }]);
    expect(await proposed(ada)).toEqual([]);
    expect(await proposed(ben)).toEqual([]);
    await agree(ben).expect(404, NOT_FOUND);
    expect(await get(ben, "/blocks")).toEqual([]);
  });

  it("find in their own log what they did, and nobody's name or what the other one did", async () => {
    await agree(ada).expect(200);
    await decline(ben).expect(204);
    expect(await did(ada)).toEqual(["family.proposal_agreed", "consent.accepted"]);
    expect(await did(ben)).toEqual(["family.proposal_declined"]);
    for (const [me, them] of [
      [ada, ben],
      [ben, ada],
    ] as const) {
      const log = await send(me, "get", "/audit").expect(200);
      expect(log.body.items).toHaveLength(me === ada ? 2 : 1);
      expect(log.text).not.toMatch(/Ada|Ben|Zebra/);
      expect(log.text).not.toContain(them.userId);
    }
  });
});

describe("a private note", () => {
  /** What Gus once said about Hal, who never said anything. */
  async function noted() {
    const [gus, hal] = [await person("Gus"), await person("Hal")];
    const id = randomUUID();
    const said = { type: "care_recipient", biologicalLink: true, createdAt: new Date() };
    const note = { ...said, doNotAlert: true, notes: "Zebra-note" };
    await owner.privateNote.create({
      data: { id, userId: gus.userId, relatedUserId: hal.userId, ...note },
    });
    const kept = [{ id, ...said, createdAt: said.createdAt.toISOString() }];
    return { gus, hal, id, kept };
  }

  /** All that someone gets about another person and their families. */
  async function allFor(me: Person, them: Person) {
    const answers = [];
    for (const path of [
      ...["/families", "/families/proposed", "/families/requests/mine", "/notices", "/blocks"],
      ...["/family/relationships", "/family/notes", "/family/alerts", "/family/alerts/inbox"],
      ...["/family/alerts/unread"],
      ...["/family/grants", "/audit?limit=200", `/families/people/${them.userId}`],
    ]) {
      const { status, text } = await send(me, "get", path);
      answers.push([comparable(path), status, comparable(text)]);
    }
    return answers;
  }

  it("is listed for whoever wrote it, names nobody and can be deleted", async () => {
    const { gus, hal, id, kept } = await noted();
    const res = await send(gus, "get", "/family/notes").expect(200);
    expect(res.body).toEqual(kept);
    expect(res.text).not.toMatch(/Hal|Zebra/);
    expect(res.text).not.toContain(hal.userId);
    expect(await get(hal, "/family/notes")).toEqual([]);

    await send(hal, "delete", `/family/notes/${id}`).expect(404, NOT_FOUND);
    await send(gus, "delete", `/family/notes/${id}`).expect(204);
    await send(gus, "delete", `/family/notes/${id}`).expect(404, NOT_FOUND);
    expect(await get(gus, "/family/notes")).toEqual([]);
    expect(await did(gus)).toEqual(["family.note_deleted"]);
    expect((await get(hal, "/audit")).items).toEqual([]);
  });

  /** Everything that the two can do with a family, and what each gets after each step. */
  async function together(withNote: boolean) {
    const { gus, hal, id, kept } = await noted();
    if (!withNote) await owner.privateNote.delete({ where: { id } });
    const made = await send(gus, "post", "/families", { name: "Zed", accept: ACCEPT }).expect(201);
    const at = `/families/${made.body.id}`;
    const link = await send(gus, "post", `${at}/link`).expect(201);
    const token = String(link.body.url).split("#")[1];
    const joins = async () => {
      const asked = await send(hal, "post", "/families/requests", { token, accept: ACCEPT });
      expect(asked.status).toBe(200);
      const { requestId } = asked.body;
      await send(gus, "post", `${at}/requests/${requestId}`, { approve: true }).expect(204);
    };
    const says = (me: Person, them: Person, type: string | null) =>
      send(me, "put", `/families/people/${them.userId}/relationship`, {
        type,
        ...(type && { biologicalLink: true }),
      }).expect(204);
    const risk = (me: Person, them: Person) =>
      send(me, "post", "/family/alerts", {
        type: "hereditary_risk",
        topic: "Test",
        recipientUserIds: [them.userId],
      }).expect(201);
    const steps: [string, () => unknown][] = [
      ["before", () => null],
      ["Hal joins", joins],
      ["Hal answers", () => says(hal, gus, "parent")],
      // Not muted, and not by blood: Gus has said neither to anyone but himself.
      ["Hal sends an alert", () => risk(hal, gus)],
      ["Gus sends one", () => risk(gus, hal)],
      ["Gus answers", () => says(gus, hal, "sibling")],
      ["Gus takes it back", () => says(gus, hal, null)],
      ["Hal leaves", () => send(hal, "delete", `${at}/me`).expect(204)],
      ["Hal joins again", joins],
      ["Hal blocks Gus", () => send(hal, "post", "/blocks", { userId: gus.userId }).expect(204)],
      ["Hal undoes it", () => send(hal, "delete", `/blocks/${gus.userId}`).expect(204)],
      ["Gus blocks Hal", () => send(gus, "post", "/blocks", { userId: hal.userId }).expect(204)],
      ["Gus closes it", () => send(gus, "delete", at).expect(204)],
    ];
    const seen: Record<string, unknown> = {};
    for (const [name, step] of steps) {
      await step();
      const mine = await allFor(gus, hal);
      seen[name] = {
        hal: await allFor(hal, gus),
        gus: mine.filter(([p]) => p !== "/family/notes"),
      };
      expect(await get(gus, "/family/notes"), name).toEqual(withNote ? kept : []);
    }
    // Neither what he says later nor withdrawing or deleting the account changes it.
    await send(hal, "delete", "/account/consents/health_data").expect(204);
    await owner.user.delete({ where: { id: hal.userId } });
    expect(await get(gus, "/family/notes")).toEqual(withNote ? kept : []);
    return seen;
  }

  it("stays, and changes nothing for either, whatever the two do in a family", async () => {
    const [with_, without] = [await together(true), await together(false)];
    expect(with_).toEqual(without);
    expect(JSON.stringify(with_)).not.toContain("care_recipient");
    expect(JSON.stringify(with_["Hal answers"])).toContain("parent");
  });
});

// The table stays until a later release drops it, for going back. Until then nobody uses it.
it("nothing reads or writes the old invites, except the migrations", async () => {
  const root = join(__dirname, "../../..");
  const found: string[] = [];
  let read = 0;
  for (const place of ["apps", "packages"]) {
    for (const name of await readdir(join(root, place))) {
      const src = join(root, place, name, "src");
      const files = await readdir(src, { recursive: true }).catch(() => []);
      for (const file of files.filter((f) => /\.(m?[jt]sx?|py|sql)$/.test(f))) {
        read++;
        if (/family_?invite/i.test(await readFile(join(src, file), "utf8"))) {
          found.push(join(place, name, "src", file));
        }
      }
    }
  }
  expect(read).toBeGreaterThan(200);
  expect(found).toEqual([]);
  // Nor a function in the database, nor the app's role. Except to delete an account, for as long
  // as the table has rows about people. Take that out when the table is dropped.
  const functions = await owner.$queryRaw<object[]>`
    SELECT proname FROM pg_proc
    WHERE pronamespace = 'app'::regnamespace AND prosrc ILIKE '%FamilyInvite%'`;
  expect(functions).toEqual([{ proname: "delete_account" }]);
  const [app] = await owner.$queryRaw<{ any: boolean }[]>`
    SELECT has_table_privilege('familia_app', '"FamilyInvite"', 'SELECT, INSERT, UPDATE, DELETE')
      AS any`;
  expect(app).toEqual({ any: false });
});
