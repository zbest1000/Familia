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
import { fhirRegion } from "../src/health-records/fhir-region";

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
  const ref = { patientId: a.profileId, region: fhirRegion("US") };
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

describe("changing a part of a record", () => {
  const year = { value: "2019", precision: "year" };
  const code = { codeSystem: "http://example.org/codes", code: "1" };
  const noCode = { codeSystem: null, code: null };
  const noDose = { doseValue: null, doseUnit: null };
  const planned = { value: "2090", precision: "year" };

  it.each<[string, string, object, object, object]>([
    [
      "clears the coded dose when its text changes",
      MEDICATIONS,
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg" },
      { doseText: "20 mg" },
      { doseText: "20 mg", ...noDose },
    ],
    [
      "takes the coded dose that comes with a new text",
      MEDICATIONS,
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg" },
      { doseText: "20 mg", doseValue: 20, doseUnit: "mg" },
      { doseText: "20 mg", doseValue: 20, doseUnit: "mg" },
    ],
    [
      "clears the text when the coded dose changes",
      MEDICATIONS,
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg" },
      { doseValue: 20 },
      { doseText: null, doseValue: 20, doseUnit: "mg" },
    ],
    [
      "keeps the coded dose when a blank text comes",
      MEDICATIONS,
      { doseValue: 10, doseUnit: "mg" },
      { doseText: " \u200b" },
      { doseValue: 10, doseUnit: "mg" },
    ],
    [
      "keeps the coded dose when only the spaces around its text change",
      MEDICATIONS,
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg" },
      { doseText: "10 mg " },
      { doseValue: 10, doseUnit: "mg" },
    ],
    [
      "clears the text when a number comes with another unit",
      MEDICATIONS,
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg" },
      { doseValue: 10, doseUnit: "g" },
      { doseText: null, doseValue: 10, doseUnit: "g" },
    ],
    [
      "keeps both when nothing about the dose changes",
      MEDICATIONS,
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg" },
      { doseText: "10 mg", frequencyText: "daily" },
      { doseText: "10 mg", doseValue: 10, doseUnit: "mg", frequencyText: "daily" },
    ],
    [
      "clears the stop date when it is taken again",
      MEDICATIONS,
      { status: "stopped", stopDate: year },
      { status: "active" },
      { status: "active", stopDate: null },
    ],
    [
      "takes a stop date that comes with that",
      MEDICATIONS,
      { status: "completed", stopDate: year },
      { status: "paused", stopDate: "2030" },
      { status: "paused", stopDate: { value: "2030", precision: "year" } },
    ],
    [
      "keeps the planned stop date of a paused medicine",
      MEDICATIONS,
      { status: "paused", stopDate: planned },
      { status: "active" },
      { status: "active", stopDate: planned },
    ],
    [
      "clears a stop date that has passed when a paused medicine is taken again",
      MEDICATIONS,
      { status: "paused", stopDate: year },
      { status: "active" },
      { status: "active", stopDate: null },
    ],
    [
      "keeps the planned stop date of a stopped medicine that is taken again",
      MEDICATIONS,
      { status: "stopped", stopDate: planned },
      { status: "active" },
      { status: "active", stopDate: planned },
    ],
    [
      "keeps the planned end of a condition that is back",
      CONDITIONS,
      { status: "in_remission", resolved: planned },
      { status: "active" },
      { status: "active", resolved: planned },
    ],
    [
      "ends a medicine today that was to end later",
      MEDICATIONS,
      { status: "active", stopDate: planned },
      { status: "stopped" },
      { status: "stopped", stopDate: { value: today(), precision: "day" } },
    ],
    [
      "ends a condition today that was to end later",
      CONDITIONS,
      { status: "active", resolved: planned },
      { status: "resolved" },
      { status: "resolved", resolved: { value: today(), precision: "day" } },
    ],
    [
      "gives no end date to what ends without one",
      MEDICATIONS,
      { status: "active" },
      { status: "stopped" },
      { status: "stopped", stopDate: null },
    ],
    [
      "clears the end of a condition that is back",
      CONDITIONS,
      { status: "in_remission", resolved: year },
      { status: "active" },
      { status: "active", resolved: null },
    ],
    [
      "clears the code of another medicine",
      MEDICATIONS,
      { name: "Testol", genericName: "testolum", ...code },
      { name: "Testrin" },
      { name: "Testrin", genericName: null, ...noCode },
    ],
    [
      "takes the generic name that comes with another medicine",
      MEDICATIONS,
      { name: "Testol", genericName: "testolum" },
      { name: "Testrin", genericName: "testrinum" },
      { name: "Testrin", genericName: "testrinum" },
    ],
    [
      "keeps the generic name with the same name",
      MEDICATIONS,
      { name: "Testol", genericName: "testolum" },
      { name: "Testol", notes: "n" },
      { name: "Testol", genericName: "testolum" },
    ],
    [
      "clears the code of another condition",
      CONDITIONS,
      { name: "Testitis", ...code },
      { name: "Testosis" },
      { name: "Testosis", ...noCode },
    ],
    [
      "keeps the code with the same name",
      CONDITIONS,
      { name: "Testitis", ...code },
      { name: "Testitis", severity: "mild" },
      { name: "Testitis", severity: "mild", ...code },
    ],
  ])("%s", async (_what, path, before, change, after) => {
    const { body } = await send("post", path, { name: "x", ...before }).expect(201);
    const changed = await send("patch", `${path}/${body.id}`, change).expect(200);
    expect(changed.body).toMatchObject(after);
  });

  describe("never leaves two doses that disagree, or none", () => {
    const TEN_MG = { doseText: "10 mg", doseValue: 10, doseUnit: "mg" };
    const TABLETS = { doseText: "two tablets" };
    const doseOf = ({ doseText, doseValue, doseUnit }: Record<string, unknown>) => ({
      doseText,
      doseValue,
      doseUnit,
    });
    /** Straight into the database, because an import can bring doses that we refuse. */
    const add = async (dose: object) => {
      const { userId, profileId } = a;
      const { id } = await owner.medication.create({
        data: { userId, profileId, name: "Testol", status: "active", source: "manual", ...dose },
      });
      return (await send("get", `${MEDICATIONS}/${id}`).expect(200)).body;
    };

    /** What a doctor reads in the packet, and another system in the export. */
    async function asSent(id: string) {
      const { body } = await send("get", `${MEDICATIONS}/${id}`).expect(200);
      const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
      let line: string | undefined;
      try {
        const name = `Testol ${id}`;
        await owner.medication.update({ where: { id }, data: { name } });
        await send("post", "/exports/doctor-packet", {}).expect(201);
        line = text.mock.calls.map(([printed]) => printed).find((l) => l.startsWith(`• ${name}`));
      } finally {
        text.mockRestore();
      }
      const ref = { patientId: a.profileId, region: fhirRegion("US") };
      return {
        pdf: line?.split("  ·  ").slice(1, -1),
        fhir: toFhirMedication(body, ref).dosage?.[0],
      };
    }
    const quantity = (value: number, unit: string) => [{ doseQuantity: { value, unit } }];

    it.each<[string, object, object, object, string, object]>([
      [
        "10 mg, then only another unit",
        TEN_MG,
        { doseUnit: "g" },
        { doseText: null, doseValue: 10, doseUnit: "g" },
        "10 g",
        { doseAndRate: quantity(10, "g") },
      ],
      [
        "10 mg, then only another number",
        TEN_MG,
        { doseValue: 20 },
        { doseText: null, doseValue: 20, doseUnit: "mg" },
        "20 mg",
        { doseAndRate: quantity(20, "mg") },
      ],
      [
        "10 mg, then another unit with the old text",
        TEN_MG,
        { doseText: "10 mg", doseUnit: "g" },
        { doseText: null, doseValue: 10, doseUnit: "g" },
        "10 g",
        { doseAndRate: quantity(10, "g") },
      ],
      [
        "a number whose unit comes later",
        { doseText: "ten", doseValue: 10 },
        { doseUnit: "mg" },
        { doseText: null, doseValue: 10, doseUnit: "mg" },
        "10 mg",
        { doseAndRate: quantity(10, "mg") },
      ],
      [
        "a text, then a whole coded dose",
        { doseText: "two tablets" },
        { doseValue: 10, doseUnit: "mg" },
        { doseText: null, doseValue: 10, doseUnit: "mg" },
        "10 mg",
        { doseAndRate: quantity(10, "mg") },
      ],
      [
        "a text and a coded dose together",
        TEN_MG,
        { doseText: "two tablets", doseValue: 20, doseUnit: "mg" },
        { doseText: "two tablets", doseValue: 20, doseUnit: "mg" },
        "two tablets",
        { text: "two tablets", doseAndRate: quantity(20, "mg") },
      ],
      [
        "10 mg, then another text",
        TEN_MG,
        { doseText: "two tablets" },
        { doseText: "two tablets", doseValue: null, doseUnit: null },
        "two tablets",
        { text: "two tablets" },
      ],
      [
        "a text, then empty fields for the number's unit",
        { doseText: "two tablets" },
        { doseText: "two tablets", doseUnit: "", notes: "n" },
        { doseText: "two tablets", doseValue: null },
        "two tablets",
        { text: "two tablets" },
      ],
    ])("%s", async (_what, before, change, after, pdf, fhir) => {
      const { id } = await add(before);
      const { body } = await send("patch", `${MEDICATIONS}/${id}`, change).expect(200);
      expect(body).toMatchObject(after);
      expect(await asSent(id)).toEqual({ pdf: [pdf], fhir });
    });

    it.each<[string, object, object, string]>([
      ["a text and only a unit", { doseText: "two tablets" }, { doseUnit: "mg" }, "doseUnit"],
      ["a text and only a number", { doseText: "two tablets" }, { doseValue: 10 }, "doseValue"],
      ["no dose and only a unit", {}, { doseUnit: "mg" }, "doseUnit"],
      ["a number and an empty unit", {}, { doseValue: 10, doseUnit: " " }, "doseValue"],
      ["another text with only a number", TEN_MG, { ...TABLETS, doseValue: 20 }, "doseValue"],
      ["another text with only a unit", TEN_MG, { ...TABLETS, doseUnit: "mg" }, "doseUnit"],
      [
        "a text and a coded dose that differ",
        TEN_MG,
        { doseText: "10 mg", doseValue: 20, doseUnit: "mg" },
        "doseText",
      ],
      [
        "a text and a coded dose that differ a thousandfold",
        {},
        { doseText: "10 mg", doseValue: 10, doseUnit: "g" },
        "doseText",
      ],
      ["10 mg without its unit", TEN_MG, { doseUnit: "" }, "doseUnit"],
      ["the only text made empty", { doseText: "two tablets" }, { doseText: " " }, "doseText"],
    ])("refuses %s", async (_what, before, change, field) => {
      const saved = await add(before);
      const sent = { ...change, notes: "n" };
      const { body } = await send("patch", `${MEDICATIONS}/${saved.id}`, sent).expect(400);
      expect(body).toMatchObject({ error: "validation_error", issues: [{ path: [field] }] });
      expect(body.issues).toHaveLength(1);
      const { body: now } = await send("get", `${MEDICATIONS}/${saved.id}`).expect(200);
      expect(now).toEqual(saved);
    });

    it.each<[string, object, string]>([
      ["only a number", { doseValue: 10 }, "doseValue"],
      ["only a unit", { doseUnit: "mg" }, "doseUnit"],
      ["a text and only a number", { ...TABLETS, doseValue: 10 }, "doseValue"],
      ["a text and only a unit", { ...TABLETS, doseUnit: "mg" }, "doseUnit"],
      ["two doses that differ", { ...TEN_MG, doseValue: 20 }, "doseText"],
    ])("refuses a new medicine with %s", async (_what, dose, field) => {
      const name = `Testol ${field} ${JSON.stringify(dose)}`;
      const { body } = await send("post", MEDICATIONS, { name, ...dose }).expect(400);
      expect(body).toMatchObject({ error: "validation_error", issues: [{ path: [field] }] });
      expect(await owner.medication.count({ where: { name } })).toBe(0);
    });

    it("two changes at the same time", async () => {
      const { id } = await add(TEN_MG);
      const patch = (change: object) => send("patch", `${MEDICATIONS}/${id}`, change);
      const unit = await owner.$transaction(async (tx) => {
        // As a change of the text to "20 mg" that is not finished yet
        await tx.medication.update({
          where: { id },
          data: { doseText: "20 mg", doseValue: null, doseUnit: null },
        });
        const waiting = patch({ doseUnit: "g" }).then((answer) => answer);
        await new Promise((done) => setTimeout(done, 500));
        return { waiting };
      });
      expect((await unit.waiting).status).toBe(400);
      const { body } = await send("get", `${MEDICATIONS}/${id}`).expect(200);
      expect(doseOf(body)).toEqual({ doseText: "20 mg", doseValue: null, doseUnit: null });
    });
  });

  it("does not take a name that nobody can see", async () => {
    for (const path of [CONDITIONS, MEDICATIONS]) {
      const { body } = await send("post", path, { name: "  Testol " }).expect(201);
      expect(body.name).toBe("Testol");
      for (const name of ["", "   ", "\u00a0\t", "\u200b", " \u2060\u00ad "]) {
        await send("post", path, { name }).expect(400);
        await send("patch", `${path}/${body.id}`, { name }).expect(400);
      }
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
    for (const status of ["active", "paused", "unknown"]) {
      expect(await removed(MEDICATIONS, { status })).toMatchObject({
        status: "completed",
        stopDate: date,
      });
    }
    for (const status of ["active", "unknown"]) {
      expect(await removed(CONDITIONS, { status })).toMatchObject({
        status: "resolved",
        resolved: date,
      });
    }
  });

  it("keeps an end date that somebody gave", async () => {
    for (const status of ["active", "paused", "unknown", "stopped", "completed"]) {
      expect(await removed(MEDICATIONS, { status, stopDate: year })).toMatchObject({
        status: status === "stopped" ? "stopped" : "completed",
        stopDate: year,
      });
    }
    for (const status of ["active", "unknown", "resolved", "inactive", "in_remission"]) {
      expect(await removed(CONDITIONS, { status, resolved: year })).toMatchObject({
        status: "resolved",
        resolved: year,
      });
    }
  });

  it("ends today what was to end later", async () => {
    const date = { value: today(), precision: "day" };
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    for (const later of [tomorrow, "2090-01", "2090"]) {
      expect(await removed(MEDICATIONS, { stopDate: later })).toMatchObject({ stopDate: date });
      expect(await removed(CONDITIONS, { resolved: later })).toMatchObject({ resolved: date });
    }
    // This year and month have begun, so they may well be right.
    for (const now of [today(), today().slice(0, 7), today().slice(0, 4)]) {
      const kept = { value: now };
      expect(await removed(MEDICATIONS, { stopDate: now })).toMatchObject({ stopDate: kept });
      expect(await removed(CONDITIONS, { resolved: now })).toMatchObject({ resolved: kept });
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
  const marker = "Zebrafever";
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
    fhirOriginal: { note: [{ text: marker }] },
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
      const sneaky = { name: "x", fhirOriginal: { a: marker }, sourceSystem: "x" };
      const created = await send("post", path, sneaky).expect(201);
      expect(created.body.sourceSystem).toBeNull();
      const removed = await send("delete", one).expect(200);
      for (const { text } of [list, detail, changed, created, removed]) {
        expect(text).not.toContain("fhirOriginal");
        expect(text).not.toContain(marker);
      }
    }
    await send("post", "/exports/doctor-packet", {}).expect(201);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  expect(written.join("")).not.toContain(marker);
  const audit = await owner.auditEntry.findMany({ where: { targetUserId: userId } });
  expect(JSON.stringify(audit)).not.toContain(marker);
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
  await owner.condition.createMany({
    data: [
      { name: "Testitis", onsetDate: utc("2019-01-01"), onsetDatePrecision: "year" },
      { name: "Testosis", onsetDate: utc("2020-05-01"), onsetDatePrecision: "month" },
      { name: "Testemia", onsetDate: utc("2021-02-03"), onsetDatePrecision: "day" },
    ].map((condition) => ({ ...shared, ...condition, status: "active" })),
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
        "• Testosis  ·  onset 2020-05  ·  reported by patient",
        "• Testemia  ·  onset 2021-02-03  ·  reported by patient",
      ]),
    );
  } finally {
    text.mockRestore();
  }
});

it("prints nothing about what the person did not say", async () => {
  const user = await createUser(db, "packet-not-said@example.com");
  const send = (path: string, body: object) =>
    request(app.getHttpServer())
      .post(path)
      .set("Authorization", `Bearer ${user.bearer}`)
      .send(body)
      .expect(201);
  expect((await send("/health/medications", { name: "Testol" })).body.frequencyText).toBeNull();
  await send("/health/medications", { name: "Testrin", frequencyText: "once daily" });
  expect((await send("/health/conditions", { name: "Testitis" })).body.severity).toBeNull();
  // What another system sends when it does not know. The word alone could be read
  // as something about the condition itself.
  await send("/health/conditions", { name: "Testemia", severity: "unknown" });
  await send("/health/conditions", { name: "Testosis", severity: "mild" });
  const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
  try {
    await send("/exports/doctor-packet", {});
    const lines = text.mock.calls.map(([line]) => line).filter((line) => line.startsWith("•"));
    expect(lines).toEqual([
      "• Testol  ·  reported by patient",
      "• Testrin  ·  once daily  ·  reported by patient",
      "• Testemia  ·  reported by patient",
      "• Testitis  ·  reported by patient",
      "• Testosis  ·  mild  ·  reported by patient",
    ]);
  } finally {
    text.mockRestore();
  }
});

it("lists only what is current and not denied in the doctor packet, and no allergies or visits", async () => {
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
  const statuses = ["active", "inactive", "resolved", "in_remission", "unknown"];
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
    expect(lines).toEqual([
      "• m:active",
      "• m:paused  ·  paused",
      "• m:unknown  ·  status not stated",
      "• c:active/confirmed",
      "• c:active/differential  ·  one of several possible diagnoses",
      "• c:active/provisional  ·  provisional diagnosis",
      "• c:active/unconfirmed  ·  unconfirmed",
      "• c:active/unknown  ·  confirmation not stated",
      "• c:in_remission/confirmed  ·  in remission",
      "• c:in_remission/differential  ·  in remission  ·  one of several possible diagnoses",
      "• c:in_remission/provisional  ·  in remission  ·  provisional diagnosis",
      "• c:in_remission/unconfirmed  ·  in remission  ·  unconfirmed",
      "• c:in_remission/unknown  ·  in remission  ·  confirmation not stated",
      "• c:unknown/confirmed  ·  status not stated",
      "• c:unknown/differential  ·  one of several possible diagnoses  ·  status not stated",
      "• c:unknown/provisional  ·  provisional diagnosis  ·  status not stated",
      "• c:unknown/unconfirmed  ·  unconfirmed  ·  status not stated",
      "• c:unknown/unknown  ·  confirmation not stated  ·  status not stated",
    ]);
  } finally {
    text.mockRestore();
  }
});

describe("the sections of the doctor packet", () => {
  const SECTIONS = ["Current medications", "Current conditions"];
  const LEFT_OUT = { includeMedications: false, includeConditions: false };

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
      // After the lists come this line and the foot of the page.
      const end = lines.findIndex((line) => line.startsWith("Made on "));
      expect(end).toBeGreaterThan(0);
      const ends = [...starts.slice(1), end];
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
    values: { condition?: object; medication?: object },
  ) {
    const shared = { userId: user.userId, profileId: user.profileId, source };
    await owner.condition.create({
      data: { ...shared, name: "x", status: "active", ...values.condition },
    });
    await owner.medication.create({
      data: { ...shared, name: "x", status: "active", ...values.medication },
    });
  }

  // The app can't record either, so an empty list could be read as "no allergies".
  it("leave out allergies and visits, and tell the doctor to ask about allergies", async () => {
    const user = await createUser(db, "packet-no-allergies@example.com");
    const shared = { userId: user.userId, profileId: user.profileId, source: "manual" };
    await owner.allergy.create({
      data: { ...shared, allergen: "peanut-x", allergyType: "food", severity: "severe" },
    });
    await owner.encounter.create({ data: { ...shared, type: "visit-x" } });
    const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
    try {
      await request(app.getHttpServer())
        .post("/exports/doctor-packet")
        .set("X-Forwarded-For", nextAddress())
        .set("Authorization", `Bearer ${user.bearer}`)
        // As a client from before this change would ask.
        .send({ includeAllergies: true, includeRecentEncounters: true })
        .expect(201);
      const lines = text.mock.calls.map(([line]) => line);
      expect(lines.join("\n")).not.toMatch(/peanut-x|visit-x|visits/);
      const about = lines.filter((line) => /allerg/i.test(line));
      expect(about).toEqual([
        "This summary has no information about allergies. Please ask the patient.",
      ]);
      // Above everything that is listed.
      expect(lines.indexOf(about[0] ?? "")).toBeLessThan(lines.indexOf("Current medications"));
    } finally {
      text.mockRestore();
    }
  });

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
      "refuted or stopped",
      { condition: { verificationStatus: "refuted" }, medication: { status: "stopped" } },
    ],
    [
      "entered in error or completed",
      {
        condition: { verificationStatus: "entered_in_error" },
        medication: { status: "completed" },
      },
    ],
    ["not current", { condition: { status: "inactive" }, medication: { status: "stopped" } }],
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
    const lines = (mark: string, other = mark) => [`• x${other}`, `• x${mark}`];
    expect(await marks("manual")).toEqual(lines("  ·  reported by patient"));
    expect(await marks("ocr_extracted_pending")).toEqual(
      lines("  ·  read from a document, not checked"),
    );
    // Medicines do not say whether they are confirmed.
    expect(await marks("fhir_import")).toEqual(lines("  ·  unconfirmed", ""));
    expect(await marks("ocr_extracted_reviewed")).toEqual(lines("  ·  unconfirmed", ""));
  });
});
