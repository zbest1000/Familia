// The forms read how much fits into a field from TEXT_LIMITS, so the API must take
// exactly that much. And what someone enters when signing up is checked before their
// code is used, so that a mistake there does not cost it.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { TEXT_LIMITS } from "@familia/domain";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { CreateAlertDto, CreateFamilyDto } from "../src/family/dto";
import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import { DETAILS, sessionCookie, signInFlow, type SignInFlow } from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let flow: SignInFlow;
let uploads: string;
let bearer: string;
const originalEnv = { ...process.env };

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-limits-"));
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, { LOCAL_STORAGE_ROOT: uploads, TRUSTED_PROXY_HOPS: "1" });
  app = await createTestApp(db);
  flow = signInFlow(app, ses);
  ({ bearer } = await createUser(db, "limits@example.com"));
  // No jobs: another worker on this Redis server must not pick them up.
  const queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  vi.spyOn(queue, "add").mockResolvedValue({} as never);
});

afterAll(async () => {
  await app?.close();
  await ses?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
  process.env = originalEnv;
});

const upload = (fields: Record<string, string>, filename = "scan.pdf") =>
  request(app.getHttpServer())
    .post("/vault/documents")
    .set("Authorization", `Bearer ${bearer}`)
    .field(fields)
    .attach("file", Buffer.from("synthetic"), { filename, contentType: "application/pdf" });

describe("the API takes as much text as the forms allow, and no more", () => {
  const post = (path: string, body: object) => flow.send("post", path, { bearer }).send(body);
  const medication = (field: string) => (text: string) =>
    post("/health/medications", { name: "Synthetic", status: "active", [field]: text });

  it.each<[keyof typeof TEXT_LIMITS, (text: string) => request.Test]>([
    ["medicationName", medication("name")],
    ["dose", medication("doseText")],
    ["frequency", medication("frequencyText")],
    ["medicationReason", medication("reason")],
    ["conditionName", (name) => post("/health/conditions", { name, status: "active" })],
    ["checkInNote", (freeText) => post("/health/check-ins", { freeText })],
    ["documentTitle", (title) => upload({ title })],
    ["packetReason", (reason) => post("/exports/doctor-packet", { reason })],
  ])("%s", async (name, send) => {
    // eslint-disable-next-line security/detect-object-injection -- a name from this file
    const most = TEXT_LIMITS[name];
    expect((await send("x".repeat(most))).ok).toBe(true);
    await send("x".repeat(most + 1)).expect(400);
  });

  it("familyName", () => {
    const accept = { family_name_age: "2026-12-27" };
    const accepts = (name: string) => CreateFamilyDto.safeParse({ name, accept }).success;
    expect(accepts("x".repeat(TEXT_LIMITS.familyName))).toBe(true);
    expect(accepts("x".repeat(TEXT_LIMITS.familyName + 1))).toBe(false);
    expect(accepts("\u200b ")).toBe(false);
  });

  it("alertTopic", () => {
    const accepts = (length: number) =>
      CreateAlertDto.safeParse({
        type: "general_health_update",
        topic: "x".repeat(length),
        recipientUserIds: ["7d3c1f0e-5b0a-4c53-9a53-0a3f6d3f2b11"],
      }).success;
    expect(accepts(TEXT_LIMITS.alertTopic)).toBe(true);
    expect(accepts(TEXT_LIMITS.alertTopic + 1)).toBe(false);
  });
});

describe("signing up", () => {
  const complete = (token: string, details: object) =>
    flow
      .signingUp("post", "/web/auth/signup/complete", token)
      .send({ ...DETAILS, email: flow.addressOf(token), dateOfBirth: "1985-05-01", ...details });
  const day = (hoursFromNow: number) =>
    new Date(Date.now() + hoursFromNow * 3_600_000).toISOString().slice(0, 10);
  const long = "x".repeat(TEXT_LIMITS.personName + 1);

  it("refuses what can't be right, and the person can try again", async () => {
    const token = await flow.confirmEmail("mistakes@example.com");
    for (const wrong of [
      { dateOfBirth: "2020-99-99" },
      { dateOfBirth: "2023-02-29" },
      { dateOfBirth: "19855-05-01" },
      { dateOfBirth: "1899-12-31" },
      { dateOfBirth: "2085-01-01" },
      { dateOfBirth: day(48) },
      { firstName: "   " },
      { firstName: "\u200b\u3164" },
      { firstName: long },
      { lastName: long },
    ]) {
      const res = await complete(token, wrong);
      expect(res.status, JSON.stringify(wrong)).toBe(400);
    }
    const cookie = sessionCookie(await complete(token, { firstName: " Ada " }).expect(201));
    const me = await flow.send("get", "/users/me", { cookie }).expect(200);
    expect(me.body.firstName).toBe("Ada");
  });

  it("takes names as long as the form allows", async () => {
    const name = "x".repeat(TEXT_LIMITS.personName);
    await flow.signUp("longest@example.com", { firstName: name, lastName: name });
  });

  it("takes today where it is latest as a date, which is not old enough", async () => {
    const token = await flow.confirmEmail("today@example.com");
    await complete(token, { dateOfBirth: day(13.9) }).expect(403);
  });
});

it("a document keeps the name of its file, with accents and other scripts", async () => {
  // The library that uploads here sends the name in UTF-8, as browsers do.
  for (const [sent, kept] of [
    ["Röntgen – Befund.pdf", "Röntgen – Befund.pdf"],
    ["Re\u0301sultat.pdf", "Résultat.pdf"],
    ["検査.pdf", "検査.pdf"],
    ["scan.pdf", "scan.pdf"],
  ] as const) {
    const { body } = await upload({}, sent).expect(201);
    expect(body.title).toBe(kept);
  }
});
