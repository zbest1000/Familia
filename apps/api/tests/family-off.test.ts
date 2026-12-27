// Family features are there unless FAMILY_ENABLED turns them off. Off, nothing shows that family
// features exist, and nothing in the background runs for them.

import { LEGAL } from "@familia/copy";
import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { ModulesContainer } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FamilyModule } from "../src/family/family.module";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let owner: PrismaClient;
let sender: Awaited<ReturnType<typeof createUser>>;
let relative: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  sender = await createUser(db, "sender@example.com");
  relative = await createUser(db, "relative@example.com");
});

afterAll(async () => {
  delete process.env.FAMILY_ENABLED;
  await owner?.$disconnect();
  await db?.drop();
});

/** Runs `fn` with an API of its own that has this setting. */
async function withSetting<T>(
  value: string | undefined,
  fn: (app: INestApplication) => Promise<T>,
): Promise<T> {
  if (value === undefined) delete process.env.FAMILY_ENABLED;
  else process.env.FAMILY_ENABLED = value;
  const app = await createTestApp(db);
  try {
    return await fn(app);
  } finally {
    await app.close();
  }
}

const hasFamily = (app: INestApplication) =>
  [...app.get(ModulesContainer).values()].some((module) => module.metatype === FamilyModule);

/** Every route of the family module, so that a new one is tested too. */
const CONTROLLERS = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, FamilyModule) as {
  prototype: object;
}[];
const ROUTES = CONTROLLERS.flatMap((controller) => {
  const base: string = Reflect.getMetadata(PATH_METADATA, controller);
  return Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
    const handler = Reflect.get(controller.prototype, name) as object;
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
    if (method === undefined) return [];
    const path: string = Reflect.getMetadata(PATH_METADATA, handler);
    const id = "0b9f3f0e-6d0c-4b52-9a39-0f6f3c6a2f11";
    const full = `/${base}/${path === "/" ? "" : path}`.replace(/\/$/, "").replace(/:\w+/g, id);
    return [[RequestMethod[method] ?? "", full] as const];
  });
});

/** All that a client can see of an answer, apart from the time and the path it asked for. */
function seen(res: Response, path: string) {
  const { date: _date, etag: _etag, "content-length": _length, ...headers } = res.headers;
  return { status: res.status, headers, body: res.text.replaceAll(path, "PATH") };
}

function send(app: INestApplication, method: string, path: string, bearer?: string) {
  const req = request(app.getHttpServer())[
    method.toLowerCase() as "get" | "post" | "delete" | "patch"
  ](path);
  return bearer ? req.set("Authorization", `Bearer ${bearer}`) : req;
}

describe("the setting", () => {
  it.each(["0", "false"])("is off for %j", async (value) => {
    expect(await withSetting(value, async (app) => hasFamily(app))).toBe(false);
  });

  it.each([undefined, "", "1", "true"])("is on for %j", async (value) => {
    expect(await withSetting(value, async (app) => hasFamily(app))).toBe(true);
  });

  it("stops the API when it is anything else", async () => {
    await expect(withSetting("yes please", async () => {})).rejects.toThrow(/FAMILY_ENABLED/);
  });
});

it("answers every family route as it answers a route that does not exist", async () => {
  expect(ROUTES.length).toBeGreaterThanOrEqual(32);
  await withSetting("0", async (app) => {
    for (const bearer of [undefined, sender.bearer]) {
      for (const [method, path] of ROUTES) {
        const unknown = `/nothing${path}`;
        const expected = seen(await send(app, method, unknown, bearer), unknown);
        expect(expected.status).toBe(404);
        expect(seen(await send(app, method, path, bearer), path), `${method} ${path}`).toEqual(
          expected,
        );
      }
    }
  });
});

it("still lets people withdraw the agreement to show their name and age", async () => {
  const { userId, bearer } = await createUser(db, "withdraws@example.com");
  const family = { name: "Synthetic", creatorUserId: relative.userId, state: "open" };
  const { id: familyId } = await owner.family.create({ data: family });
  await owner.familyMember.createMany({
    data: [userId, relative.userId].map((id) => ({
      familyId,
      userId: id,
      state: "member",
      joinedAt: new Date(),
    })),
  });
  const consent = { userId, kind: "family_name_age", version: LEGAL.family_name_age.version };
  await owner.consentRecord.create({ data: consent });

  const path = "/account/consents/family_name_age";
  const res = await withSetting("0", async (app) => send(app, "DELETE", path, bearer));
  expect(res.status).toBe(204);
  const { withdrawnAt } = await owner.consentRecord.findFirstOrThrow({ where: consent });
  expect(withdrawnAt).not.toBeNull();
  const member = { familyId_userId: { familyId, userId } };
  expect((await owner.familyMember.findUniqueOrThrow({ where: member })).state).toBe("ended");
});

it("tells the phone app whether to show family features", async () => {
  const me = (app: INestApplication) => send(app, "GET", "/users/me", sender.bearer).expect(200);
  expect((await withSetting("0", me)).body.familyEnabled).toBe(false);
  expect((await withSetting(undefined, me)).body.familyEnabled).toBe(true);
});

it("says in the activity log whether it was the person, and never who else", async () => {
  const entry = {
    targetUserId: sender.userId,
    metadata: {},
    policyVersion: "test",
    requestSource: "test",
  };
  await owner.auditEntry.createMany({
    data: [
      { ...entry, eventType: "invite.created", subjectId: "1", actorUserId: sender.userId },
      { ...entry, eventType: "invite.accepted", subjectId: "2", actorUserId: relative.userId },
      { ...entry, eventType: "comanager.removed", subjectId: "3", actorUserId: relative.userId },
    ],
  });
  const log = (app: INestApplication) => send(app, "GET", "/audit", sender.bearer).expect(200);
  const byMe = (res: Response) =>
    Object.fromEntries(
      (res.body.items as { eventType: string; byMe: boolean }[]).map((e) => [e.eventType, e.byMe]),
    );
  const expected = { "invite.created": true, "invite.accepted": false, "comanager.removed": false };

  const off = await withSetting("0", log);
  expect(byMe(off)).toEqual(expected);
  expect(off.text).not.toContain(relative.userId);
  expect(off.text).not.toContain("actorUserId");

  const on = await withSetting("1", log);
  expect(byMe(on)).toEqual(expected);
  expect(on.text).not.toContain(relative.userId);
});

it("keeps what is there, and shows it again when the setting is back on", async () => {
  await owner.familyRelationship.create({
    data: { userId: sender.userId, relatedUserId: relative.userId, type: "cousin" },
  });
  const list = (app: INestApplication) =>
    send(app, "GET", "/family/relationships", sender.bearer).then((res) => res);
  expect((await withSetting("1", list)).body).toHaveLength(1);
  expect((await withSetting("0", list)).status).toBe(404);
  expect((await withSetting("1", list)).body).toEqual([
    expect.objectContaining({ type: "cousin" }),
  ]);
});
