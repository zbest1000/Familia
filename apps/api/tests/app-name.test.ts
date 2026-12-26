// The app's name in what the API sends to people.

import { APP_NAME } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import PDFDocument from "pdfkit";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { fromHeader } from "../src/email/from-header";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import { appCode, signInFlow } from "./support/sign-in";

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

it("is in every email about signing in, and in the authenticator app", async () => {
  const owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  try {
    const email = "second-step@example.com";
    const { userId } = await createUser(db, email);
    // As someone who has signed in before, so that a new device is reported.
    await owner.user.update({ where: { id: userId }, data: { createdAt: new Date(0) } });
    const flow = signInFlow(app, ses);
    await flow.signInOnPhone(email);
    const phone = await flow.signInOnPhone(email);
    await flow.send("post", "/auth/fresh/start", phone).expect(200);

    const { body: setup } = await flow.send("post", "/auth/totp/setup", phone).expect(200);
    const uri = new URL(setup.uri as string);
    // Apps show this above the code.
    expect(decodeURIComponent(uri.pathname)).toContain(`${APP_NAME}:${email}`);
    expect(uri.searchParams.get("issuer")).toBe(APP_NAME);
    const code = appCode(setup.secret as string);
    await flow
      .send("post", "/auth/totp/confirm", phone)
      .send({ setupId: setup.setupId, code })
      .expect(204);

    const codes = await flow.send("post", "/auth/totp/recovery-codes", phone).expect(200);
    await flow
      .send("post", "/auth/totp/recovery-codes/use", phone)
      .send({ setId: codes.body.setId })
      .expect(204);
    const sent = () => ses.requests.filter((r) => r.to === email);
    const undoToken = () =>
      sent()
        .map((r) => /undo-second-step#([\w-]+)/.exec(r.text)?.[1])
        .find(Boolean);
    await vi.waitFor(() => expect(undoToken()).toBeTruthy());

    await owner.authChallenge.create({
      data: { userId, purpose: "second_step", attempts: 9, expiresAt: new Date() },
    });
    // Letters that no code has, so it is wrong, but looks like a recovery code.
    await flow.secondStep(await flow.secondStepId(email), "2".repeat(20)).expect(401);
    await flow.send("post", "/auth/totp/undo").send({ token: undoToken() }).expect(204);
    const again = await flow.signInOnPhone(email);
    await flow.turnOn(again);
    await flow.send("delete", "/auth/totp", again).expect(204);

    const SUBJECTS = [
      /sign-in code/,
      /confirmation code/,
      /new device/,
      /is on$/,
      /is off$/,
      /recovery codes/,
      /was undone/,
      /^Wrong codes/,
    ];
    await vi.waitFor(() => {
      for (const subject of SUBJECTS) {
        expect(
          sent().some((r) => subject.test(r.subject)),
          String(subject),
        ).toBe(true);
      }
    });
    for (const { from, subject, text } of sent()) {
      expect(from, subject).toBe(fromHeader("no-reply@familia.example", APP_NAME));
      expect(text, subject).toContain(`— ${APP_NAME}`);
    }
  } finally {
    await owner.$disconnect();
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
