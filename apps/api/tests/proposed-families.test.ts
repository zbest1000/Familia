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
import { proposeFamily, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type Person = Awaited<ReturnType<typeof createUser>>;
type Method = "get" | "post" | "delete";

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
  it("is listed for whoever wrote it, names nobody and can be deleted", async () => {
    const cem = await person("Cem");
    const about = { userId: ada.userId, relatedUserId: cem.userId };
    const { id } = await owner.familyRelationship.create({
      data: { ...about, type: "sibling", biologicalLink: false },
    });
    const res = await send(ada, "get", "/family/notes").expect(200);
    expect(res.body).toEqual([
      { id, type: "sibling", biologicalLink: false, createdAt: expect.any(String) },
    ]);
    expect(await get(cem, "/family/notes")).toEqual([]);

    await send(cem, "delete", `/family/notes/${id}`).expect(404, NOT_FOUND);
    await send(ada, "delete", `/family/notes/${id}`).expect(204);
    await send(ada, "delete", `/family/notes/${id}`).expect(404, NOT_FOUND);
    expect(await get(ada, "/family/notes")).toEqual([]);
    expect(await did(ada)).toEqual(["family.note_deleted"]);
    expect((await get(cem, "/audit")).items).toEqual([]);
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
  // Nor a function in the database, nor the app's role.
  const functions = await owner.$queryRaw<object[]>`
    SELECT proname FROM pg_proc
    WHERE pronamespace = 'app'::regnamespace AND prosrc ILIKE '%FamilyInvite%'`;
  expect(functions).toEqual([]);
  const [app] = await owner.$queryRaw<{ any: boolean }[]>`
    SELECT has_table_privilege('familia_app', '"FamilyInvite"', 'SELECT, INSERT, UPDATE, DELETE')
      AS any`;
  expect(app).toEqual({ any: false });
});
