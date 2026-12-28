// A change can say which version of the record it was made from. If the record was changed
// since, nothing is saved, and the answer has the record as it is now.

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { importRecord, KINDS, sender } from "./support/records";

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

describe.each(KINDS)("a change of one $kind", (one) => {
  const { path, kind } = one;
  const start = async (label: string) => {
    const me = await createUser(db, `${label}-${kind.toLowerCase()}@example.com`);
    const at = `${path}/${await importRecord(owner, me, one, { notes: "First" })}`;
    const read = async () => (await send(me, "get", at).expect(200)).body;
    return { me, at, read, change: (body: object) => send(me, "patch", at, body) };
  };

  it("is saved if the record is as it was read", async () => {
    const { read, change } = await start("same");
    let { updatedAt } = await read();
    for (const notes of ["Second", "Third"]) {
      const { body } = await change({ notes, ifUpdatedAt: updatedAt }).expect(200);
      expect(body.notes).toBe(notes);
      expect(body).not.toHaveProperty("ifUpdatedAt");
      updatedAt = body.updatedAt;
    }
  });

  it("is refused if it was changed since, with the record as it is now", async () => {
    const { me, read, change } = await start("older");
    const { updatedAt } = await read();
    await change({ notes: "There" }).expect(200);
    const now = await read();
    const updates = () =>
      owner.auditEntry.count({ where: { actorUserId: me.userId, eventType: "record.updated" } });
    const before = await updates();
    const { body } = await change({ notes: "Here", ifUpdatedAt: updatedAt }).expect(409);
    expect(body).toEqual({ error: "changed_since", current: now });
    expect(now.originalValues).toEqual({ notes: "First" });
    expect(await read()).toEqual(now);
    expect(await updates()).toBe(before);
  });

  it("without a version is saved, as for older clients", async () => {
    const { change } = await start("without");
    await change({ notes: "Second" }).expect(200);
    await change({ notes: "Third" }).expect(200);
  });

  it("needs a real time as its version", async () => {
    const { change } = await start("wrong");
    for (const ifUpdatedAt of ["", "yesterday", 5, null]) {
      await change({ notes: "Second", ifUpdatedAt }).expect(400);
    }
  });

  it("is saved once when several come from the same version at once", async () => {
    const { read, change } = await start("race");
    for (let round = 0; round < 3; round++) {
      const { updatedAt } = await read();
      const answers = await Promise.all(
        ["One", "Two", "Three", "Four"].map((notes) => change({ notes, ifUpdatedAt: updatedAt })),
      );
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409]);
      const saved = answers.find(({ status }) => status === 200)?.body.notes;
      expect((await read()).notes).toBe(saved);
    }
  });

  it("always makes a later version, also if the clock was set back", async () => {
    const { at, read, change } = await start("clock");
    const ahead = new Date(Date.now() + 3_600_000);
    const table = Reflect.get(owner, kind) as unknown as {
      update(args: { where: object; data: object }): Promise<unknown>;
    };
    const id = at.slice(path.length + 1);
    await table.update({ where: { id }, data: { updatedAt: ahead } });
    let last = (await read()).updatedAt;
    expect(last).toBe(ahead.toISOString());
    for (let i = 0; i < 3; i++) {
      const { body } = await change({ notes: `Change ${i}` }).expect(200);
      expect(body.updatedAt > last).toBe(true);
      last = body.updatedAt;
    }
  });
});

it.each(KINDS)(
  "the list of $path has sensitive ones last, by when they were added",
  async (one) => {
    const me = await createUser(db, `order-${one.kind.toLowerCase()}@example.com`);
    const add = (label: string, sensitivity: string, day: number) =>
      importRecord(owner, me, one, {
        [one.name]: label,
        sensitivity,
        createdAt: new Date(Date.UTC(2025, 0, day)),
        // Where they would stand in the list by their own date.
        ...(one.kind === "immunization" && {
          administeredAt: new Date(Date.UTC(2000 + day, 0, 1)),
        }),
        ...(one.kind === "encounter" && { startTime: new Date(Date.UTC(2000 + day, 0, 1)) }),
      });
    const [hidden2, hidden1, hidden3] = [
      await add("Alpha", "sensitive", 20),
      await add("Zulu", "highly_sensitive", 10),
      await add("Bravo", "sensitive", 30),
    ];
    const open = [await add("Charlie", "standard", 25), await add("Yankee", "standard", 5)];
    const { body } = await send(me, "get", one.path).expect(200);
    expect(body.map(({ id }: { id: string }) => id)).toEqual([...open, hidden1, hidden2, hidden3]);
  },
);
