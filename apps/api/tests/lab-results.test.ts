// Lab results over HTTP, and to FHIR and back. What all kinds of record share is tested with
// KINDS in the tests of records.

import { fromFhirLabResult, toFhirLabResult } from "@familia/fhir";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

const PATH = "/health/lab-results";
const LOINC = "http://loinc.org";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let a: TestUser;
let b: TestUser;
const send = sender(() => app);

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const FULL = {
  name: "Cholesterol",
  codeSystem: LOINC,
  code: "2093-3",
  status: "corrected",
  value: "180.50",
  unit: "mg/dl",
  referenceRange: "125 to 200",
  flag: "*",
  takenOn: { value: "2025-03-04", precision: "day" },
  performedBy: "Example Lab",
  panel: "Lipid panel",
  panelCodeSystem: LOINC,
  panelCode: "57698-3",
  notes: "Fasting",
  sensitivity: "sensitive",
};

it("keeps a result as the report says it, and all of it goes to FHIR and back", async () => {
  const { body } = await send(a, "post", PATH, FULL).expect(201);
  // The unit stays as it was typed. The code is ours.
  expect(body).toMatchObject({ ...FULL, unitCode: "mg/dL", source: "manual" });
  const { body: opened } = await send(a, "get", `${PATH}/${body.id}`).expect(200);
  expect(opened).toMatchObject(FULL);

  const ref = { patientId: a.profileId, region: "us" } as const;
  const { losses, ...back } = fromFhirLabResult(toFhirLabResult(opened, ref));
  expect(losses).toEqual([]);
  const { panel: _panel, panelCode: _code, panelCodeSystem: _system, ...inObservation } = FULL;
  expect(back).toMatchObject(inObservation);
});

it("needs a name and a status, and takes a value in words", async () => {
  await send(a, "post", PATH, { name: "Culture" }).expect(400);
  await send(a, "post", PATH, { status: "final" }).expect(400);
  await send(a, "post", PATH, { name: " ", status: "final" }).expect(400);
  await send(a, "post", PATH, { name: "Culture", status: "entered_in_error" }).expect(400);
  const words = { name: "Culture", status: "unknown", value: "No growth after 5 days" };
  const { body } = await send(a, "post", PATH, words).expect(201);
  expect(body).toMatchObject({ ...words, unit: null, unitCode: null, takenOn: null });
  await send(a, "post", PATH, { ...words, value: "x".repeat(501) }).expect(400);
});

it("refuses a day that is still to come", async () => {
  const sent = { name: "Later", status: "final", takenOn: "2999-01-01" };
  await send(a, "post", PATH, sent).expect(400);
  const { body } = await send(a, "post", PATH, { ...sent, takenOn: "2020-05" }).expect(201);
  expect(body.takenOn).toEqual({ value: "2020-05", precision: "month" });
  await send(a, "patch", `${PATH}/${body.id}`, { takenOn: "2999" }).expect(400);
});

it("drops a code with the name or the unit that it was for", async () => {
  const { body } = await send(a, "post", PATH, FULL).expect(201);
  const change = async (fields: object) =>
    (await send(a, "patch", `${PATH}/${body.id}`, fields).expect(200)).body;
  expect(await change({ value: "181" })).toMatchObject({ code: "2093-3", unitCode: "mg/dL" });
  expect(await change({ unit: "mmol/L" })).toMatchObject({ code: "2093-3", unitCode: "mmol/L" });
  expect(await change({ unit: "drops" })).toMatchObject({ unit: "drops", unitCode: null });
  expect(await change({ name: "Glucose" })).toMatchObject({ code: null, codeSystem: null });
  expect(await change({ panel: "Blood" })).toMatchObject({
    panelCode: null,
    panelCodeSystem: null,
  });
});

it("lists the newest first", async () => {
  const me = await createUser(db, "newest@example.com");
  for (const [name, takenOn] of [
    ["Old", "2020-01-01"],
    ["No date", null],
    ["New", "2024-01-01"],
  ]) {
    await send(me, "post", PATH, { name, status: "final", takenOn }).expect(201);
  }
  const { body } = await send(me, "get", PATH).expect(200);
  expect(body.map(({ name }: { name: string }) => name)).toEqual(["New", "Old", "No date"]);
});

it("gives another person nothing", async () => {
  const { body } = await send(a, "post", PATH, FULL).expect(201);
  expect((await send(b, "get", PATH).expect(200)).body).toEqual([]);
  await send(b, "get", `${PATH}?userId=${a.userId}`).expect(404);
  await send(b, "get", `${PATH}/${body.id}`).expect(404);
  await send(b, "patch", `${PATH}/${body.id}`, { value: "1" }).expect(404);
  await send(b, "delete", `${PATH}/${body.id}${FOR_GOOD}`).expect(404);
  expect(await owner.labResult.findUnique({ where: { id: body.id } })).toMatchObject({
    value: FULL.value,
    userId: a.userId,
  });
});

it("writes nothing of a result into the activity log", async () => {
  const { body } = await send(a, "post", PATH, FULL).expect(201);
  await send(a, "patch", `${PATH}/${body.id}`, { value: "181" }).expect(200);
  await send(a, "delete", `${PATH}/${body.id}${FOR_GOOD}`).expect(200);
  const entries = await owner.auditEntry.findMany({
    where: { subjectId: body.id },
    orderBy: { createdAt: "asc" },
  });
  expect(entries.map(({ eventType, metadata }) => [eventType, metadata])).toEqual([
    ["record.created", { kind: "labResult" }],
    ["record.updated", { kind: "labResult", changedKeys: ["value"] }],
    ["record.deleted", { kind: "labResult" }],
  ]);
});
