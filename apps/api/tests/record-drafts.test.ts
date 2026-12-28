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
  const person = (label: string) => createUser(db, `${label}-${kind.toLowerCase()}@example.com`);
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

  it("changes nothing if the same draft says something else, and says which one is saved", async () => {
    const me = await person("another");
    const sent = draft({ sensitivity: "standard" });
    const first = await add(me, sent);
    const { notes: _, ...without } = sent;
    for (const other of [
      { ...sent, [name]: "Something else" },
      { ...sent, notes: "Second" },
      { ...sent, sensitivity: "sensitive" },
      without,
    ]) {
      const answer = await add(me, other);
      // The ID only, and nothing that the record says.
      expect(answer).toEqual({
        status: 409,
        saved: { error: "already_saved", id: first.saved.id },
      });
    }
    expect(await all(me)).toEqual([first.saved]);
    expect(await changes(me)).toEqual([{ eventType: "record.created", metadata: { kind } }]);
  });

  it("saves the first and refuses the others when different ones arrive at once", async () => {
    const me = await person("race");
    for (let round = 1; round <= 3; round++) {
      const sent = draft();
      const answers = await Promise.all(
        ["One", "Two", "Three", "Four"].map((notes) => add(me, { ...sent, notes })),
      );
      const saved = answers.filter(({ status }) => status === 201);
      expect(saved).toHaveLength(1);
      const { id, notes } = saved[0]?.saved;
      for (const { status, saved: refused } of answers) {
        if (status !== 201)
          expect([status, refused]).toEqual([409, { error: "already_saved", id }]);
      }
      const now = (await all(me)) as { id: string; notes: string }[];
      expect(now).toHaveLength(round);
      expect(now.find((one) => one.id === id)?.notes).toBe(notes);
      expect(await changes(me)).toHaveLength(round);
    }
  });

  it("does not undo a correction when the first request arrives again", async () => {
    const me = await person("edited");
    const sent = draft();
    const { saved } = await add(me, sent);
    const one = `${path}/${saved.id}`;
    const edited = await send(me, "patch", one, { notes: "Corrected" }).expect(200);
    const refused = { status: 409, saved: { error: "already_saved", id: saved.id } };
    for (const again of [sent, { ...sent, notes: "Third" }]) {
      expect(await add(me, again)).toEqual(refused);
    }
    // What is there already is no other record.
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
