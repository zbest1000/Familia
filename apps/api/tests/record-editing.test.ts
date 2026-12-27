// Correcting and deleting records of any kind, whoever they came from.

import { toBundle } from "@familia/fhir";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, waitUntilBlocked, type TestDb } from "./support/db";
import { textOfPdf } from "./support/pdf";
import { importRecord, KINDS, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

const MEDICATIONS = "/health/medications";
const CONDITIONS = "/health/conditions";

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

describe.each(KINDS)("a record of $path", (kind) => {
  const { path, name, least } = kind;
  const table = `${kind.kind[0]?.toUpperCase()}${kind.kind.slice(1)}`;

  it("from elsewhere keeps what it said first, through later changes", async () => {
    const id = await importRecord(owner, a, kind, { notes: "Their note" });
    const one = `${path}/${id}`;
    const before = await send(a, "get", one).expect(200);
    expect(before.body).toMatchObject({ changedByUser: false, originalValues: null });

    const first = await send(a, "patch", one, { [name]: "First" }).expect(200);
    expect(first.body).toMatchObject({ [name]: "First", changedByUser: true });
    await send(a, "patch", one, { [name]: "Second", notes: "My note" }).expect(200);

    const { body } = await send(a, "get", one).expect(200);
    expect(body).toMatchObject({ [name]: "Second", notes: "My note", changedByUser: true });
    // The note was changed later, and what it said first is an original too.
    expect(body.originalValues).toEqual({ [name]: "Original", notes: "Their note" });

    const list = await send(a, "get", path).expect(200);
    for (const text of [list.text, first.text]) {
      expect(text).not.toContain("originalValues");
      expect(text).not.toContain("Original");
      expect(text).not.toContain("changedByUserAt");
    }
    const listed = list.body.find((record: { id: string }) => record.id === id);
    expect(listed.changedByUser).toBe(true);
  });

  it("from elsewhere is not marked for a change that changes nothing", async () => {
    const id = await importRecord(owner, a, kind);
    const same = await send(a, "patch", `${path}/${id}`, { [name]: "Original" }).expect(200);
    expect(same.body.changedByUser).toBe(false);
    // Whether it is sensitive is the person's own switch, and no part of what the source said.
    const hidden = await send(a, "patch", `${path}/${id}`, { sensitivity: "sensitive" }).expect(
      200,
    );
    expect(hidden.body).toMatchObject({ sensitivity: "sensitive", changedByUser: false });
  });

  it("typed by the person is never marked", async () => {
    const { body } = await send(a, "post", path, { ...least, [name]: "Mine" }).expect(201);
    await send(a, "patch", `${path}/${body.id}`, { [name]: "Corrected" }).expect(200);
    const now = await send(a, "get", `${path}/${body.id}`).expect(200);
    expect(now.body).toMatchObject({ changedByUser: false, originalValues: null });
  });

  it("that was removed is gone, also for a change that comes later", async () => {
    const { body } = await send(a, "post", path, { ...least, [name]: "Zebrafever" }).expect(201);
    const one = `${path}/${body.id}`;
    await send(b, "delete", one).expect(404);
    await send(a, "delete", one).expect(200);
    await send(a, "patch", one, { [name]: "Again" }).expect(404);
    await send(a, "get", one).expect(404);
    await send(a, "delete", one).expect(404);
    expect((await send(a, "get", path).expect(200)).text).not.toContain(body.id);

    const [entry, ...more] = await owner.auditEntry.findMany({
      where: { subjectId: body.id, eventType: "record.deleted" },
    });
    expect(more).toEqual([]);
    expect(entry?.metadata).toEqual({ kind: kind.kind });
    expect(JSON.stringify(entry)).not.toContain("Zebrafever");
  });

  it("that is changed and removed at the same moment gives no error of ours", async () => {
    const id = await importRecord(owner, a, kind);
    let answers: { status: number }[] = [];
    await owner.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT 1 FROM "${table}" WHERE id = $1 FOR UPDATE`, id);
      const both = Promise.all([
        send(a, "delete", `${path}/${id}`),
        send(a, "patch", `${path}/${id}`, { [name]: "Changed" }),
        send(a, "patch", `${path}/${id}`, { notes: "Changed" }),
      ]);
      void both.then((all) => (answers = all));
      await waitUntilBlocked(owner, 3);
    });
    await vi.waitFor(() => expect(answers).toHaveLength(3), 5000);
    expect(answers[0]?.status).toBe(200);
    for (const { status } of answers.slice(1)) expect([200, 404]).toContain(status);
  });

  it("changed twice at the same moment keeps the first original of each field", async () => {
    const id = await importRecord(owner, a, kind, { notes: "Their note" });
    let done = false;
    await owner.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT 1 FROM "${table}" WHERE id = $1 FOR UPDATE`, id);
      const both = Promise.all([
        send(a, "patch", `${path}/${id}`, { [name]: "One" }).expect(200),
        send(a, "patch", `${path}/${id}`, { [name]: "Two", notes: "x" }).expect(200),
      ]);
      void both.then(() => (done = true));
      await waitUntilBlocked(owner, 2);
    });
    await vi.waitFor(() => expect(done).toBe(true), 5000);
    const { body } = await send(a, "get", `${path}/${id}`).expect(200);
    expect(body.originalValues).toEqual({ [name]: "Original", notes: "Their note" });
  });

  it("is sensitive when the person says so, and never less than its source said", async () => {
    const mine = { ...least, [name]: "Mine" };
    const { body } = await send(a, "post", path, { ...mine, sensitivity: "sensitive" }).expect(201);
    expect(body.sensitivity).toBe("sensitive");
    const off = await send(a, "patch", `${path}/${body.id}`, { sensitivity: "standard" });
    expect(off.body.sensitivity).toBe("standard");
    for (const sensitivity of ["highly_sensitive", "secret", null]) {
      await send(a, "patch", `${path}/${body.id}`, { sensitivity }).expect(400);
    }

    const id = await importRecord(owner, a, kind, { sensitivity: "highly_sensitive" });
    // What a form sends whose switch is on.
    for (const change of [{ notes: "x" }, { notes: "y", sensitivity: "sensitive" }]) {
      const kept = await send(a, "patch", `${path}/${id}`, change).expect(200);
      expect(kept.body.sensitivity).toBe("highly_sensitive");
    }
    // Turning the switch off is no accident.
    const lowered = await send(a, "patch", `${path}/${id}`, { sensitivity: "standard" });
    expect(lowered.body.sensitivity).toBe("standard");
  });
});

it("keeps the original of a field that changes because of another", async () => {
  const [conditions, medications] = KINDS;
  const code = { codeSystem: "http://snomed.info/sct", code: "73211009" };
  const conditionId = await importRecord(owner, a, conditions, {
    ...code,
    onsetDate: new Date("2019-01-01"),
    onsetDatePrecision: "year",
  });
  const onset = { value: "2020-02", precision: "month" };
  await send(a, "patch", `${CONDITIONS}/${conditionId}`, { name: "Other", onset }).expect(200);
  const condition = await send(a, "get", `${CONDITIONS}/${conditionId}`).expect(200);
  expect(condition.body).toMatchObject({ code: null, onset });
  expect(condition.body.originalValues).toEqual({
    name: "Original",
    ...code,
    onset: { value: "2019", precision: "year" },
  });

  const dose = { doseText: "5 mg", doseValue: 5, doseUnit: "mg" };
  const medicationId = await importRecord(owner, a, medications, dose);
  await send(a, "patch", `${MEDICATIONS}/${medicationId}`, { doseText: "10 mg" }).expect(200);
  const medication = await send(a, "get", `${MEDICATIONS}/${medicationId}`).expect(200);
  expect(medication.body).toMatchObject({ doseText: "10 mg", doseValue: null, doseUnit: null });
  expect(medication.body.originalValues).toEqual(dose);
});

it("keeps the original time of a visit with its offset", async () => {
  const visits = KINDS[4];
  const id = await importRecord(owner, a, visits, {
    startTime: new Date("2025-03-05T04:30:00Z"),
    startOffsetMinutes: -300,
  });
  const startTime = "2025-03-04T22:00:00.000-05:00";
  await send(a, "patch", `${visits.path}/${id}`, { startTime }).expect(200);
  const { body } = await send(a, "get", `${visits.path}/${id}`).expect(200);
  expect(body.startTime).toBe(startTime);
  expect(body.originalValues).toEqual({ startTime: "2025-03-04T23:30:00.000-05:00" });
});

describe("null in a change", () => {
  const FULL: Record<string, Record<string, unknown>> = {
    [CONDITIONS]: {
      ...{ name: "Asthma", status: "active", codeSystem: "http://snomed.info/sct", code: "1" },
      ...{ onset: { value: "2019", precision: "year" }, resolved: null },
      ...{ severity: "mild", notes: "x" },
    },
    [MEDICATIONS]: {
      ...{ name: "Testamol", status: "active", genericName: "x", codeSystem: "x", code: "1" },
      ...{ doseText: "5 mg", route: "mouth", frequencyText: "daily", prescriber: "x" },
      ...{
        startDate: { value: "2019", precision: "year" },
        pharmacy: "x",
        reason: "x",
        notes: "x",
      },
    },
  };

  it.each([CONDITIONS, MEDICATIONS])("empties every optional field of %s", async (path) => {
    // eslint-disable-next-line security/detect-object-injection -- one of our own paths
    const full = FULL[path] ?? {};
    const { body: record } = await send(a, "post", path, full).expect(201);
    const one = `${path}/${record.id}`;
    for (const field of Object.keys(full)) {
      const change = send(a, "patch", one, { [field]: null });
      if (["name", "status"].includes(field)) {
        await change.expect(400);
        continue;
      }
      const { body } = await change.expect(200);
      expect(body).toEqual({ ...record, [field]: null, updatedAt: body.updatedAt });
      await send(a, "patch", one, full).expect(200);
    }
    // A new record can say it too.
    await send(a, "post", path, { name: "x", status: "active", notes: null }).expect(201);
  });

  it("empties a coded dose as a whole, because half of one means nothing", async () => {
    const coded = { doseValue: 5, doseUnit: "mg" };
    const least = { name: "Testamol", status: "active" };
    for (const change of [{ doseValue: null }, { doseUnit: null }]) {
      const { body } = await send(a, "post", MEDICATIONS, { ...least, ...coded }).expect(201);
      const now = await send(a, "patch", `${MEDICATIONS}/${body.id}`, change).expect(200);
      expect(now.body).toMatchObject({ doseValue: null, doseUnit: null, doseText: null });
    }
    const both = { ...coded, doseText: "5 mg" };
    const { body } = await send(a, "post", MEDICATIONS, { ...least, ...both }).expect(201);
    const one = `${MEDICATIONS}/${body.id}`;
    const text = await send(a, "patch", one, { doseText: null }).expect(200);
    expect(text.body).toMatchObject({ ...coded, doseText: null });
    await send(a, "patch", one, { doseValue: null, doseUnit: "mg" }).expect(400);
  });
});

it("needs a status for every new record", async () => {
  for (const path of [CONDITIONS, MEDICATIONS]) {
    await send(a, "post", path, { name: "Unsaid" }).expect(400);
    const { body } = await send(a, "post", path, { name: "Unsure", status: "unknown" }).expect(201);
    expect(body.status).toBe("unknown");
  }
});

it("has the originals in GET /:id only: not in logs, the audit trail, FHIR or the packet", async () => {
  const marker = "Zebrafever";
  const written: string[] = [];
  const spies = [process.stdout, process.stderr].map((stream) =>
    vi.spyOn(stream, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    }),
  );
  const details: Record<string, unknown> = {};
  let packet: Buffer;
  try {
    for (const kind of KINDS) {
      const id = await importRecord(owner, a, kind, { [kind.name]: marker, notes: marker });
      const change = { [kind.name]: "Corrected", notes: "Corrected" };
      await send(a, "patch", `${kind.path}/${id}`, change).expect(200);
      const detail = await send(a, "get", `${kind.path}/${id}`).expect(200);
      expect(detail.text).toContain(marker);
      Reflect.set(details, kind.kind, detail.body);
      const list = await send(a, "get", kind.path).expect(200);
      expect(list.text).not.toContain(marker);
    }
    ({ body: packet } = await send(a, "post", "/exports/doctor-packet", {}).expect(201));
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  expect(written.join("")).not.toContain(marker);
  const pdf = await textOfPdf(packet);
  expect(pdf).toContain("Corrected");
  expect(pdf).not.toContain(marker);

  const audit = await owner.auditEntry.findMany({ where: { targetUserId: a.userId } });
  expect(JSON.stringify(audit)).not.toContain(marker);

  const of = (kind: string) => [Reflect.get(details, kind)] as never;
  const bundle = toBundle({
    patientId: a.profileId,
    region: "us",
    patient: {
      ...{ firstName: "Test", lastName: null, displayName: null, dateOfBirth: null },
      ...{ sexAtBirth: null, genderIdentity: null, email: null, phone: null },
      ...{ primaryLanguage: null, deceasedAt: null, genderDeclined: false },
    },
    timestamp: "2026-02-03T04:05:06.789Z",
    conditions: of("condition"),
    medications: of("medication"),
    allergies: of("allergy"),
    immunizations: of("immunization"),
    encounters: of("encounter"),
    checkIns: [],
  });
  expect(JSON.stringify(bundle)).toContain("Corrected");
  expect(JSON.stringify(bundle)).not.toContain(marker);
});
