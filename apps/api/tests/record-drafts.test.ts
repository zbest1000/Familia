// New records with the ID of their draft. A form sends the same ID until it hears that the
// record is saved, so that a lost answer can't become a second copy.

import { randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, KINDS, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  // Otherwise supertest closes it after each request, also while others are under way.
  await app.listen(0);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

describe.each(KINDS)("a new $kind with the ID of its draft", ({ path, kind, name, least }) => {
  const person = (label: string) => createUser(db, `${label}-${kind}@example.com`);
  const draft = (fields: object = {}) => ({
    ...least,
    [name]: "Before",
    notes: "First",
    draftId: randomUUID(),
    ...fields,
  });
  const add = (user: TestUser, body: object) =>
    send(user, "post", path, body).then(({ status, body: saved }) => ({ status, saved }));
  const all = (user: TestUser) => send(user, "get", path).then(({ body }) => body as unknown[]);
  const changes = async (user: TestUser) => {
    const entries = await owner.auditEntry.findMany({
      where: { actorUserId: user.userId, eventType: { startsWith: "record." } },
      select: { eventType: true, metadata: true },
      orderBy: { createdAt: "asc" },
    });
    return entries.filter(({ eventType }) => eventType !== "record.viewed");
  };

  it("is saved once, however often it is sent", async () => {
    const me = await person("repeats");
    const sent = draft();
    const first = await add(me, sent);
    expect(first.status).toBe(201);
    expect(first.saved).not.toHaveProperty("draftId");
    for (const draftId of [sent.draftId, sent.draftId.toUpperCase()]) {
      expect(await add(me, { ...sent, draftId })).toEqual(first);
    }
    expect(await all(me)).toEqual([first.saved]);
    const one = await send(me, "get", `${path}/${first.saved.id}`).expect(200);
    expect(one.body).not.toHaveProperty("draftId");
    expect(await changes(me)).toEqual([{ eventType: "record.created", metadata: { kind } }]);
  });

  it("is saved once when both arrive at the same moment", async () => {
    const me = await person("at-once");
    for (let round = 1; round <= 3; round++) {
      const sent = draft();
      const answers = await Promise.all([1, 2, 3, 4].map(() => add(me, sent)));
      expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
      expect(new Set(answers.map(({ saved }) => saved.id)).size).toBe(1);
      expect(await all(me)).toHaveLength(round);
      expect(await changes(me)).toHaveLength(round);
    }
  });

  it("has what the form says now if that changed before it was sent again", async () => {
    const me = await person("corrected");
    const sent = draft({ sensitivity: "standard" });
    const first = await add(me, sent);
    for (const text of ["After", "Later"]) {
      const { notes: _, ...rest } = { ...sent, [name]: text, sensitivity: "sensitive" };
      const { status, saved } = await add(me, rest);
      expect(status).toBe(201);
      expect(saved).toMatchObject({
        id: first.saved.id,
        [name]: text,
        notes: null,
        sensitivity: "sensitive",
      });
      expect(await all(me)).toEqual([saved]);
    }
    const [created, ...updated] = await changes(me);
    expect(created).toEqual({ eventType: "record.created", metadata: { kind } });
    expect(updated.map(({ eventType }) => eventType)).toEqual(["record.updated", "record.updated"]);
    // The names of the fields, and never what they say.
    expect(JSON.stringify(updated)).not.toMatch(/Before|After|Later|First/);
  });

  it("doesn't undo what was changed on the record's own page since", async () => {
    const me = await person("edited");
    const sent = draft();
    const { saved } = await add(me, sent);
    const one = `${path}/${saved.id}`;
    const edited = await send(me, "patch", one, { notes: "Corrected" }).expect(200);
    for (const again of [sent, { ...sent, notes: "Third" }]) {
      const answer = await add(me, again);
      expect(answer).toEqual({ status: 409, saved: { error: "changed_since" } });
    }
    // Also not if it says the same as now.
    expect((await add(me, { ...sent, notes: "Corrected" })).status).toBe(201);
    expect(await all(me)).toEqual([edited.body]);
  });

  it("can be added again after it was removed", async () => {
    const me = await person("removed");
    const sent = draft();
    const { saved } = await add(me, sent);
    await send(me, "delete", `${path}/${saved.id}${FOR_GOOD}`).expect(200);
    const again = await add(me, sent);
    expect(again.status).toBe(201);
    expect(again.saved.id).not.toBe(saved.id);
  });

  it("neither blocks nor shows anything with the ID of someone else", async () => {
    const [me, other] = [await person("mine"), await person("other")];
    const sent = draft();
    const theirs = await add(other, { ...sent, notes: "Private" });
    const mine = await add(me, sent);
    expect(mine.status).toBe(201);
    expect(mine.saved.id).not.toBe(theirs.saved.id);
    expect(JSON.stringify(mine)).not.toContain("Private");
    expect(await all(other)).toEqual([theirs.saved]);
    expect(await all(me)).toEqual([mine.saved]);
  });

  it("can be left out, must be a real ID, and is not for changes", async () => {
    const me = await person("without");
    const { draftId, ...rest } = draft();
    for (let i = 0; i < 2; i++) expect((await add(me, rest)).status).toBe(201);
    expect(await all(me)).toHaveLength(2);
    for (const wrong of ["", "1", "x".repeat(36)]) {
      expect((await add(me, { ...rest, draftId: wrong })).status).toBe(400);
    }
    const { saved } = await add(me, rest);
    await send(me, "patch", `${path}/${saved.id}`, { draftId, notes: "Second" }).expect(200);
    // The ID was ignored, so it still makes a new one.
    expect((await add(me, { ...rest, draftId })).saved.id).not.toBe(saved.id);
  });
});
