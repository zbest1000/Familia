import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from "@nestjs/common/constants";

import { FamilyModule } from "../../src/family/family.module";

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
