// The app's name in what the API sends to people.

import { APP_NAME } from "@familia/copy";
import PDFDocument from "pdfkit";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { fromHeader } from "../src/email/from-header";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env);
  app = await createTestApp(db);
});

afterAll(async () => {
  for (const name of Object.keys(ses?.env ?? {})) Reflect.deleteProperty(process.env, name);
  await app?.close();
  await ses?.close();
  await db?.drop();
});

it("is the sender of each email, and in its subject and text", async () => {
  await createUser(db, "ada@example.com");
  const start = (purpose: string, email: string) =>
    request(app.getHttpServer()).post(`/auth/${purpose}/start`).send({ email }).expect(200);
  await start("signup", "new@example.com");
  await start("signin", "ada@example.com");
  await start("signin", "nobody@example.com");
  expect(ses.requests).toHaveLength(3);
  for (const { from, subject, text } of ses.requests) {
    expect(from).toBe(fromHeader("no-reply@familia.example", APP_NAME));
    expect(subject).toContain(APP_NAME);
    expect(text).toContain(APP_NAME);
  }
});

it("is the name beside the sender's address, whatever the setting says", () => {
  expect(fromHeader("Old Name <a@example.com>", "New")).toBe('"New" <a@example.com>');
  expect(fromHeader("a@example.com", 'A "b" \\ c')).toBe('"A \\"b\\" \\\\ c" <a@example.com>');
  // Email headers are ASCII: RFC 2047.
  expect(fromHeader("a@example.com", "Santé")).toBe("=?UTF-8?B?U2FudMOp?= <a@example.com>");
});

it("is in the doctor packet, but not in its file name", async () => {
  const { bearer } = await createUser(db, "packet@example.com");
  const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
  const info = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "end");
  const res = await request(app.getHttpServer())
    .post("/exports/doctor-packet")
    .set("Authorization", `Bearer ${bearer}`)
    .send({})
    .expect(201);
  expect(text.mock.calls.map(([line]) => line).join("\n")).toContain(`Made with ${APP_NAME}`);
  const [doc] = info.mock.contexts as { info: { Title: string; Author: string } }[];
  expect(doc?.info).toMatchObject({ Title: `${APP_NAME}: health summary`, Author: APP_NAME });
  // A name can hold characters that a header or a file system does not allow.
  expect(res.headers["content-disposition"]).toMatch(
    /^attachment; filename="health-summary-\d{4}-\d{2}-\d{2}\.pdf"$/,
  );
});
