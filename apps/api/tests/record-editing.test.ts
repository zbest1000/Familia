// Correcting and deleting records of any kind, whoever they came from.

import { toBundle } from "@familia/fhir";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, waitUntilBlocked, type TestDb } from "./support/db";
import { textOfPdf } from "./support/pdf";
import { FOR_GOOD, importRecord, KINDS, sender, type TestUser } from "./support/records";

import type { PacketChoices } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const MEDICATIONS = "/health/medications";
const CONDITIONS = "/health/conditions";
const VISITS = "/health/visits";
const IMMUNIZATIONS = "/health/immunizations";
const READ = { eventType: "record.read" };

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
    await send(b, "delete", one + FOR_GOOD).expect(404);
    await send(a, "delete", one + FOR_GOOD).expect(200);
    await send(a, "patch", one, { [name]: "Again" }).expect(404);
    await send(a, "get", one).expect(404);
    await send(a, "delete", one + FOR_GOOD).expect(404);
    expect((await send(a, "get", path).expect(200)).text).not.toContain(body.id);

    const [entry, ...more] = await owner.auditEntry.findMany({
      where: { subjectId: body.id, eventType: "record.deleted" },
    });
    expect(more).toEqual([]);
    expect(entry?.metadata).toEqual({ kind: kind.kind });
    expect(JSON.stringify(entry)).not.toContain("Zebrafever");
  });

  it("is not deleted by a request that does not say that it is for good", async () => {
    const id = await importRecord(owner, a, kind);
    const one = `${path}/${id}`;
    const before = await send(a, "get", one).expect(200);
    for (const query of ["", "?permanent", "?permanent=false", "?permanent=1", "?for=good"]) {
      const { body } = await send(a, "delete", one + query).expect(400);
      expect(body).toEqual({ error: "permanent_required" });
    }
    await send(a, "delete", `${one}?permanent=true&permanent=true`).expect(400);
    // The same for someone else's, so that it does not tell whether there is one.
    expect((await send(b, "delete", one).expect(400)).body).toEqual({
      error: "permanent_required",
    });
    expect((await send(a, "get", one).expect(200)).body).toEqual(before.body);
    expect(await owner.auditEntry.count({ where: { subjectId: id, NOT: READ } })).toBe(0);
    await send(a, "delete", one + FOR_GOOD).expect(200);
  });

  it("names in the audit trail what changed, and not what was sent", async () => {
    const sent = { ...least, [name]: "Mine", notes: "x", sensitivity: "standard" };
    const { body } = await send(a, "post", path, sent).expect(201);
    const one = `${path}/${body.id}`;
    await send(a, "patch", one, { ...sent, notes: "y" }).expect(200);
    await send(a, "patch", one, { ...sent, notes: "y", sensitivity: "sensitive" }).expect(200);
    await send(a, "patch", one, { notes: "y" }).expect(200);
    const entries = await owner.auditEntry.findMany({
      where: { subjectId: body.id, eventType: "record.updated" },
      orderBy: { createdAt: "asc" },
    });
    expect(entries.map(({ metadata }) => metadata)).toEqual(
      [["notes"], ["sensitivity"], []].map((changedKeys) => ({ kind: kind.kind, changedKeys })),
    );
  });

  it("that is changed and removed at the same moment gives no error of ours", async () => {
    const id = await importRecord(owner, a, kind);
    let answers: { status: number }[] = [];
    await owner.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT 1 FROM "${table}" WHERE id = $1 FOR UPDATE`, id);
      const both = Promise.all([
        send(a, "delete", `${path}/${id}${FOR_GOOD}`),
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
    await owner.$executeRawUnsafe(
      `UPDATE "${table}" SET "originalValues" = NULL, "changedByUserAt" = NULL WHERE id = $1`,
      id,
    );
    // Turning the switch off is no accident. Turning it on again brings back what the source
    // said, and the record is not one that the person changed.
    for (const [sent, saved] of [
      ["standard", "standard"],
      ["sensitive", "highly_sensitive"],
      ["standard", "standard"],
      ["sensitive", "highly_sensitive"],
    ]) {
      const { body: now } = await send(a, "patch", `${path}/${id}`, { sensitivity: sent });
      expect(now).toMatchObject({ sensitivity: saved, changedByUser: false });
    }
    const opened = await send(a, "get", `${path}/${id}`).expect(200);
    expect(opened.body.originalValues).toEqual({ sensitivity: "highly_sensitive" });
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

const known = (value: string) => ({
  value,
  precision: value.length === 4 ? "year" : value.length === 7 ? "month" : "day",
});
const at = (time: string, precision = "time") => ({ time, precision });
const visitTimes = (start: ReturnType<typeof at>, end: ReturnType<typeof at>) => ({
  ...{ startTime: start.time, startTimePrecision: start.precision },
  ...{ endTime: end.time, endTimePrecision: end.precision },
});

describe("an end before the start", () => {
  const LEAST = Object.fromEntries(
    KINDS.map(({ path, name, least }) => [path, { ...least, [name]: "Mine" }]),
  );
  const refusal = (field: string) => ({
    error: "validation_error",
    issues: [expect.objectContaining({ path: [field] })],
  });

  it.each<[string, string, object]>([
    [CONDITIONS, "resolved", { onset: known("2020"), resolved: known("2019") }],
    [CONDITIONS, "resolved", { onset: known("2020-06"), resolved: known("2020-05-31") }],
    [MEDICATIONS, "stopDate", { startDate: known("2020-06-02"), stopDate: known("2020-06-01") }],
    [
      VISITS,
      "endTime",
      visitTimes(at("2025-03-04T10:00:00+02:00"), at("2025-03-04T07:59:00.000Z")),
    ],
    [
      VISITS,
      "endTime",
      visitTimes(at("2025-03-04T10:00:00-05:00"), at("2025-03-03T00:00:00.000Z", "day")),
    ],
  ])("is refused in %s, on %s: %j", async (path, field, dates) => {
    // eslint-disable-next-line security/detect-object-injection -- one of our own paths
    const least = LEAST[path] as object;
    const { body } = await send(a, "post", path, { ...least, ...dates }).expect(400);
    expect(body).toEqual(refusal(field));

    const { body: record } = await send(a, "post", path, least).expect(201);
    const one = `${path}/${record.id}`;
    expect((await send(a, "patch", one, dates).expect(400)).body).toEqual(refusal(field));
    // Also when the other date is there already.
    const [start, end] = [0, 1].map((n) => {
      const entries = Object.entries(dates);
      return Object.fromEntries(
        entries.slice((n * entries.length) / 2).slice(0, entries.length / 2),
      );
    });
    await send(a, "patch", one, start).expect(200);
    expect((await send(a, "patch", one, end).expect(400)).body).toEqual(refusal(field));
    const now = await send(a, "get", one).expect(200);
    expect(Reflect.get(now.body, field)).toBeNull();
  });

  it.each<[string, object]>([
    [CONDITIONS, { onset: known("2020-06"), resolved: known("2020") }],
    [CONDITIONS, { onset: known("2020-06-14"), resolved: known("2020-06-14") }],
    [MEDICATIONS, { startDate: known("2020"), stopDate: known("2020-01") }],
    [MEDICATIONS, { startDate: known("2090"), stopDate: known("2091") }],
    [VISITS, visitTimes(at("2025-03-04T23:30:00-05:00"), at("2025-03-04T00:00:00.000Z", "day"))],
    [VISITS, visitTimes(at("2025-03-04T10:00:00+02:00"), at("2025-03-04T09:00:00.000+01:00"))],
  ])("is not what this is, in %s: %j", async (path, dates) => {
    // eslint-disable-next-line security/detect-object-injection -- one of our own paths
    await send(a, "post", path, { ...(LEAST[path] as object), ...dates }).expect(201);
  });

  it("that a source sent does not stop a change of something else", async () => {
    const wrong = { onsetDate: new Date("2020-01-01"), resolvedDate: new Date("2019-01-01") };
    const id = await importRecord(owner, a, KINDS[0], wrong);
    const one = `${CONDITIONS}/${id}`;
    const { body } = await send(a, "get", one).expect(200);
    const { name, status, onset, resolved } = body;
    const whole = { name, status, onset, resolved, notes: "Mine" };
    await send(a, "patch", one, whole).expect(200);
    await send(a, "patch", one, { resolved: known("2018") }).expect(400);
    await send(a, "patch", one, { resolved: known("2021") }).expect(200);
  });

  it("is not made by stopping a medicine that was still to start", async () => {
    const planned = { startDate: known("2090"), stopDate: known("2091") };
    const medicine = { name: "Testamol", status: "active", ...planned };
    const { body } = await send(a, "post", MEDICATIONS, medicine).expect(201);
    const one = `${MEDICATIONS}/${body.id}`;
    const stopped = await send(a, "patch", one, { status: "stopped" }).expect(200);
    expect(stopped.body).toMatchObject({ startDate: planned.startDate, stopDate: null });
  });
});

describe("a date in the future", () => {
  afterEach(() => void vi.useRealTimers());
  // Noon in London. In Kiribati, 14 hours ahead, it is the 11th already.
  const noon = () => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-10T12:00:00Z") });

  it.each([
    [CONDITIONS, "onset", { name: "x", status: "active" }],
    [IMMUNIZATIONS, "administeredAt", { name: "x", status: "completed" }],
  ])("is refused in %s, for %s", async (path, field, least) => {
    noon();
    for (const date of ["2026-06-12", "2026-07", "2027"]) {
      const { body } = await send(a, "post", path, { ...least, [field]: known(date) }).expect(400);
      expect(body).toMatchObject({ error: "validation_error", issues: [{ path: [field] }] });
    }
    const { body } = await send(a, "post", path, { ...least, [field]: known("2026-06-11") });
    expect(Reflect.get(body, field)).toEqual(known("2026-06-11"));
    const one = `${path}/${body.id}`;
    await send(a, "patch", one, { [field]: known("2026-06-12") }).expect(400);
    for (const date of ["2026", "2026-06"]) {
      await send(a, "patch", one, { [field]: known(date) }).expect(200);
    }
  });

  it("is fine for a vaccine that was not given yet, until it was", async () => {
    noon();
    const planned = { name: "x", status: "unknown", administeredAt: known("2027") };
    const { body } = await send(a, "post", IMMUNIZATIONS, planned).expect(201);
    const one = `${IMMUNIZATIONS}/${body.id}`;
    await send(a, "patch", one, { status: "completed" }).expect(400);
    const given = { status: "completed", administeredAt: known("2026-06-10") };
    await send(a, "patch", one, given).expect(200);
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
    // Some of theirs from above are sensitive. The packet has to be told what it will lack.
    const choices = await send(a, "get", "/exports/doctor-packet/sensitive").expect(200);
    expect(choices.text).not.toContain(marker);
    const { items, unchecked } = choices.body as PacketChoices;
    const leftOut = [...items, ...unchecked].map(({ kind, id }) => ({ kind, id }));
    ({ body: packet } = await send(a, "post", "/exports/doctor-packet", { leftOut }).expect(201));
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
