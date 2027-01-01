// What must never reach the logs or the audit trail.

import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { LEGAL } from "@familia/copy";
import { sha256 } from "@familia/crypto";
import { GUARDIAN_STATEMENT } from "@familia/domain";
import { ConsoleLogger, Logger } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { TotpService } from "../src/auth/totp.service";
import { SystemDbService } from "../src/common/system-db.service";
import { FamilyLinksService } from "../src/family/family-links.service";
import { ConditionsService } from "../src/health-records/conditions.service";
import { ReminderMailService } from "../src/reminders/reminder-mail.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, runPrismaCli, type TestDb } from "./support/db";
import { sampleLabResults, startFakeHealthSystem, SYSTEM_ID } from "./support/fake-health-system";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import { appCode, FROM_PAGE, sessionCookie, signUpWith } from "./support/sign-in";
import { bornYearsAgo } from "./support/teens";

import type { INestApplication } from "@nestjs/common";

const EMAIL = "zebra-person@example.com";
const originalEnv = { ...process.env };

// Eight digits, as typed or as shown in the email: 12345678 or 1234-5678. The
// second must stand alone, because an ID can contain digits like that.
const PLAIN_CODE = /\b\d{8}\b/;
const GROUPED_CODE = /(?<![\w-])\d{4}-\d{4}(?![\w-])/;

let db: TestDb;
let ses: FakeSes;
let owner: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await ses?.close();
  await db?.drop();
});

/** Everything written while a new app starts, runs `fn` and stops, at any level. */
async function captureLogs(
  env: Record<string, string>,
  fn: (app: INestApplication) => Promise<void>,
): Promise<string> {
  const lines: string[] = [];
  const record = (...args: unknown[]) => {
    lines.push(args.map((a) => (a instanceof Error ? a.stack : JSON.stringify(a))).join(" "));
    return true;
  };
  const spies = [
    ...(["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(record),
    ),
    vi.spyOn(process.stdout, "write").mockImplementation(record),
    vi.spyOn(process.stderr, "write").mockImplementation(record),
  ];
  Object.assign(process.env, ses.env, env);
  const logger = {
    verbose: record,
    debug: record,
    log: record,
    warn: record,
    error: record,
    fatal: record,
  };
  let app: INestApplication | undefined;
  try {
    app = await createTestApp(db, logger);
    await fn(app);
  } finally {
    await app?.close();
    process.env = { ...originalEnv };
    for (const spy of spies) spy.mockRestore();
    Logger.overrideLogger(new ConsoleLogger());
  }
  return lines.join("\n");
}

it("keeps the secret of a family link, names and ages out of logs, audit entries and answers", async () => {
  const [ada, ben] = [
    await createUser(db, "zebra-ada@example.com"),
    await createUser(db, "zebra-ben@example.com"),
  ];
  for (const [who, firstName] of [
    [ada, "Zebra-ada"],
    [ben, "Zebra-ben"],
  ] as const) {
    await owner.user.update({ where: { id: who.userId }, data: { firstName } });
  }
  const accept = { family_name_age: LEGAL.family_name_age.version };
  const secrets = ["Zebra", "zebra-", "/join"];
  const answers: string[] = [];

  const logs = await captureLogs({}, async (app) => {
    const send = async (
      who: { bearer: string },
      method: "get" | "post",
      path: string,
      body?: object,
    ) => {
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- one of two names
      const res = await http[method](path).set("Authorization", `Bearer ${who.bearer}`).send(body);
      answers.push(JSON.stringify(res.headers));
      if (res.status >= 400) answers.push(res.text);
      return res;
    };
    const { body: family } = await send(ada, "post", "/families", { name: "Zebra-family", accept });
    const link = await send(ada, "post", `/families/${family.id}/link`);
    const token = (link.body.url as string).split("#")[1] ?? "";
    expect(token).toHaveLength(43);
    secrets.push(token, sha256(token));

    expect((await send(ben, "post", "/families/preview", { token })).status).toBe(200);
    // The rest fail, and an unexpected error is the likeliest to quote what was sent.
    await send(ben, "post", "/families/preview", { token: { token } });
    await send(ben, "post", "/families/requests", { token, accept: token });
    await send(ben, "post", "/families/requests", { token, accept: { family_name_age: token } });
    await send(ben, "get", `/families/${token}/people`);
    await send(ada, "post", "/families", { name: { token }, accept });
    const broken = vi
      .spyOn(app.get(FamilyLinksService), "current")
      .mockRejectedValue(new Error(`can't open ${token}`));
    expect((await send(ada, "get", `/families/${family.id}/link`)).status).toBe(500);
    broken.mockRestore();

    const asked = await send(ben, "post", "/families/requests", { token, accept });
    expect(asked.status).toBe(200);
    const path = `/families/${family.id}/requests/${asked.body.requestId}`;
    expect((await send(ada, "post", path, { approve: true })).status).toBe(204);
    // Dead now, and refused.
    await send(ada, "post", `/families/${family.id}/link`);
    expect((await send(ben, "post", "/families/preview", { token })).status).toBe(404);
  });

  const where = { actorUserId: { in: [ada.userId, ben.userId] } };
  const audit = await owner.auditEntry.findMany({ where });
  expect(audit.length).toBeGreaterThan(5);
  expect(logs).toContain("request failed");
  for (const secret of secrets) {
    expect(logs).not.toContain(secret);
    expect(JSON.stringify(audit)).not.toContain(secret);
    expect(answers.join("\n")).not.toContain(secret);
  }
});

it("keeps the secret of a teen's link, names and ages out of logs, audit entries and answers", async () => {
  const [teen, guardian] = [
    await createUser(db, "zebra-teen@example.com"),
    await createUser(db, "zebra-guardian@example.com"),
  ];
  await owner.user.update({
    where: { id: teen.userId },
    data: { firstName: "Zebra-teen", dateOfBirth: bornYearsAgo(15) },
  });
  const statement = GUARDIAN_STATEMENT;
  const secrets = ["Zebra", "zebra-", "/guardian#", "grandparent"];
  const answers: string[] = [];

  const logs = await captureLogs({}, async (app) => {
    const send = async (
      who: { bearer: string },
      method: "get" | "post" | "delete",
      path: string,
      body?: object,
    ) => {
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      const res = await http[method](path).set("Authorization", `Bearer ${who.bearer}`).send(body);
      answers.push(JSON.stringify(res.headers));
      if (res.status >= 400) answers.push(res.text);
      return res;
    };
    const link = await send(teen, "post", "/guardians/invite");
    const token = (link.body.url as string).split("#")[1] ?? "";
    expect(token).toHaveLength(43);
    secrets.push(token, sha256(token));
    // These fail, and an unexpected error is the likeliest to quote what was sent.
    await send(guardian, "post", "/guardians/preview", { token: { token } });
    await send(guardian, "post", "/guardians/confirm", { token, relationship: token, statement });
    await send(guardian, "delete", `/guardians/${token}`);
    const said = { token, relationship: "grandparent", statement };
    const confirmed = await send(guardian, "post", "/guardians/confirm", said);
    expect(confirmed.status).toBe(200);
    expect((await send(guardian, "post", "/guardians/confirm", said)).status).toBe(404);
    expect((await send(guardian, "delete", `/guardians/${confirmed.body.id}`)).status).toBe(204);
  });

  const where = { actorUserId: { in: [teen.userId, guardian.userId] } };
  const audit = await owner.auditEntry.findMany({ where });
  expect(audit.length).toBeGreaterThanOrEqual(5);
  for (const secret of secrets) {
    // Zod names what it would have taken. That is a list of ours, and nobody's answer.
    if (secret !== "grandparent") expect(answers.join("\n")).not.toContain(secret);
    expect(logs).not.toContain(secret);
    expect(JSON.stringify(audit)).not.toContain(secret);
  }
});

it("never logs the code, email body or a condition name", async () => {
  const secrets: string[] = [];
  const logs = await captureLogs({}, async (app) => {
    const post = (path: string, body: object, bearer = "") =>
      request(app.getHttpServer()).post(path).set("Authorization", `Bearer ${bearer}`).send(body);

    const signup = await post("/auth/signup/start", { email: EMAIL }).expect(200);
    const { challengeId } = signup.body;
    // Emails show it in two groups.
    const code = ses.lastCode().replace("-", "");
    const wrong = code === "00000000" ? "00000001" : "00000000";
    const http = request(app.getHttpServer());
    await http
      .post("/web/auth/signup/confirm")
      .set(FROM_PAGE)
      .send({ challengeId, code: wrong })
      .expect(401);
    const details = { firstName: "Zed", lastName: "Zebra-last", dateOfBirth: "1981-04-05" };
    const mine = { email: EMAIL, challengeId, code };
    const signedUp = await signUpWith((path) => http.post(path), mine, details);
    secrets.push(code, ses.lastCode(), sessionCookie(signedUp), details.dateOfBirth);
    const again = await post("/auth/signin/start", { email: EMAIL }).expect(200);
    const { body: session } = await post("/auth/signin/verify", {
      challengeId: again.body.challengeId,
      code: ses.lastCode(),
    }).expect(200);
    secrets.push(ses.lastCode(), session.accessToken, session.refreshToken);

    const bearer = session.accessToken;
    const created = await post(
      "/health/conditions",
      { name: "Zebra-condition", notes: "Zebra-notes", status: "active" },
      bearer,
    ).expect(201);
    await post(
      "/health/medications",
      { name: "Zebra-medication", status: "active" },
      bearer,
    ).expect(201);
    const plan = { type: "medical", insurer: "Zebra-insurer", memberId: "ZEBRA-314159265" };
    const { body: saved } = await post("/health/insurance-plans", plan, bearer).expect(201);
    expect(saved.memberId).toBe(plan.memberId);
    // Refused, with the number in it.
    await post("/health/insurance-plans", { ...plan, type: plan.memberId }, bearer).expect(400);
    secrets.push(plan.memberId, "314159265");
    const result = { name: "Zebra-test", value: "Zebra-value", status: "final" };
    await post("/health/lab-results", result, bearer).expect(201);
    // Refused, with the value in it.
    await post("/health/lab-results", { ...result, status: result.value }, bearer).expect(400);
    await request(app.getHttpServer())
      .patch(`/health/conditions/${created.body.id}`)
      .set("Authorization", `Bearer ${bearer}`)
      .send({ name: "Zebra-condition-2" })
      .expect(200);

    // Dose times and marks, one of which is refused.
    const today = await request(app.getHttpServer())
      .get("/medication-day")
      .set("Authorization", `Bearer ${bearer}`)
      .expect(200);
    const medicationId = today.body.medications[0].id;
    const schedule = { kind: "times", times: ["03:17"], weekdays: [1, 2, 3, 4, 5, 6, 7] };
    await post("/medication-day/dose-times", { medicationId, schedule }, bearer).expect(200);
    const never = { medicationId, dueAt: "2001-02-03T04:17", state: "skipped" };
    await post("/medication-day/marks", never, bearer).expect(422);
    const mark = { medicationId, dueAt: `${today.body.now.slice(0, 10)}T03:17`, state: "skipped" };
    await post("/medication-day/marks", mark, bearer).expect(200);
    secrets.push("03:17", "04:17", "skipped");
    // Someone on the care team, and one that is refused.
    const doctor = { name: "Zebra-doctor", phone: "zebra 555", notes: "Zebra-notes" };
    await post("/health/care-team", { ...doctor, isPrimary: true }, bearer).expect(201);
    await post("/health/care-team", { ...doctor, portalUrl: "javascript:zebra" }, bearer).expect(
      400,
    );
    // A checkup of their own, and an ID that is refused.
    const checkup = { name: "Zebra-checkup", draftId: randomUUID() };
    await post("/checkups", checkup, bearer).expect(201);
    await post(
      "/checkups/done",
      { checkup: "zebra-rule", on: { value: "2020", precision: "year" }, draftId: randomUUID() },
      bearer,
    ).expect(400);

    // Reminders, one of which is refused, and the email of one.
    const own = {
      ...{ kind: "own", text: "Zebra-reminder", isOn: true, byEmail: true },
      schedule: { kind: "times", times: ["05:19"], weekdays: [1, 2, 3, 4, 5, 6, 7] },
    };
    const draftId = randomUUID();
    await post("/reminders", { draftId, reminder: own }, bearer).expect(201);
    await post("/reminders", { draftId, reminder: { ...own, kind: "zebra" } }, bearer).expect(400);
    secrets.push("05:19", "It's time for a reminder that you wrote yourself.");
    const { userId } = await owner.reminder.findFirstOrThrow({ where: { draftId } });
    const now = new Date();
    const start = new Date(now.getTime() - 10 * 60_000);
    const times = [0, 1, 2, 3].map((minutes) =>
      new Date(now.getTime() - minutes * 60_000).toISOString().slice(11, 16),
    );
    await owner.reminder.updateMany({
      where: { draftId },
      data: { schedule: { ...own.schedule, times }, updatedAt: start },
    });
    await owner.reminderSettings.updateMany({
      data: { timeZone: "UTC", lookedUntil: start, lookAt: start },
    });
    const mail = app.get(ReminderMailService, { strict: false });
    expect(await mail.look(userId)).toBe("sent");

    // The second step: its secret, its codes and the new-device email.
    const { body: setup } = await post("/auth/totp/setup", {}, bearer).expect(200);
    await post(
      "/auth/totp/confirm",
      { setupId: setup.setupId, code: appCode(setup.secret) },
      bearer,
    ).expect(204);
    const signin = await post("/auth/signin/start", { email: EMAIL }).expect(200);
    const first = await post("/auth/signin/verify", {
      challengeId: signin.body.challengeId,
      code: ses.lastCode(),
    }).expect(200);
    const [recovery = ""] = setup.recoveryCodes as string[];
    await post("/auth/signin/second-step", {
      challengeId: first.body.challengeId,
      code: recovery,
    }).expect(200);
    await vi.waitFor(() =>
      expect(ses.requests.filter((r) => r.subject.includes("new device"))).toHaveLength(1),
    );
    secrets.push(setup.secret, setup.uri, ...(setup.recoveryCodes as string[]));
    secrets.push(...(setup.recoveryCodes as string[]).map((c) => c.replaceAll("-", "")));

    // The link that undoes it: used, and then refused.
    const link = ses.requests.map((r) => /undo-second-step#([\w-]+)/.exec(r.text)?.[1]);
    const token = link.find(Boolean) ?? "";
    expect(token).toHaveLength(43);
    secrets.push(token);
    await post("/auth/totp/undo", { token }).expect(204);
    await post("/auth/totp/undo", { token }).expect(400);

    await post("/auth/signin/start", { email: "zebra-nobody@example.com" }).expect(200);
    // The email service's error names the address.
    ses.reply = "reject";
    await post("/auth/signin/start", { email: EMAIL }).expect(503);
    ses.reply = "ok";
  });

  // Proof that the capture works, at startup and later.
  expect(logs).toContain("email: sending through SES");
  expect(logs).toContain("email not sent: MessageRejected");

  expect(logs).not.toMatch(PLAIN_CODE);
  expect(logs).not.toMatch(GROUPED_CODE);
  expect(logs).not.toMatch(/zebra/i);
  expect(logs).not.toContain("@");
  for (const { text } of ses.requests) expect(logs).not.toContain(text.split("\n")[0]);
  for (const secret of secrets) expect(logs).not.toContain(secret);

  const audit = await owner.auditEntry.findMany();
  for (const secret of secrets) expect(JSON.stringify(audit)).not.toContain(secret);
  expect(audit.length).toBeGreaterThan(3);
  expect(JSON.stringify(audit)).not.toMatch(/zebra/i);
  expect(audit.find((e) => e.eventType === "record.updated")?.metadata).toEqual({
    kind: "condition",
    changedKeys: ["name"],
  });
});

describe("an unexpected error", () => {
  const CODE = "73914682";
  const PLANTED = `Zebra ${EMAIL} ${CODE}`;
  const ID = "7b7b7b7b-1111-4222-8333-444455556666"; // of a record, in the address
  const meta = { target: [PLANTED], modelName: PLANTED, error: PLANTED, cause: PLANTED };
  const known = (code: string) =>
    new Prisma.PrismaClientKnownRequestError(PLANTED, { code, clientVersion: PLANTED, meta });
  /** Planted wherever an error can carry a value. */
  const plant = (err: Error, more: object = {}) =>
    Object.assign(err, { stack: `Error: ${PLANTED}\n    at ${PLANTED}`, meta }, more);

  /** What the API answers and logs when `fail` happens in a request. */
  async function failing(fail: (app: INestApplication) => Promise<never>) {
    let res: request.Response | undefined;
    const logs = await captureLogs({}, async (app) => {
      vi.spyOn(app.get(TotpService), "undo").mockImplementation(() => fail(app));
      res = await request(app.getHttpServer())
        .post(`/auth/totp/undo?name=${encodeURIComponent(PLANTED)}`)
        .set("X-Request-Id", PLANTED)
        .set("User-Agent", PLANTED)
        .send({ token: "Z".repeat(43) });
    });
    const lines = logs.split("\n").filter((line) => line.includes("request failed"));
    return { logs, lines, status: res?.status, body: res?.body, id: res?.get("X-Request-Id") };
  }

  it.each([
    ["a Prisma error", plant(known("P2002")), "PrismaClientKnownRequestError", "P2002"],
    [
      "a Prisma validation error",
      plant(new Prisma.PrismaClientValidationError(PLANTED, { clientVersion: PLANTED })),
      "PrismaClientValidationError",
      "none",
    ],
    ["a plain Error", plant(new Error(PLANTED)), "Error", "none"],
    [
      "an Error with other names and codes",
      plant(new Error(PLANTED), { name: PLANTED, code: CODE, constructor: { name: PLANTED } }),
      "Error",
      "none",
    ],
    [
      "a system error",
      plant(new Error(PLANTED), { code: "ECONNREFUSED" }),
      "Error",
      "ECONNREFUSED",
    ],
    ["something that is no Error", PLANTED, "none", "none"],
  ])("leaves one line with no personal data: %s", async (_name, err, kind, code) => {
    const { logs, lines, status, body, id } = await failing(() => Promise.reject(err as Error));
    expect([status, body]).toEqual([500, { error: "internal_error" }]);
    expect(id).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(
      `request failed: status=500 class=${kind} code=${code} request=${id} route=POST /auth/totp/undo`,
    );
    expect(logs).not.toMatch(/zebra/i);
    expect(logs).not.toContain("@");
    expect(logs).not.toContain(CODE);
    expect(logs).not.toContain("ZZZZ");
  });

  it("names the pattern of the route, and not the address", async () => {
    const logs = await captureLogs({}, async (app) => {
      const http = request(app.getHttpServer());
      const email = "zebra-pattern@example.com";
      const { bearer } = await createUser(db, email);
      vi.spyOn(app.get(ConditionsService), "update").mockRejectedValue(plant(new Error(PLANTED)));
      await http
        .patch(`/health/conditions/${ID}?name=Zebra`)
        .set("Authorization", `Bearer ${bearer}`)
        .send({ name: "Zebra-condition" })
        .expect(500);
    });
    expect(logs).toContain("route=PATCH /health/conditions/:id");
    expect(logs).not.toContain(ID);
    expect(logs).not.toMatch(/zebra/i);
  });

  it("answers 503 only when nothing can have been changed", async () => {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const busy = "Unable to start a transaction in the given time.";
    const noStart = new Prisma.PrismaClientKnownRequestError(PLANTED, {
      code: "P2028",
      clientVersion: "",
      meta: { error: busy },
    });
    for (const err of [noStart, known("P2024")]) {
      const { lines, logs, status, body } = await failing(() => Promise.reject(err));
      expect([status, body]).toEqual([503, { error: "try_again" }]);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(`status=503 class=PrismaClientKnownRequestError code=${err.code}`);
      expect(logs).not.toMatch(/zebra/i);
    }

    // Prisma's own errors, with the same code, for a query after the end and for
    // a commit that took too long, which Postgres can still have saved.
    const lateQuery = async (app: INestApplication) => {
      const client = app.get(SystemDbService);
      const ended = await client.$transaction((tx) => Promise.resolve([tx] as const));
      await ended[0].user.count();
      throw new Error("not reached");
    };
    const slow = async (app: INestApplication) => {
      await app.get(SystemDbService).$transaction(() => sleep(300), { timeout: 50 });
      throw new Error("not reached");
    };
    for (const fail of [lateQuery, slow]) {
      const { lines, status, body } = await failing(fail);
      expect([status, body]).toEqual([500, { error: "internal_error" }]);
      expect(lines[0]).toContain("status=500 class=PrismaClientKnownRequestError code=P2028");
    }
  });
});

it("prints the code, but no address, and sends no email with DEV_PRINT_OTP=1", async () => {
  const emailsBefore = ses.requests.length;
  const logs = await captureLogs({ SES_REGION: "", DEV_PRINT_OTP: "1" }, async (app) => {
    for (const email of [EMAIL, "zebra-other@example.com"]) {
      await request(app.getHttpServer()).post("/auth/signin/start").send({ email }).expect(200);
    }
  });
  expect(logs.match(/purpose=signin code=\d{8}\b/g)).toHaveLength(1);
  expect(logs).toContain("no account");
  expect(logs).not.toMatch(/zebra/i);
  expect(ses.requests).toHaveLength(emailsBefore);
});

it("does not pretend to send when email is not configured", async () => {
  const logs = await captureLogs({ SES_REGION: "" }, async (app) => {
    await request(app.getHttpServer())
      .post("/auth/signin/start")
      .send({ email: EMAIL })
      .expect(503, { error: "email_unavailable" });
  });
  expect(logs).not.toMatch(PLAIN_CODE);
  expect(logs).not.toMatch(GROUPED_CODE);
  expect(logs).not.toMatch(/zebra/i);
});

it("leaves nothing about someone's health in existing audit entries", async () => {
  const user = await owner.user.findFirstOrThrow({ where: { email: EMAIL } });
  type Old = {
    eventType: string;
    fromState?: string | null;
    toState?: string | null;
    metadata: object | string;
  };
  const add = (old: Old) =>
    owner.auditEntry.create({
      data: {
        subjectId: "old",
        targetUserId: user.id,
        policyVersion: "old",
        requestSource: "api",
        clientIp: "192.0.2.1",
        ...old,
      },
    });
  const scrub = () =>
    runPrismaCli(
      [
        "db",
        "execute",
        "--schema",
        "prisma/schema.prisma",
        "--file",
        join("prisma/migrations", "20261227020000_scrub_audit_names", "migration.sql"),
      ],
      db.ownerUrl,
    );

  // What each one was, as the code before wrote it, and all that may change.
  const entries: [Old, Partial<Old>][] = [
    [
      {
        eventType: "record.created",
        toState: "in_remission",
        metadata: { kind: "condition", name: "Zebra-condition" },
      },
      { toState: "saved", metadata: { kind: "condition" } },
    ],
    [
      {
        eventType: "record.updated",
        fromState: "active",
        toState: "in_remission",
        metadata: { kind: "condition", changedKeys: ["name"] },
      },
      { fromState: "saved", toState: "saved" },
    ],
    [
      {
        eventType: "record.soft_deleted",
        fromState: "paused",
        toState: "stopped",
        metadata: { kind: "medication", name: "Zebracillin" },
      },
      { fromState: "saved", toState: "removed", metadata: { kind: "medication" } },
    ],
    [
      {
        eventType: "document.uploaded",
        toState: "uploaded",
        metadata: { kind: "genetic_report", sizeBytes: 1 },
      },
      { metadata: { sizeBytes: 1 } },
    ],
    [
      { eventType: "document.downloaded", metadata: { kind: "imaging", backend: "s3" } },
      { metadata: { backend: "s3" } },
    ],
    [
      {
        eventType: "document.reviewed",
        fromState: "ready_for_review",
        toState: "accepted",
        metadata: { kind: "lab_result", decision: "accepted" },
      },
      { metadata: { decision: "accepted" } },
    ],
    [
      {
        eventType: "export.generated",
        toState: "generated",
        metadata: { format: "pdf", reason: "zebra pain", counts: { conditions: 2 } },
      },
      { metadata: { format: "pdf" } },
    ],
    [
      {
        eventType: "record.created",
        toState: "ingested",
        metadata: { kind: "wearable_sample_batch", count: 3, metrics: ["blood_glucose"] },
      },
      { metadata: { kind: "wearable_sample_batch", count: 3 } },
    ],
    [
      {
        eventType: "alert.sent",
        fromState: "queued",
        toState: "sent",
        metadata: { type: "hereditary_risk", recipientCount: 1, skipped: 0 },
      },
      { metadata: { recipientCount: 1, skipped: 0 } },
    ],
    [
      {
        eventType: "alert.delivered",
        fromState: "queued",
        toState: "delivered",
        metadata: {
          variantKey: "alert.hereditary.nonBiological",
          relationshipClass: "non_biological",
        },
      },
      { metadata: {} },
    ],
    // Nothing about health.
    [{ eventType: "record.created", metadata: { kind: "medication", genericName: "kept" } }, {}],
    [{ eventType: "record.created", toState: "saved", metadata: { kind: "check_in" } }, {}],
    [
      {
        eventType: "comanager.removed",
        fromState: "active",
        toState: "removed",
        metadata: { type: "cousin", cascadedGrants: 0 },
      },
      {},
    ],
    [
      {
        eventType: "consent.access_evaluated",
        toState: "allow",
        metadata: { reason: "self", scope: "conditions" },
      },
      {},
    ],
    [
      {
        eventType: "consent.revoked",
        fromState: "active",
        toState: "revoked",
        metadata: { reason: "relationship_removed" },
      },
      {},
    ],
    // Not objects, so there is no "name" key to remove.
    [{ eventType: "record.created", metadata: ["name"] }, {}],
    [{ eventType: "record.created", metadata: "name" }, {}],
  ];
  const before = [];
  for (const [old] of entries) before.push(await add(old));

  // A second time changes nothing more.
  for (let run = 0; run < 2; run++) {
    await scrub();
    for (const [i, row] of before.entries()) {
      expect(await owner.auditEntry.findUniqueOrThrow({ where: { eventId: row.eventId } })).toEqual(
        { ...row, ...entries.at(i)?.[1] },
      );
    }
  }
});

it("keeps health answers out of logs, audit entries, addresses and refusals", async () => {
  const me = await createUser(db, "zebra-health@example.com");
  // Words that a person can type, and choices with a meaning of their own.
  const secrets = ["Zebraoma", "ZEBRA1", "hadCancer", "riskGene", "colorectal", "intersex"];
  const paths: string[] = [];
  const refusals: string[] = [];
  const logs = await captureLogs({}, async (app) => {
    const send = async (
      method: "get" | "post" | "patch" | "delete",
      path: string,
      body?: object,
    ) => {
      paths.push(path);
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- one of four names
      const res = await http[method](path).set("Authorization", `Bearer ${me.bearer}`).send(body);
      if (res.status >= 400) refusals.push(res.text);
      return res;
    };
    const answers = {
      sexAtBirth: { state: "answered", value: "intersex" },
      hadCancer: { state: "answered", value: { had: true, which: ["Zebraoma"] } },
      riskGene: { state: "answered", value: { has: true, which: { name: "ZEBRA1" } } },
    };
    expect((await send("patch", "/health-profile", { answers })).status).toBe(200);
    const relative = { relative: "mother", condition: "colorectal", ageAtDiagnosis: 41 };
    const { body: entry } = await send("post", "/family-history", relative);
    const change = { ageAtDiagnosis: "declined" };
    expect((await send("patch", `/family-history/${entry.id}`, change)).status).toBe(200);
    expect((await send("get", "/health-profile")).status).toBe(200);
    // Refused, for a value that is not allowed.
    const wrong = { hadCancer: { state: "answered", value: { had: "Zebraoma" } } };
    expect((await send("patch", "/health-profile", { answers: wrong })).status).toBe(400);
    expect((await send("post", "/family-history", { relative: "Zebraoma" })).status).toBe(400);
    // The database refuses. An unexpected error is the likeliest to quote what was sent.
    await owner.$executeRaw`
      ALTER TABLE "HealthProfile" ADD CONSTRAINT no_change CHECK (false) NOT VALID`;
    try {
      expect((await send("patch", "/health-profile", { answers })).status).toBe(500);
    } finally {
      await owner.$executeRaw`ALTER TABLE "HealthProfile" DROP CONSTRAINT no_change`;
    }
    expect((await send("delete", `/family-history/${entry.id}`)).status).toBe(200);
  });

  expect(logs).toContain("route=PATCH /health-profile");
  const audit = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
  expect(audit.map((e) => e.eventType)).toHaveLength(5);
  for (const secret of secrets) {
    expect(logs).not.toContain(secret);
    expect(JSON.stringify(audit)).not.toContain(secret);
    expect(paths.join()).not.toContain(secret);
  }
  // A refusal names the question, to the person who sent it, and never what they answered.
  for (const secret of ["Zebraoma", "ZEBRA1"]) expect(refusals.join()).not.toContain(secret);
});

it("keeps the period calendar out of logs, audit entries, addresses and refusals", async () => {
  const me = await createUser(db, "zebra-cycle@example.com");
  const secrets = ["2026-11-0", "heavy", "tender_breasts", "irritable", "bleeding", "showOnHome"];
  const paths: string[] = [];
  const logs = await captureLogs({}, async (app) => {
    const send = async (
      method: "get" | "post" | "patch" | "delete",
      path: string,
      body?: object,
    ) => {
      paths.push(path);
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- one of four names
      return http[method](path).set("Authorization", `Bearer ${me.bearer}`).send(body);
    };
    const day = {
      ...{ date: "2026-11-03", ifUpdatedAt: null, bleeding: "heavy", pain: 9 },
      ...{ body: ["tender_breasts"], mood: ["irritable"] },
    };
    expect((await send("patch", "/cycle/settings", { on: true, showOnHome: true })).status).toBe(
      200,
    );
    const { body: saved } = await send("post", "/cycle/days", day);
    expect((await send("get", "/cycle")).status).toBe(200);
    expect((await send("post", "/cycle/days", { ...day, pain: 99 })).status).toBe(400);
    // The database refuses. An unexpected error is the likeliest to quote what was sent.
    await owner.$executeRaw`ALTER TABLE "CycleDay" ADD CONSTRAINT no_change CHECK (false) NOT VALID`;
    try {
      const other = { ...day, date: "2026-11-04" };
      expect((await send("post", "/cycle/days", other)).status).toBe(500);
    } finally {
      await owner.$executeRaw`ALTER TABLE "CycleDay" DROP CONSTRAINT no_change`;
    }
    const removed = await send("delete", `/cycle/days/${saved.id}?permanent=true`);
    expect(removed.status).toBe(200);
  });

  expect(logs).toContain("route=POST /cycle/days");
  const audit = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
  expect(audit).toHaveLength(4);
  for (const secret of secrets) {
    expect(logs).not.toContain(secret);
    expect(JSON.stringify(audit)).not.toContain(secret);
    expect(paths.join()).not.toContain(secret);
  }
  // The trail is permanent, so it does not even say that this person has a period calendar.
  expect(JSON.stringify(audit).toLowerCase()).not.toMatch(/cycle(?!@)|period/);
});

it("keeps the tokens, names and records of another health system out of logs and audit entries", async () => {
  const lab = await startFakeHealthSystem();
  lab.records.push(...sampleLabResults());
  lab.tokenAnswer = { refresh_token: true };
  const user = await createUser(db, "zebra-patient@example.com");
  let state = "";
  const logs = await captureLogs({ ...lab.env, LOG_LEVEL: "debug" }, async (app) => {
    const post = (path: string, body: object = {}) =>
      request(app.getHttpServer())
        .post(path)
        .set("Authorization", `Bearer ${user.bearer}`)
        .send(body);
    const signIn = async () => {
      const start = await post("/connections/start", { system: SYSTEM_ID }).expect(200);
      const res = await fetch((start.body as { url: string }).url, { redirect: "manual" });
      const back = new URL(res.headers.get("location") ?? "").searchParams;
      state = back.get("state") ?? "";
      return { state, code: back.get("code") ?? "" };
    };
    const { id } = (await post("/connections/finish", await signIn()).expect(201)).body as {
      id: string;
    };
    await post(`/connections/${id}/person`).expect(200);
    await post(`/connections/${id}/import`).expect(200);
    // And when it goes wrong.
    lab.failing.set("/fhir/", 500);
    await post(`/connections/${id}/import`).expect(502);
    await post("/connections/finish", await signIn()).expect(502);
    lab.failing.set("/token", 400);
    await post("/connections/finish", await signIn()).expect(502);
  });
  await lab.close();
  const entries = await owner.auditEntry.findMany({ where: { actorUserId: user.userId } });
  expect(entries.map((one) => one.metadata)).toContainEqual({ kind: "connection" });
  for (const text of [logs, JSON.stringify(entries)]) {
    for (const secret of [...lab.secrets, state]) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/zebra|pat-1|test-lab/i);
  }
});
