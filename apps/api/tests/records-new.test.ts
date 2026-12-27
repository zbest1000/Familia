// Allergies, vaccines and visits over HTTP, and to FHIR and back.

import {
  fromFhirAllergy,
  fromFhirEncounter,
  fromFhirImmunization,
  toFhirAllergy,
  toFhirEncounter,
  toFhirImmunization,
} from "@familia/fhir";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, KINDS, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";

const ALLERGIES = "/health/allergies";
const IMMUNIZATIONS = "/health/immunizations";
const VISITS = "/health/visits";
const NEW_KINDS = KINDS.filter(({ path }) => [ALLERGIES, IMMUNIZATIONS, VISITS].includes(path));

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

/** Everything that can be said about each, and what the API answers where that differs. */
const FULL = {
  [ALLERGIES]: {
    allergen: "Peanut",
    allergyType: "food",
    status: "inactive",
    codeSystem: "http://snomed.info/sct",
    code: "762952008",
    reaction: "Hives",
    severity: "moderate",
    firstObserved: { value: "2019", precision: "year" },
    sensitivity: "sensitive",
    notes: "Carries a pen",
  },
  [IMMUNIZATIONS]: {
    name: "Tetanus",
    status: "completed",
    codeSystem: "http://hl7.org/fhir/sid/cvx",
    code: "139",
    administeredAt: { value: "2021-06", precision: "month" },
    lotNumber: "L-1",
    sensitivity: "sensitive",
    notes: "Left arm",
  },
  [VISITS]: {
    type: "dental",
    status: "finished",
    codeSystem: "http://snomed.info/sct",
    code: "34043003",
    setting: "clinic",
    providerName: "Dr. Example",
    facilityName: "Example Clinic",
    location: "Room 4",
    startTime: "2025-03-04T23:30:00.000-05:00",
    startTimePrecision: "time",
    endTime: "2025-03-05T00:15:00.000-05:00",
    endTimePrecision: "time",
    reason: "Toothache",
    sensitivity: "sensitive",
    notes: "Come back in May",
  },
} as Record<string, Record<string, unknown>>;

describe.each(NEW_KINDS)("$path", ({ path, kind, name, least }) => {
  // eslint-disable-next-line security/detect-object-injection -- one of our own paths
  const full = FULL[path] ?? {};

  it("saves, lists, changes and deletes a record", async () => {
    const created = await send(a, "post", path, full).expect(201);
    expect(created.body).toMatchObject({ ...full, source: "manual", changedByUser: false });
    const one = `${path}/${created.body.id}`;

    expect((await send(a, "get", path).expect(200)).body).toEqual([created.body]);
    expect((await send(a, "get", one).expect(200)).body).toEqual({
      ...created.body,
      originalValues: null,
    });

    const changed = await send(a, "patch", one, { notes: "Something else" }).expect(200);
    const { updatedAt } = changed.body;
    expect(changed.body).toEqual({ ...created.body, notes: "Something else", updatedAt });

    expect((await send(a, "delete", one + FOR_GOOD).expect(200)).body).toEqual({ ok: true });
    expect((await send(a, "get", path).expect(200)).body).toEqual([]);
    await send(a, "get", one).expect(404);
    await send(a, "patch", one, { notes: "x" }).expect(404);
    await send(a, "delete", one + FOR_GOOD).expect(404);

    const entries = await owner.auditEntry.findMany({
      where: { subjectId: created.body.id },
      orderBy: { createdAt: "asc" },
    });
    expect(entries.map((e) => [e.eventType, e.metadata])).toEqual([
      ["record.created", { kind }],
      ["record.updated", { kind, changedKeys: ["notes"] }],
      ["record.deleted", { kind }],
    ]);
  });

  it("saves nothing that was not said", async () => {
    const needed = name === "reason" ? least : { ...least, [name]: "Only this" };
    const { body } = await send(a, "post", path, needed).expect(201);
    const row = await owner.$queryRawUnsafe<{ row: Record<string, unknown> }[]>(
      `SELECT to_jsonb(t) AS row FROM "${kind[0]?.toUpperCase()}${kind.slice(1)}" t WHERE id = $1`,
      body.id,
    );
    const said = new Set([
      ...["id", "userId", "profileId", "source", "createdAt", "updatedAt", ...Object.keys(needed)],
      // What has no "nothing": how much is known of an empty date, and three defaults.
      ...["sensitivity", "sensitivityChosen", "verificationStatus", "setting"],
    ]);
    const filled = Object.entries(row[0]?.row ?? {})
      .filter(([key, value]) => value !== null && !said.has(key) && !key.endsWith("Precision"))
      .map(([key]) => key);
    expect(filled).toEqual([]);
    expect(body.sensitivity).toBe("standard");
    // The script may still look at it, because nobody asked the person.
    expect(row[0]?.row.sensitivityChosen).toBe(false);
    if (path === ALLERGIES) expect(body.severity).toBeNull();
    if (path === VISITS) expect(body.setting).toBe("unknown");

    // The status is asked, never assumed.
    const { status: _status, ...unsaid } = { ...needed } as Record<string, unknown>;
    const refused = await send(a, "post", path, unsaid).expect(400);
    expect(refused.body.error).toBe("validation_error");
    const unsure = await send(a, "post", path, { ...needed, status: "unknown" }).expect(201);
    expect(unsure.body.status).toBe("unknown");
  });

  it("empties each optional field, and leaves the others", async () => {
    const { body: record } = await send(a, "post", path, full).expect(201);
    const kept = [...Object.keys(least), name === "reason" ? "" : name, "sensitivity"];
    const optional = Object.keys(full).filter((f) => !kept.includes(f) && !/Precision$/.test(f));
    for (const field of optional) {
      const { body } = await send(a, "patch", `${path}/${record.id}`, { [field]: null }).expect(
        200,
      );
      expect(Reflect.get(body, field)).toBe(field === "setting" ? "unknown" : null);
      const others = Object.entries(body).filter(([key]) => !key.startsWith(field));
      const before = Object.fromEntries(
        Object.entries(record).filter(([key]) => !key.startsWith(field)),
      );
      expect(Object.fromEntries(others)).toEqual({ ...before, updatedAt: body.updatedAt });
      const again = await send(a, "patch", `${path}/${record.id}`, full).expect(200);
      expect(again.body).toMatchObject(full);
    }
    for (const field of kept.filter(Boolean)) {
      await send(a, "patch", `${path}/${record.id}`, { [field]: null }).expect(400);
    }
  });

  it("is out of reach for someone else", async () => {
    const { body } = await send(a, "post", path, full).expect(201);
    const one = `${path}/${body.id}`;
    const nobody = `${path}/00000000-0000-4000-8000-000000000000`;
    for (const method of ["get", "patch", "delete"] as const) {
      const change = method === "patch" ? { notes: "Mine now" } : undefined;
      const query = method === "delete" ? FOR_GOOD : "";
      const refused = await send(b, method, one + query, change).expect(404);
      // The same answer as for a record that does not exist.
      const missing = await send(b, method, nobody + query, change).expect(404);
      expect(refused.body).toEqual(missing.body);
    }
    expect((await send(b, "get", path).expect(200)).body).toEqual([]);
    await send(b, "get", `${path}?userId=${a.userId}`).expect(404);
    // Sending the owner's ID adds it to the sender's own records.
    const own = await send(b, "post", path, { ...full, userId: a.userId }).expect(201);
    expect(own.body.userId).toBe(b.userId);
    await send(b, "delete", `${path}/${own.body.id}${FOR_GOOD}`).expect(200);
    expect((await send(a, "get", one).expect(200)).body.notes).toBe(full.notes);
  });

  it("refuses what is too long, unknown or not visible", async () => {
    for (const wrong of [
      { notes: "x".repeat(2001) },
      { status: "entered_in_error" },
      { status: "gone" },
      { sensitivity: "highly_sensitive" },
      ...(name === "reason" ? [{ type: "visit" }] : [{ [name]: "" }, { [name]: " \u200b " }]),
    ]) {
      await send(a, "post", path, { ...full, ...wrong }).expect(400);
    }
  });
});

describe("a name that changes", () => {
  it.each([
    [ALLERGIES, "allergen", "Walnut"],
    [IMMUNIZATIONS, "name", "Measles"],
    [VISITS, "type", "vision"],
  ])("in %s takes its code with it", async (path, field, value) => {
    // eslint-disable-next-line security/detect-object-injection -- one of our own paths
    const full = FULL[path] ?? {};
    const { body } = await send(a, "post", path, full).expect(201);
    const same = await send(a, "patch", `${path}/${body.id}`, { [field]: body[field] }).expect(200);
    expect(same.body.code).toBe(full.code);
    const other = await send(a, "patch", `${path}/${body.id}`, { [field]: value }).expect(200);
    expect(other.body).toMatchObject({ [field]: value, code: null, codeSystem: null });
  });
});

describe("dates", () => {
  it.each([
    [ALLERGIES, "firstObserved", { allergen: "x", allergyType: "food", status: "active" }],
    [IMMUNIZATIONS, "administeredAt", { name: "x", status: "completed" }],
  ])("in %s stay as exact as they were said", async (path, field, least) => {
    for (const date of [
      { value: "2019", precision: "year" },
      { value: "2019-06", precision: "month" },
      { value: "2019-06-14", precision: "day" },
      null,
    ]) {
      const { body } = await send(a, "post", path, { ...least, [field]: date }).expect(201);
      expect(Reflect.get(body, field)).toEqual(date);
      const { body: later } = await send(a, "patch", `${path}/${body.id}`, { notes: "x" });
      expect(Reflect.get(later, field)).toEqual(date);
    }
    await send(a, "post", path, { ...least, [field]: { value: "2019", precision: "day" } }).expect(
      400,
    );
  });
});

describe("the time of a visit", () => {
  const visit = { type: "specialist", status: "finished" };

  it.each([
    ["2025-03-04T23:30:00-05:00", "2025-03-04T23:30:00.000-05:00"],
    ["2025-03-05T00:15:30.250+05:45", "2025-03-05T00:15:30.250+05:45"],
    ["2025-03-04T09:00:00+14:00", "2025-03-04T09:00:00.000+14:00"],
    ["2025-03-04T09:00:00Z", "2025-03-04T09:00:00.000Z"],
    ["2025-03-04T09:00:00+00:00", "2025-03-04T09:00:00.000Z"],
  ])("%s keeps its offset", async (startTime, expected) => {
    const { body } = await send(a, "post", VISITS, { ...visit, startTime }).expect(201);
    expect(body).toMatchObject({ startTime: expected, startTimePrecision: "time", endTime: null });
    const { body: later } = await send(a, "patch", `${VISITS}/${body.id}`, { notes: "x" });
    expect(later.startTime).toBe(expected);
  });

  it.each([
    ["year", "2019-01-01T00:00:00.000Z"],
    ["month", "2019-06-01T00:00:00.000Z"],
    ["day", "2019-06-14T00:00:00.000Z"],
  ])("can be known to the %s only", async (startTimePrecision, startTime) => {
    const sent = { startTime, startTimePrecision };
    const { body } = await send(a, "post", VISITS, { ...visit, ...sent }).expect(201);
    expect(body).toMatchObject(sent);
    const { body: later } = await send(a, "patch", `${VISITS}/${body.id}`, { notes: "x" });
    expect(later).toMatchObject(sent);
    // A full time takes the place of all of it.
    const exact = "2020-02-03T08:00:00.000+02:00";
    const { body: now } = await send(a, "patch", `${VISITS}/${body.id}`, { startTime: exact });
    expect(now).toMatchObject({ startTime: exact, startTimePrecision: "time" });
    const { body: back } = await send(a, "patch", `${VISITS}/${body.id}`, sent).expect(200);
    expect(back).toMatchObject(sent);
  });

  it.each([
    { startTime: "2019" },
    { startTime: "2019-06-14T09:00:00" },
    { startTime: "2019-02-30T09:00:00Z" },
    { startTime: "2019-06-14T09:00:00+14:30" },
    { startTime: "0001-01-01T00:00:00+05:00" },
    { startTime: "9999-12-31T23:00:00-05:00" },
    { startTime: "2019-06-14T09:00:00.000Z", startTimePrecision: "day" },
    { startTime: "2019-06-14T00:00:00.000Z", startTimePrecision: "year" },
    { startTime: "2019-01-01T00:00:00+05:00", startTimePrecision: "year" },
    { startTimePrecision: "year" },
  ])("is refused if it makes no sense: %j", async (time) => {
    const { body } = await send(a, "post", VISITS, { ...visit, ...time }).expect(400);
    expect(body.error).toBe("validation_error");
  });

  it("from before the offset was kept is still shown, in UTC", async () => {
    const { userId, profileId } = a;
    const { id } = await owner.encounter.create({
      data: {
        ...{ userId, profileId, source: "manual", type: "dental" },
        startTime: new Date("2025-03-04T14:30:00Z"),
      },
    });
    const { body } = await send(a, "get", `${VISITS}/${id}`).expect(200);
    expect(body.startTime).toBe("2025-03-04T14:30:00.000Z");
  });
});

describe("to FHIR and back", () => {
  const ref = { patientId: "20000000-0000-4000-8000-000000000001", region: "us" } as const;
  const isLoss = ({ kind }: { kind: string }) => kind === "missing" || kind === "needs_review";

  it.each([
    [ALLERGIES, FULL[ALLERGIES]],
    [ALLERGIES, { allergen: "Dust", allergyType: "environment", status: "active" }],
    [ALLERGIES, { ...FULL[ALLERGIES], severity: "unknown", reaction: null }],
    [ALLERGIES, { ...FULL[ALLERGIES], severity: "anaphylaxis" }],
  ])("%s %j", async (path, sent) => {
    const { body } = await send(a, "post", path, sent).expect(201);
    const { losses, ...back } = fromFhirAllergy(toFhirAllergy(body, ref));
    expect(body).toMatchObject(without(back));
    expect(losses.filter(isLoss)).toEqual([]);
  });

  it.each([
    [IMMUNIZATIONS, FULL[IMMUNIZATIONS]],
    [IMMUNIZATIONS, { name: "Flu", status: "not_done" }],
  ])("%s %j", async (path, sent) => {
    const { body } = await send(a, "post", path, sent).expect(201);
    const { losses, ...back } = fromFhirImmunization(toFhirImmunization(body, ref));
    expect(body).toMatchObject(without(back));
    expect(losses.filter(isLoss)).toEqual([]);
  });

  it.each([
    [VISITS, FULL[VISITS]],
    [VISITS, { type: "therapy", status: "planned" }],
    [
      VISITS,
      {
        ...{ type: "vision", status: "finished" },
        ...{ startTime: "2019-01-01T00:00:00.000Z", startTimePrecision: "year" },
      },
    ],
  ])("%s %j", async (path, sent) => {
    const { body } = await send(a, "post", path, sent).expect(201);
    const resource = toFhirEncounter(body, ref);
    // The day that the person wrote, not the one it was in London.
    if (sent === FULL[VISITS]) {
      expect(resource.period?.start).toBe("2025-03-04T23:30:00.000-05:00");
    }
    const { losses, ...back } = fromFhirEncounter(resource);
    expect(body).toMatchObject(without(back));
    expect(losses.filter(isLoss)).toEqual([]);
  });

  /** Whose it is comes from the importer, not from the record. */
  function without<T extends { subjectReference: unknown }>({ subjectReference: _, ...rest }: T) {
    return rest;
  }
});
