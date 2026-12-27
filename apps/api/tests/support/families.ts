import { randomInt, randomUUID } from "node:crypto";

import { LEGAL } from "@familia/copy";
import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import request from "supertest";

import { FamilyModule } from "../../src/family/family.module";

import { createUser, type TestDb } from "./db";

import type { INestApplication } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";

/** Puts people in an open family of the first one, without a link or a request. Returns its ID. */
export async function shareFamily(owner: PrismaClient, ...userIds: string[]): Promise<string> {
  const [creatorUserId] = userIds;
  if (!creatorUserId) throw new Error("a family needs someone");
  const joinedAt = new Date(Date.now() - 1000);
  const { id } = await owner.family.create({
    data: {
      name: "Zebra family",
      creatorUserId,
      state: "open",
      members: { create: userIds.map((userId) => ({ userId, state: "member", joinedAt })) },
    },
  });
  return id;
}

/** Two people whom an invite connected, after the migration. Returns the family's ID. */
export async function proposeFamily(
  owner: PrismaClient,
  creatorUserId: string,
  other: string,
): Promise<string> {
  const { id } = await owner.family.create({
    data: {
      name: "Family",
      creatorUserId,
      state: "proposed",
      members: { create: [creatorUserId, other].map((userId) => ({ userId, state: "proposed" })) },
    },
  });
  return id;
}

/** Every route of the family module, such as "GET /families/:id/people". */
export function familyRoutes(): string[] {
  const controllers = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, FamilyModule) as {
    prototype: object;
  }[];
  return controllers.flatMap((controller) => {
    const base: string = Reflect.getMetadata(PATH_METADATA, controller);
    return Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
      const handler = Reflect.get(controller.prototype, name) as object;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (method === undefined) return [];
      const path: string = Reflect.getMetadata(PATH_METADATA, handler);
      return [`${RequestMethod[method]} /${[base, path].filter((p) => p !== "/").join("/")}`];
    });
  });
}

/**
 * What an answer says, without what differs each time: IDs that `names` doesn't have, times,
 * tokens, the address that asked, and the order of log entries from the same millisecond.
 */
export function comparable(text: string, names = new Map<string, string>()): string {
  const same = text
    .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => names.get(id) ?? "ID")
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "TIME")
    .replace(/"clientIp":"[\d.]+"/g, '"clientIp":"ADDRESS"')
    .replace(/join#[\w-]+/g, "join#TOKEN")
    .replace(/"token":"[\w-]+"/g, '"token":"TOKEN"');
  if (!same.startsWith('{"items":')) return same;
  const { items, ...rest } = JSON.parse(same) as { items: object[] };
  return JSON.stringify({ ...rest, items: items.map((item) => JSON.stringify(item)).sort() });
}

export type Person = Awaited<ReturnType<typeof createUser>>;

/** What people do over HTTP, for tests with several of them. */
export function familyApi(
  app: () => INestApplication,
  db: () => TestDb,
  owner: () => PrismaClient,
) {
  /** From a new address each time, so that no rate limit applies. Needs TRUSTED_PROXY_HOPS=1. */
  const send = (
    me: Person,
    method: "get" | "post" | "put" | "patch" | "delete",
    path: string,
    body?: object,
  ): request.Test =>
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
    request(app().getHttpServer())
      [method](path)
      .set("X-Forwarded-For", `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
      .set("Authorization", `Bearer ${me.bearer}`)
      .send(body);

  const person = async (firstName: string): Promise<Person> => {
    const user = await createUser(db(), `${randomUUID()}@example.com`);
    await owner().user.update({ where: { id: user.userId }, data: { firstName } });
    return user;
  };
  const people = async (...names: string[]) => {
    const all: Person[] = [];
    for (const name of names) all.push(await person(name));
    return all;
  };
  const linkOf = async (me: Person, family: string): Promise<string> => {
    const { body } = await send(me, "post", `/families/${family}/link`).expect(201);
    return (body.url as string).split("#")[1] ?? "";
  };
  const ask = async (me: Person, token: string): Promise<string> => {
    const accept = { family_name_age: LEGAL.family_name_age.version };
    const { body } = await send(me, "post", "/families/requests", { token, accept }).expect(200);
    return body.requestId as string;
  };
  return {
    send,
    person,
    people,
    linkOf,
    ask,
    approve: (me: Person, family: string, requestId: string) =>
      send(me, "post", `/families/${family}/requests/${requestId}`, { approve: true }),
    block: (me: Person, them: Person) =>
      send(me, "post", "/blocks", { userId: them.userId }).expect(204),
    unblock: (me: Person, them: Person) => send(me, "delete", `/blocks/${them.userId}`).expect(204),
    leave: (me: Person, family: string) => send(me, "delete", `/families/${family}/me`).expect(204),
    get: async (me: Person, path: string) => (await send(me, "get", path).expect(200)).body,
    /** Oldest first. */
    notices: async (me: Person): Promise<string[]> =>
      (await send(me, "get", "/notices").expect(200)).body.notices
        .map((n: { kind: string }) => n.kind)
        .reverse(),
  };
}
