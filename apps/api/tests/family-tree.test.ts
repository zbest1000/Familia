// The tree of one family, as one of its members sees it, over HTTP.

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { familyApi, type Person, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";

const NOT_FOUND = { error: "not_found" };

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;

beforeAll(async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  db = await createTestDb();
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  delete process.env.TRUSTED_PROXY_HOPS;
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const api = familyApi(
  () => app,
  () => db,
  () => owner,
);

const say = (me: Person, them: Person, answer: object) =>
  api.send(me, "put", `/families/people/${them.userId}/relationship`, answer).expect(204);
const treeOf = async (me: Person, family: string) =>
  (await api.get(me, `/families/${family}/tree`)) as Record<string, unknown>[];
const seenBy = async (me: Person, family: string) =>
  (await treeOf(me, family)).map(({ firstName, mine, theirs }) => [firstName, mine, theirs]);

/** Four people in a family, in which Ada is the creator. */
async function four() {
  const [ada, ben, cem, dia] = (await api.people("Ada", "Ben", "Cem", "Dia")) as [
    Person,
    Person,
    Person,
    Person,
  ];
  const family = await shareFamily(owner, ...[ada, ben, cem, dia].map((p) => p.userId));
  // One after the other, as that is their order.
  for (const [i, { userId }] of [ada, ben, cem, dia].entries()) {
    const joinedAt = new Date(Date.now() - (90 - i) * 86_400_000);
    await owner.familyMember.updateMany({ where: { userId }, data: { joinedAt } });
  }
  return { ada, ben, cem, dia, family };
}

describe("the family tree", () => {
  it("has names, ages and what each one and I said about each other, and nothing else", async () => {
    const { ada, ben, cem, family } = await four();
    await say(ada, ben, { type: "child", biologicalLink: true });
    await say(cem, ada, { type: "aunt_uncle", biologicalLink: false });
    await api.send(ada, "put", `/families/people/${ben.userId}/mute`, { muted: true }).expect(204);
    const tree = await treeOf(ada, family);
    expect(tree).toEqual([
      {
        userId: ben.userId,
        firstName: "Ben",
        lastName: tree[0]?.lastName,
        age: expect.any(Number),
        mine: "child",
        theirs: null,
        suggested: null,
      },
      expect.objectContaining({
        firstName: "Cem",
        mine: null,
        theirs: "aunt_uncle",
        suggested: "niece_nephew",
      }),
      expect.objectContaining({ firstName: "Dia", mine: null, theirs: null, suggested: null }),
    ]);
  });

  it("never shows someone what two others said about each other", async () => {
    const { ada, ben, cem, dia, family } = await four();
    const before = await api.send(dia, "get", `/families/${family}/tree`).expect(200);
    await say(ada, ben, { type: "partner" });
    await say(ben, ada, { type: "not_sure" });
    await say(ben, cem, { type: "adopted_child" });
    const after = await api.send(dia, "get", `/families/${family}/tree`).expect(200);
    expect(after.text).toBe(before.text);
  });

  it("doesn't tell someone that the other would rather not say, or muted them", async () => {
    const { ada, ben, family } = await four();
    const before = await api.send(ada, "get", `/families/${family}/tree`).expect(200);
    await say(ben, ada, { type: "not_said" });
    await api.send(ben, "put", `/families/people/${ada.userId}/mute`, { muted: true }).expect(204);
    const after = await api.send(ada, "get", `/families/${family}/tree`).expect(200);
    expect(after.text).toBe(before.text);
    // Ben sees his own answer.
    expect((await seenBy(ben, family))[0]).toEqual(["Ada", "not_said", null]);
  });

  it("has nobody with a block between us, also if one of us manages the family", async () => {
    const { ada, ben, cem, family } = await four();
    await say(ada, ben, { type: "sibling" });
    await say(ben, cem, { type: "cousin" });
    await api.block(ben, ada);
    await api.block(cem, ben);
    expect(await seenBy(ada, family)).toEqual([
      ["Cem", null, null],
      ["Dia", null, null],
    ]);
    expect(await seenBy(ben, family)).toEqual([["Dia", null, null]]);
    expect((await seenBy(cem, family)).map(([name]) => name)).toEqual(["Ada", "Dia"]);
  });

  it("has nobody who left, and only the people of this family", async () => {
    const { ada, ben, family } = await four();
    const [eve] = (await api.people("Eve")) as [Person];
    const other = await shareFamily(owner, ada.userId, eve.userId);
    await api.leave(ben, family);
    expect((await seenBy(ada, family)).map(([name]) => name)).toEqual(["Cem", "Dia"]);
    expect((await seenBy(ada, other)).map(([name]) => name)).toEqual(["Eve"]);
  });

  it("is empty for someone alone in a family", async () => {
    const [ada] = (await api.people("Ada")) as [Person];
    expect(await treeOf(ada, await shareFamily(owner, ada.userId))).toEqual([]);
  });

  it("is not there for anyone else, signed in or not", async () => {
    const { ben, family } = await four();
    const [eve] = (await api.people("Eve")) as [Person];
    const path = `/families/${family}/tree`;
    const refused = await api.send(eve, "get", path).expect(404, NOT_FOUND);
    const unknown = `/families/${eve.userId}/tree`;
    expect((await api.send(eve, "get", unknown).expect(404)).text).toBe(refused.text);
    await api.send(eve, "get", "/families/1/tree").expect(400);
    await request(app.getHttpServer()).get(path).expect(401);
    await api.leave(ben, family);
    await api.send(ben, "get", path).expect(404, NOT_FOUND);
  });
});
