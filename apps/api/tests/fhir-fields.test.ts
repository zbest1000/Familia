// The columns that let records travel as FHIR, over HTTP and in the database.

import {
  fromFhirCondition,
  fromFhirMedication,
  toFhirCondition,
  toFhirMedication,
} from "@familia/fhir";
import { PrismaClient } from "@prisma/client";
import PDFDocument from "pdfkit";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";
import { FHIR_REGION } from "../src/health-records/fhir-region";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

type TestUser = Awaited<ReturnType<typeof createUser>>;
type Method = "get" | "post" | "patch" | "delete";

const CONDITIONS = "/health/conditions";
const MEDICATIONS = "/health/medications";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let a: TestUser;
let b: TestUser;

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

let requests = 0;

/** The app allows ten requests a minute from one address, so each comes from another. */
function nextAddress(): string {
  requests += 1;
  return `10.0.${requests >> 8}.${requests & 255}`;
}

function send(method: Method, path: string, body?: object) {
  const http = request(app.getHttpServer());
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  const sent = http[method](path).set("X-Forwarded-For", nextAddress());
  return sent.set("Authorization", `Bearer ${a.bearer}`).send(body);
}

const utc = (date: string) => new Date(`${date}T00:00:00.000Z`);
const today = () => new Date().toISOString().slice(0, 10);

describe("dates", () => {
  it.each([
    [{ value: "2019", precision: "year" }, "2019-01-01"],
    [{ value: "2019-06", precision: "month" }, "2019-06-01"],
    [{ value: "2019-06-14", precision: "day" }, "2019-06-14"],
  ])("keep what is known of %o, sent whole or as plain text", async (date, firstDay) => {
    for (const sent of [date, date.value]) {
      const condition = await send("post", CONDITIONS, {
        name: "Testitis",
        status: "resolved",
        onset: sent,
        resolved: sent,
      }).expect(201);
      expect(condition.body).toMatchObject({ onset: date, resolved: date });
      expect(
        await owner.condition.findUniqueOrThrow({ where: { id: condition.body.id } }),
      ).toMatchObject({
        onsetDate: utc(firstDay),
        onsetDatePrecision: date.precision,
        resolvedDate: utc(firstDay),
        resolvedDatePrecision: date.precision,
      });

      const body = { name: "Testamol", startDate: sent, stopDate: sent };
      const medication = await send("post", MEDICATIONS, body).expect(201);
      expect(medication.body).toMatchObject({ startDate: date, stopDate: date });
      const detail = await send("get", `${MEDICATIONS}/${medication.body.id}`).expect(200);
      expect(detail.body).toEqual(medication.body);
      const list = await send("get", MEDICATIONS).expect(200);
      expect(list.body).toContainEqual(medication.body);
    }
  });

  it("are accepted under the names older clients use", async () => {
    const { body } = await send("post", CONDITIONS, {
      name: "Testitis",
      onsetDate: "2018-02-03",
    }).expect(201);
    expect(body).toMatchObject({ onset: { value: "2018-02-03", precision: "day" } });
    expect(body).not.toHaveProperty("onsetDate");
    const changed = await send("patch", `${CONDITIONS}/${body.id}`, { resolvedDate: "2020-01-02" });
    expect(changed.body).toMatchObject({
      onset: { value: "2018-02-03", precision: "day" },
      resolved: { value: "2020-01-02", precision: "day" },
    });
  });

  it("change only when sent, and can be cleared", async () => {
    const { body } = await send("post", MEDICATIONS, {
      name: "Testamol",
      startDate: { value: "2019", precision: "year" },
      stopDate: { value: "2020-05", precision: "month" },
    }).expect(201);
    const one = `${MEDICATIONS}/${body.id}`;
    const renamed = await send("patch", one, { name: "Other" }).expect(200);
    expect(renamed.body).toMatchObject({ startDate: body.startDate, stopDate: body.stopDate });
    const day = { value: "2019-03-04", precision: "day" };
    const changed = await send("patch", one, { startDate: day, stopDate: null }).expect(200);
    expect(changed.body).toMatchObject({ startDate: day, stopDate: null });
  });

  it.each([
    { onset: "2019-13" },
    { onset: "2019-02-30" },
    { onset: "around 2019" },
    { onset: "" },
    { onset: "2019-06-14T10:00:00Z" },
    { onset: { value: "2019-06-14", precision: "year" } },
    { onset: { value: "2019-06-14T10:00:00.000Z", precision: "time" } },
    { onset: { value: "2019-06-14-15", precision: "day" } },
    { onsetDate: "0000" },
    { onset: "2019", onsetDate: "2018" },
    { resolved: null, resolvedDate: "2018" },
  ])("are refused when they make no sense: %j", async (dates) => {
    await send("post", CONDITIONS, { name: "Testitis", ...dates }).expect(400);
  });

  it("are stored only as the first moment of their period", async () => {
    const { userId, profileId } = a;
    const shared = { userId, profileId, source: "manual" };
    const condition = (onsetDate: Date | null, onsetDatePrecision: string) =>
      owner.condition.create({
        data: { ...shared, name: "x", status: "active", onsetDate, onsetDatePrecision },
      });
    await expect(condition(utc("2019-02-01"), "year")).rejects.toThrow("onsetDatePrecision_check");
    await expect(condition(null, "decade")).rejects.toThrow("onsetDatePrecision_check");
    await condition(null, "year");

    const visit = (startTime: Date, startTimePrecision?: string) =>
      owner.encounter.create({
        data: { ...shared, type: "other", startTime, startTimePrecision },
      });
    const time = new Date("2019-02-01T09:30:00Z");
    expect((await visit(time)).startTimePrecision).toBe("time");
    await visit(utc("2019-02-01"), "day");
    await expect(visit(time, "day")).rejects.toThrow("startTimePrecision_check");
  });
});

it("keeps 2019 as 2019 after saving, exporting and importing again", async () => {
  const onset = { value: "2019", precision: "year" };
  const saved = await send("post", CONDITIONS, { name: "Testitis", onset }).expect(201);
  const ref = { patientId: a.profileId, region: FHIR_REGION };
  const resource = toFhirCondition(saved.body, ref);
  expect(resource).toMatchObject({
    onsetDateTime: "2019",
    subject: { reference: `Patient/${a.profileId}` },
  });
  expect(resource.meta?.profile?.join()).toContain("/us/core/");
  const { losses: _losses, subjectReference: _subject, ...input } = fromFhirCondition(resource);
  expect(input).toMatchObject({ name: "Testitis", onset, verificationStatus: "unconfirmed" });

  const stopDate = { value: "2021-06", precision: "month" };
  const medicine = { name: "Testamol", status: "stopped", startDate: onset, stopDate };
  const medication = await send("post", MEDICATIONS, medicine).expect(201);
  expect(fromFhirMedication(toFhirMedication(medication.body, ref))).toMatchObject(medicine);
});

describe("statuses and codes", () => {
  it("accept inactive conditions and stopped medicines", async () => {
    const condition = { name: "Testitis", status: "inactive" };
    expect((await send("post", CONDITIONS, condition).expect(201)).body.status).toBe("inactive");
    const { body } = await send("post", MEDICATIONS, { name: "Testamol" }).expect(201);
    const one = `${MEDICATIONS}/${body.id}`;
    const stopped = await send("patch", one, { status: "stopped" }).expect(200);
    // Nobody said when, so no date is made up.
    expect(stopped.body).toMatchObject({ status: "stopped", stopDate: null });
    await send("patch", one, { status: "ended" }).expect(400);
  });

  it("allow a code system of 255 characters", async () => {
    const codeSystem = `http://example.org/${"x".repeat(236)}`;
    for (const path of [CONDITIONS, MEDICATIONS]) {
      const { body } = await send("post", path, { name: "x", codeSystem, code: "1" }).expect(201);
      expect(body).toMatchObject({ codeSystem, code: "1" });
      await send("post", path, { name: "x", codeSystem: `${codeSystem}y` }).expect(400);
    }
  });
});

describe("removing a record", () => {
  const removed = async (path: string, record: object) => {
    const { body } = await send("post", path, { name: "x", ...record }).expect(201);
    await send("delete", `${path}/${body.id}`).expect(200);
    return (await send("get", `${path}/${body.id}`).expect(200)).body;
  };
  const year = { value: "2019", precision: "year" };

  it("ends what was still going on, today", async () => {
    const date = { value: today(), precision: "day" };
    // A year already entered must not leave its precision behind.
    expect(await removed(MEDICATIONS, { stopDate: year })).toMatchObject({
      status: "completed",
      stopDate: date,
    });
    expect(await removed(CONDITIONS, { resolved: year })).toMatchObject({
      status: "resolved",
      resolved: date,
    });
  });

  it("leaves how and when something ended as it was", async () => {
    for (const status of ["stopped", "completed"]) {
      const record = { status, stopDate: year };
      expect(await removed(MEDICATIONS, record)).toMatchObject(record);
    }
    for (const status of ["resolved", "inactive", "in_remission"]) {
      expect(await removed(CONDITIONS, { status, resolved: year })).toMatchObject({
        status: "resolved",
        resolved: year,
      });
    }
  });

  it("dates the end of an inactive condition that has no end date", async () => {
    const date = { value: today(), precision: "day" };
    for (const status of ["inactive", "in_remission"]) {
      expect(await removed(CONDITIONS, { status })).toMatchObject({
        status: "resolved",
        resolved: date,
      });
    }
  });
});

it("never returns or logs the imported FHIR resource", async () => {
  const secret = "Zebrafever";
  const { userId, profileId } = a;
  const imported = {
    userId,
    profileId,
    name: "Imported",
    status: "active",
    source: "fhir_import",
    sourceSystem: "https://hospital.example.org",
    sourceRecordId: "c-1",
    sourceUpdatedAt: utc("2026-01-02"),
    fhirOriginal: { note: [{ text: secret }] },
  };
  const written: string[] = [];
  const spies = [process.stdout, process.stderr].map((stream) =>
    vi.spyOn(stream, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    }),
  );
  try {
    const { id: conditionId } = await owner.condition.create({ data: imported });
    const { id: medicationId } = await owner.medication.create({ data: imported });
    for (const [path, id] of [
      [CONDITIONS, conditionId],
      [MEDICATIONS, medicationId],
    ]) {
      const one = `${path}/${id}`;
      const list = await send("get", path).expect(200);
      expect(list.body).toContainEqual(
        expect.objectContaining({
          id,
          sourceSystem: imported.sourceSystem,
          sourceRecordId: "c-1",
          sourceUpdatedAt: "2026-01-02T00:00:00.000Z",
        }),
      );
      const detail = await send("get", one).expect(200);
      const changed = await send("patch", one, { notes: "x" }).expect(200);
      // Cannot be written through the API either.
      const sneaky = { name: "x", fhirOriginal: { a: secret }, sourceSystem: "x" };
      const created = await send("post", path, sneaky).expect(201);
      expect(created.body.sourceSystem).toBeNull();
      const removed = await send("delete", one).expect(200);
      for (const { text } of [list, detail, changed, created, removed]) {
        expect(text).not.toContain("fhirOriginal");
        expect(text).not.toContain(secret);
      }
    }
    await send("post", "/exports/doctor-packet", {}).expect(201);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  expect(written.join("")).not.toContain(secret);
  const audit = await owner.auditEntry.findMany({ where: { targetUserId: userId } });
  expect(JSON.stringify(audit)).not.toContain(secret);
});

it("keeps one row for each record of a source, and any number typed by hand", async () => {
  const userDb = app.get(UserDbService);
  const base = (user: TestUser) => ({
    userId: user.userId,
    profileId: user.profileId,
    source: "manual",
  });
  const from = (sourceRecordId: string) => ({ sourceSystem: "s", sourceRecordId });
  const add = (user: TestUser, origin: object = {}) =>
    userDb.run(user.userId, async (tx) => {
      const data = { ...base(user), ...origin };
      await tx.condition.create({ data: { ...data, name: "x", status: "active" } });
      await tx.medication.create({ data: { ...data, name: "x", status: "active" } });
      await tx.allergy.create({
        data: { ...data, allergen: "x", allergyType: "food", severity: "mild" },
      });
      await tx.immunization.create({ data: { ...data, name: "x" } });
      await tx.encounter.create({ data: { ...data, type: "other" } });
    });
  await add(a);
  await add(a);
  await add(a, from("1"));
  await add(a, from("2"));
  await add(b, from("1"));

  const again = { ...base(a), ...from("1") };
  const run = <T>(fn: Parameters<typeof userDb.run<T>>[1]) => userDb.run(a.userId, fn);
  const name = { name: "x", status: "active" };
  const attempts = [
    () => run((tx) => tx.condition.create({ data: { ...again, ...name } })),
    () => run((tx) => tx.medication.create({ data: { ...again, ...name } })),
    () =>
      run((tx) =>
        tx.allergy.create({
          data: { ...again, allergen: "x", allergyType: "food", severity: "mild" },
        }),
      ),
    () => run((tx) => tx.immunization.create({ data: { ...again, name: "x" } })),
    () => run((tx) => tx.encounter.create({ data: { ...again, type: "other" } })),
  ];
  for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "P2002" });
});

it("prints only the known part of a date in the doctor packet", async () => {
  const { userId, profileId } = b;
  const shared = { userId, profileId, source: "manual" };
  await owner.condition.create({
    data: {
      ...shared,
      name: "Testitis",
      status: "active",
      onsetDate: utc("2019-01-01"),
      onsetDatePrecision: "year",
    },
  });
  await owner.encounter.createMany({
    data: [
      {
        ...shared,
        type: "dental",
        startTime: utc("2020-05-01"),
        startTimePrecision: "month",
      },
      { ...shared, type: "vision", startTime: new Date("2021-02-03T09:30:00Z") },
    ],
  });
  const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
  try {
    await request(app.getHttpServer())
      .post("/exports/doctor-packet")
      .set("Authorization", `Bearer ${b.bearer}`)
      .send({})
      .expect(201);
    const lines = text.mock.calls.map(([line]) => line);
    expect(lines).toEqual(
      expect.arrayContaining([
        "• Testitis  ·  onset 2019  ·  reported by patient",
        "• 2020-05  ·  dental  ·  reported by patient",
        "• 2021-02-03  ·  vision  ·  reported by patient",
      ]),
    );
  } finally {
    text.mockRestore();
  }
});

it("lists only what is current and not denied in the doctor packet", async () => {
  const user = await createUser(db, "packet@example.com");
  const shared = { userId: user.userId, profileId: user.profileId, source: "fhir_import" };
  const verifications = [
    "unconfirmed",
    "provisional",
    "differential",
    "confirmed",
    "refuted",
    "entered_in_error",
    "unknown",
  ];
  const statuses = ["active", "inactive", "resolved", "unknown"];
  const each = statuses.flatMap((status) =>
    verifications.map((verificationStatus) => ({ ...shared, status, verificationStatus })),
  );
  const nameOf = (r: { status: string; verificationStatus: string }) =>
    `${r.status}/${r.verificationStatus}`;
  // Allergies have no provisional or differential.
  const allergies = each.filter((r) => !/provisional|differential/.test(r.verificationStatus));
  await owner.allergy.createMany({
    data: allergies.map((r) => ({
      ...r,
      allergen: nameOf(r),
      allergyType: "drug",
      severity: "severe",
    })),
  });
  await owner.condition.createMany({ data: each.map((r) => ({ ...r, name: `c:${nameOf(r)}` })) });
  await owner.medication.createMany({
    data: ["active", "paused", "completed", "stopped", "unknown"].map((status) => ({
      ...shared,
      status,
      name: `m:${status}`,
    })),
  });
  await owner.encounter.createMany({
    data: ["finished", "in_progress", "planned", "cancelled", "entered_in_error"].map((status) => ({
      ...shared,
      status,
      type: `v:${status}`,
    })),
  });

  const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
  try {
    await request(app.getHttpServer())
      .post("/exports/doctor-packet")
      .set("Authorization", `Bearer ${user.bearer}`)
      .send({})
      .expect(201);
    const lines = text.mock.calls.map(([line]) => line).filter((line) => line.startsWith("•"));
    // Every allergy that is not denied is there: a doctor decides whether it still matters.
    expect(lines).toEqual([
      "• active/confirmed  (severe)",
      "• active/unconfirmed  (severe)  ·  unconfirmed",
      "• active/unknown  (severe)  ·  confirmation not stated",
      "• inactive/confirmed  (severe)  ·  marked inactive",
      "• inactive/unconfirmed  (severe)  ·  unconfirmed  ·  marked inactive",
      "• inactive/unknown  (severe)  ·  confirmation not stated  ·  marked inactive",
      "• resolved/confirmed  (severe)  ·  marked resolved",
      "• resolved/unconfirmed  (severe)  ·  unconfirmed  ·  marked resolved",
      "• resolved/unknown  (severe)  ·  confirmation not stated  ·  marked resolved",
      "• unknown/confirmed  (severe)  ·  status not stated",
      "• unknown/unconfirmed  (severe)  ·  unconfirmed  ·  status not stated",
      "• unknown/unknown  (severe)  ·  confirmation not stated  ·  status not stated",
      "• m:active",
      "• m:unknown  ·  status not stated",
      "• c:active/confirmed",
      "• c:active/differential  ·  one of several possible diagnoses",
      "• c:active/provisional  ·  provisional diagnosis",
      "• c:active/unconfirmed  ·  unconfirmed",
      "• c:active/unknown  ·  confirmation not stated",
      "• c:unknown/confirmed  ·  status not stated",
      "• c:unknown/differential  ·  one of several possible diagnoses  ·  status not stated",
      "• c:unknown/provisional  ·  provisional diagnosis  ·  status not stated",
      "• c:unknown/unconfirmed  ·  unconfirmed  ·  status not stated",
      "• c:unknown/unknown  ·  confirmation not stated  ·  status not stated",
      "• —  ·  v:finished",
      "• —  ·  v:in_progress",
    ]);
  } finally {
    text.mockRestore();
  }
});

describe("the sections of the doctor packet", () => {
  const SECTIONS = ["Allergies", "Active medications", "Active conditions", "Recent visits"];
  const LEFT_OUT = {
    includeAllergies: false,
    includeMedications: false,
    includeConditions: false,
    includeRecentEncounters: false,
  };

  /** What is printed under each heading. */
  async function printed(user: TestUser, body: object = {}) {
    const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
    try {
      await request(app.getHttpServer())
        .post("/exports/doctor-packet")
        .set("X-Forwarded-For", nextAddress())
        .set("Authorization", `Bearer ${user.bearer}`)
        .send(body)
        .expect(201);
      const lines = text.mock.calls.map(([line]) => line);
      const starts = SECTIONS.map((title) => lines.indexOf(title));
      expect(starts).not.toContain(-1);
      // The footer is the last line.
      const ends = [...starts.slice(1), lines.length - 1];
      return Object.fromEntries(
        SECTIONS.map((title, i) => [title, lines.slice(Number(starts.at(i)) + 1, ends.at(i))]),
      );
    } finally {
      text.mockRestore();
    }
  }

  const all = (line: string) => Object.fromEntries(SECTIONS.map((title) => [title, [line]]));

  /** One record of each kind, with the values given for that kind. */
  async function addOneOfEach(
    user: TestUser,
    source: string,
    values: { allergy?: object; condition?: object; medication?: object; encounter?: object },
  ) {
    const shared = { userId: user.userId, profileId: user.profileId, source };
    await owner.allergy.create({
      data: { ...shared, allergen: "x", allergyType: "food", severity: "mild", ...values.allergy },
    });
    await owner.condition.create({
      data: { ...shared, name: "x", status: "active", ...values.condition },
    });
    await owner.medication.create({
      data: { ...shared, name: "x", status: "active", ...values.medication },
    });
    await owner.encounter.create({ data: { ...shared, type: "x", ...values.encounter } });
  }

  it("say nothing is on file only when that is so", async () => {
    const user = await createUser(db, "packet-empty@example.com");
    // Someone else's records do not count.
    expect(await printed(user)).toEqual(all("None on file."));
  });

  it("say when they were left out, with or without records", async () => {
    const user = await createUser(db, "packet-left-out@example.com");
    expect(await printed(user, LEFT_OUT)).toEqual(all("Not included in this packet."));
    await addOneOfEach(user, "manual", {});
    expect(await printed(user, LEFT_OUT)).toEqual(all("Not included in this packet."));
  });

  it.each(Object.keys(LEFT_OUT))("are left out one by one: %s", async (option) => {
    const user = await createUser(db, `packet-${option.toLowerCase()}@example.com`);
    const texts = Object.values(await printed(user, { [option]: false })).flat();
    const place = Object.keys(LEFT_OUT).indexOf(option);
    expect(texts).toEqual(
      SECTIONS.map((_, i) => (i === place ? "Not included in this packet." : "None on file.")),
    );
  });

  it.each([
    [
      "refuted or did not happen",
      {
        allergy: { verificationStatus: "refuted" },
        condition: { verificationStatus: "refuted" },
        medication: { status: "stopped" },
        encounter: { status: "cancelled" },
      },
    ],
    [
      "entered in error",
      {
        allergy: { verificationStatus: "entered_in_error" },
        condition: { verificationStatus: "entered_in_error" },
        medication: { status: "completed" },
        encounter: { status: "entered_in_error" },
      },
    ],
    [
      "not current",
      {
        // An allergy that has ended is still printed, so only a denied one leaves nothing.
        allergy: { status: "resolved", verificationStatus: "refuted" },
        condition: { status: "in_remission" },
        medication: { status: "paused" },
        encounter: { status: "planned" },
      },
    ],
  ])("do not say that nothing is on file when all records are %s", async (what, values) => {
    const user = await createUser(db, `packet-${what.replaceAll(" ", "-")}@example.com`);
    await addOneOfEach(user, "fhir_import", values);
    expect(await printed(user)).toEqual(all("No current entries."));
  });

  it("say who reported a record that nobody confirmed", async () => {
    const marks = async (source: string) => {
      const user = await createUser(db, `packet-${source}@example.com`);
      await addOneOfEach(user, source, {});
      const sections = await printed(user);
      return SECTIONS.map((title) => sections[title]?.[0]);
    };
    const lines = (mark: string, other = mark) => [
      `• x  (mild)${mark}`,
      `• x${other}`,
      `• x${mark}`,
      `• —  ·  x${other}`,
    ];
    expect(await marks("manual")).toEqual(lines("  ·  reported by patient"));
    expect(await marks("ocr_extracted_pending")).toEqual(
      lines("  ·  read from a document, not checked"),
    );
    // Medicines and visits do not say whether they are confirmed.
    expect(await marks("fhir_import")).toEqual(lines("  ·  unconfirmed", ""));
    expect(await marks("ocr_extracted_reviewed")).toEqual(lines("  ·  unconfirmed", ""));
  });
});
