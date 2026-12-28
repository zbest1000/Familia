// The kinds of record, for tests that do the same with each.

import request from "supertest";

import type { createUser } from "./db";
import type { INestApplication } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";

export type TestUser = Awaited<ReturnType<typeof createUser>>;
export type Method = "get" | "post" | "patch" | "delete";

/** What deleting a record needs, because it cannot be undone. */
export const FOR_GOOD = "?permanent=true";

/** A request function for `app`. */
export const sender =
  (app: () => INestApplication) =>
  (user: TestUser, method: Method, path: string, body?: object): request.Test => {
    const http = request(app().getHttpServer());
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
    return http[method](path).set("Authorization", `Bearer ${user.bearer}`).send(body);
  };

/** The least that each can be made with, and the field that holds its name. */
export const KINDS = [
  { path: "/health/conditions", kind: "condition", name: "name", least: { status: "active" } },
  { path: "/health/medications", kind: "medication", name: "name", least: { status: "active" } },
  {
    path: "/health/allergies",
    kind: "allergy",
    name: "allergen",
    least: { status: "active", allergyType: "food" },
  },
  {
    path: "/health/immunizations",
    kind: "immunization",
    name: "name",
    least: { status: "completed" },
  },
  {
    path: "/health/visits",
    kind: "encounter",
    // A visit has no name. Its reason says the most about it.
    name: "reason",
    least: { status: "finished", type: "specialist" },
  },
  { path: "/health/lab-results", kind: "labResult", name: "name", least: { status: "final" } },
] as const;
export type Kind = (typeof KINDS)[number];

/** A record that did not come from the person. Returns its ID. */
export async function importRecord(
  owner: PrismaClient,
  { userId, profileId }: Pick<TestUser, "userId" | "profileId">,
  { kind, name, least }: Kind,
  fields: object = {},
): Promise<string> {
  const table = Reflect.get(owner, kind) as unknown as {
    create(args: { data: object }): Promise<{ id: string }>;
  };
  const data = {
    userId,
    profileId,
    source: "fhir_import",
    ...least,
    [name]: "Original",
    ...fields,
  };
  return (await table.create({ data })).id;
}
