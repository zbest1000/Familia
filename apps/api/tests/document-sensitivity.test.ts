// A document that was uploaded can be marked as sensitive later. The address of its file
// then says nothing about it.

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { StorageService } from "../src/storage/storage.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

// No request goes there: an address is signed without one.
const S3 = {
  S3_REGION: "us-east-1",
  S3_BUCKET: "documents",
  AWS_ACCESS_KEY_ID: "id",
  AWS_SECRET_ACCESS_KEY: "key",
};

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
const send = sender(() => app);

beforeAll(async () => {
  Object.assign(process.env, S3);
  db = await createTestDb();
  app = await createTestApp(db);
  expect(app.get(StorageService, { strict: false }).currentBackend).toBe("s3");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  for (const name of Object.keys(S3)) Reflect.deleteProperty(process.env, name);
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

async function stored(user: TestUser, fields: object = {}): Promise<string> {
  const data = {
    ...{ userId: user.userId, profileId: user.profileId, kind: "lab_report", source: "manual" },
    ...{ title: "Synthetic HIV result", storageKey: "users/x/documents/y", sizeBytes: 1 },
    ...{ contentType: "application/pdf", contentHash: "0", ...fields },
  };
  return (await owner.vaultDocument.create({ data })).id;
}

const nameIn = (url: string) =>
  /filename="(.*)"/.exec(new URL(url).searchParams.get("response-content-disposition") ?? "")?.[1];

it("the address of a sensitive document's file has no title in it", async () => {
  const me = await createUser(db, "link@example.com");
  const link = async (fields: object) => {
    const id = await stored(me, fields);
    return (await send(me, "get", `/vault/documents/${id}/download`).expect(200)).body
      .url as string;
  };
  for (const sensitivity of ["sensitive", "highly_sensitive"]) {
    for (const [contentType, name] of [
      ["application/pdf", "document.pdf"],
      ["image/jpeg", "document.jpg"],
      ["image/png", "document.png"],
      ["text/plain", "document"],
    ]) {
      const url = await link({ sensitivity, contentType });
      expect(nameIn(url)).toBe(name);
      expect(url).not.toMatch(/synthetic|hiv/i);
    }
  }
  expect(nameIn(await link({}))).toBe("Synthetic HIV result");
});

it("can be marked as sensitive and back", async () => {
  const me = await createUser(db, "switch@example.com");
  const id = await stored(me);
  const at = `/vault/documents/${id}`;
  for (const sensitivity of ["sensitive", "standard"]) {
    const { body } = await send(me, "patch", at, { sensitivity }).expect(200);
    expect(body).toEqual((await send(me, "get", at).expect(200)).body);
    expect(body).toMatchObject({ id, sensitivity, title: "Synthetic HIV result" });
  }
  const entries = await owner.auditEntry.findMany({
    where: { subjectId: id, eventType: "document.updated" },
  });
  expect(entries).toHaveLength(2);
  // Not what kind of document it is, nor its title.
  expect(JSON.stringify(entries)).not.toMatch(/synthetic|hiv|lab/i);
  expect(entries[0]?.metadata).toEqual({ changedKeys: ["sensitivity"] });
});

it("one about mental health stays sensitive, and nothing else can be changed", async () => {
  const me = await createUser(db, "always@example.com");
  const id = await stored(me, { kind: "mental_health", sensitivity: "highly_sensitive" });
  const at = `/vault/documents/${id}`;
  const { body } = await send(me, "patch", at, { sensitivity: "standard" }).expect(409);
  expect(body).toEqual({ error: "always_sensitive" });
  const kept = await send(me, "patch", at, { sensitivity: "sensitive" }).expect(200);
  expect(kept.body.sensitivity).toBe("highly_sensitive");
  for (const wrong of [{}, { sensitivity: "highly_sensitive" }, { title: "Other" }]) {
    await send(me, "patch", at, wrong).expect(400);
  }
});
