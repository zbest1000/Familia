// The real API for browser tests (apps/web/e2e), with its own test database and
// a stand-in for the email service. Removes all of it when it is stopped.
//
//   node --import tsx tests/support/e2e-api.ts    after `pnpm --filter @familia/api build`
//
// Settings: PORT for the API, CONTROL_PORT for what the tests need to know, and
// the API's own settings, such as WEB_ORIGINS.

import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import { Queue } from "bullmq";
import IORedis from "ioredis";

import { appCode } from "./app-code";
import { createTestDb } from "./db";
import { proposeFamily, shareFamily } from "./families";
import { startFakeHealthSystem } from "./fake-health-system";
import { emailedCode, startFakeSes } from "./fake-ses";
import { importRecord, KINDS } from "./records";
import { walletEnv } from "./wallet-keys";

async function main(): Promise<void> {
  const db = await createTestDb();
  const ses = await startFakeSes();
  const lab = await startFakeHealthSystem();
  // As everyone in these tests: see `signUp` in apps/web/e2e/people.ts.
  lab.patient.birthDate = "1985-05-01";
  const owner = new PrismaClient({ datasourceUrl: db.ownerUrl });

  const uploads = await mkdtemp(join(tmpdir(), "familia-e2e-"));
  // A queue of its own: other workers on this Redis server must not take the jobs.
  const queueName = `ocr-e2e-${randomBytes(4).toString("hex")}`;

  const { MIGRATION_DATABASE_URL: _owner, ...inherited } = process.env;
  const api = spawn(process.execPath, [join(__dirname, "../../dist/main.js")], {
    env: {
      // With CONNECT_SYSTEMS empty, no health system can be connected.
      ...lab.env,
      ...inherited,
      ...ses.env,
      // Made-up keys, for the cards for Google Wallet and Apple Wallet.
      ...(process.env.E2E_WALLETS === "1" ? walletEnv() : {}),
      NODE_ENV: "test",
      DATABASE_URL: db.appUrl,
      SYSTEM_DATABASE_URL: db.systemUrl,
      JWT_SECRET: randomBytes(32).toString("hex"),
      OTP_SECRET: randomBytes(32).toString("hex"),
      LOCAL_STORAGE_ROOT: uploads,
      OCR_QUEUE_NAME: queueName,
      REMINDER_QUEUE_NAME: queueName.replace("ocr", "reminders"),
    },
    stdio: "inherit",
  });

  const control = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://control.invalid");
      const email = url.searchParams.get("email") ?? "";
      if (url.pathname === "/code") {
        // As the person sees it in the email.
        const texts = ses.requests.filter((r) => r.to === email).map((r) => r.text);
        return texts.map(emailedCode).filter(Boolean).at(-1) ?? "";
      }
      if (url.pathname === "/emails") {
        return JSON.stringify(ses.requests.filter((r) => r.to === email));
      }
      if (url.pathname === "/guessed") {
        // As after many wrong guesses: the next code is a long one.
        await owner.authChallenge.create({
          data: { email, codeHash: "", purpose: "signin", attempts: 30, expiresAt: new Date() },
        });
        return "";
      }
      if (url.pathname === "/app-code") {
        // What their authenticator app shows now. Forgets which one was used last,
        // so that a test does not have to wait for the next.
        await owner.totpCredential.updateMany({
          where: { user: { email } },
          data: { lastUsedStep: null },
        });
        const secret = url.searchParams.get("secret") ?? "";
        return appCode(secret, Number(url.searchParams.get("steps") ?? 0));
      }
      if (url.pathname === "/app-guessed") {
        const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email } });
        await owner.authChallenge.create({
          data: { userId, purpose: "second_step", attempts: 10, expiresAt: new Date() },
        });
        return "";
      }
      if (url.pathname === "/from-before") {
        // An account from before we asked for a country, a birth date and agreements.
        const { id: userId } = await owner.user.update({
          where: { email },
          data: { country: null, dateOfBirth: null },
        });
        await owner.profile.updateMany({
          where: { ownerUserId: userId, kind: "self" },
          data: { dateOfBirth: null },
        });
        await owner.consentRecord.deleteMany({ where: { userId } });
        return "";
      }
      if (url.pathname === "/older-text") {
        // They agreed to a text that a newer one has replaced, which asks again.
        await owner.consentRecord.updateMany({
          where: { user: { email }, kind: url.searchParams.get("kind") ?? "" },
          data: { version: "2026-01-01" },
        });
        return "";
      }
      if (url.pathname === "/in-a-family") {
        // From when this site still had families: alone in one, and agreed to `version`.
        const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email } });
        const version = url.searchParams.get("version") ?? "";
        await owner.consentRecord.create({ data: { userId, kind: "family_name_age", version } });
        const family = { name: "Synthetic", creatorUserId: userId, state: "open" };
        const { id: familyId } = await owner.family.create({ data: family });
        const member = { familyId, userId, state: "member", joinedAt: new Date() };
        await owner.familyMember.create({ data: member });
        return "";
      }
      if (url.pathname === "/memberships") {
        const where = { user: { email } };
        const all = await owner.familyMember.findMany({ where });
        return JSON.stringify(all.map(({ state }) => state));
      }
      if (url.pathname === "/account") {
        // The account as the database has it, or null.
        const include = { consentRecords: { orderBy: { kind: "asc" as const } } };
        return JSON.stringify(await owner.user.findUnique({ where: { email }, include }));
      }
      if (url.pathname === "/records") {
        // Everything that this person's pages can save, as the database has it.
        const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email } });
        const where = { where: { userId } };
        const alerts = { where: { senderUserId: userId } };
        return JSON.stringify({
          checkIns: (await owner.checkIn.findMany(where)).map((c) => c.freeText),
          medications: (await owner.medication.findMany(where)).map((m) => m.name),
          conditions: (await owner.condition.findMany(where)).map((c) => c.name),
          allergies: (await owner.allergy.findMany(where)).map((a) => a.allergen),
          vaccines: (await owner.immunization.findMany(where)).map((v) => v.name),
          visits: (await owner.encounter.findMany(where)).map((v) => v.reason),
          results: (await owner.labResult.findMany(where)).map((r) => r.name),
          documents: (await owner.vaultDocument.findMany(where)).map((d) => d.title),
          alerts: await owner.alert.count(alerts),
          packets: await owner.auditEntry.count({
            where: { actorUserId: userId, eventType: { startsWith: "export" } },
          }),
        });
      }
      if (url.pathname === "/health") {
        // What they answered about their health, and the relatives, as the database has it.
        const user = await owner.user.findUniqueOrThrow({
          where: { email },
          include: { ownedProfiles: true },
        });
        const profileId = user.ownedProfiles[0]?.id ?? "";
        const where = { where: { profileId } };
        // `answers`: as from elsewhere, past what the API checks.
        const written = url.searchParams.get("answers");
        if (written) {
          const answers = JSON.parse(written) as object;
          await owner.healthProfile.upsert({
            ...where,
            create: { profileId, answers },
            update: { answers },
          });
        }
        const row = await owner.healthProfile.findUnique(where);
        return JSON.stringify({
          sexAtBirth: user.sexAtBirth,
          answers: row?.answers ?? {},
          seenScreens: row?.seenScreens ?? [],
          relatives: await owner.familyHistoryEntry.findMany(where),
        });
      }
      if (url.pathname === "/rows" || url.pathname === "/import") {
        // The records of one kind as the database has them, or a new one that did not come
        // from the person, with "fields" as JSON. "kind" is the name of its table.
        const kind = KINDS.find((one) => one.kind === url.searchParams.get("kind"));
        if (!kind) throw new Error("no such kind");
        const user = await owner.user.findUniqueOrThrow({
          where: { email },
          include: { ownedProfiles: true },
        });
        if (url.pathname === "/rows") {
          const table = Reflect.get(owner, kind.kind) as typeof owner.condition;
          return JSON.stringify(await table.findMany({ where: { userId: user.id } }));
        }
        const fields = JSON.parse(url.searchParams.get("fields") ?? "{}") as object;
        const profileId = user.ownedProfiles[0]?.id ?? "";
        return await importRecord(owner, { userId: user.id, profileId }, kind, fields);
      }
      if (url.pathname === "/marked-sensitive") {
        // As after scripts/mark-sensitive.ts has marked something of theirs.
        await owner.user.update({ where: { email }, data: { sensitiveNoticeAt: new Date() } });
        return "";
      }
      if (url.pathname === "/connect" || url.pathname === "/note") {
        // Two people whom an invite connected, before there were families: with "proposed",
        // as the migration left them, or else in an open family. "type" is what the other is
        // to this one, and "back" the other way round. For a note, only this one said so.
        const { searchParams: said } = url;
        const idOf = async (address: string) =>
          (await owner.user.findUniqueOrThrow({ where: { email: address } })).id;
        const [one, two] = [await idOf(email), await idOf(said.get("other") ?? "")];
        const row = (userId: string, relatedUserId: string, type: string, blood: string) => ({
          ...{ userId, relatedUserId, type: said.get(type) ?? "cousin" },
          biologicalLink: said.has(blood) ? said.get(blood) === "yes" : null,
        });
        const mine = row(one, two, "type", "blood");
        if (url.pathname === "/note") {
          const data = { id: randomUUID(), createdAt: new Date(), ...mine };
          await owner.privateNote.create({ data });
          return "";
        }
        await owner.familyRelationship.createMany({
          data: [mine, row(two, one, "back", "otherBlood")],
        });
        await (said.has("proposed") ? proposeFamily : shareFamily)(owner, one, two);
        return "";
      }
      if (url.pathname === "/part") {
        // As when they left all their families.
        await owner.familyMember.updateMany({
          where: { user: { email } },
          data: { state: "ended", endedAt: new Date() },
        });
        return "";
      }
      if (url.pathname === "/document-read") {
        // As the document reader saves it. Without "of", as it did before it counted pages.
        const { searchParams: sent } = url;
        const where = { user: { email }, title: sent.get("title") ?? "" };
        const { id } = await owner.vaultDocument.findFirstOrThrow({ where });
        const pageCount = sent.has("of") ? Number(sent.get("of")) : null;
        const counts = pageCount === null ? {} : { pages: Number(sent.get("pages")) };
        const data = { rawText: "x", rawTextLength: Number(sent.get("length") ?? 1), ...counts };
        await owner.vaultDocument.update({
          where: { id },
          data: {
            pageCount,
            extractionState: "review_pending",
            stagedExtraction: {
              create: { kind: "lab_report", data, modelVersion: "test", overallConfidence: 0.7 },
            },
          },
        });
        return "";
      }
      if (url.pathname === "/not-fresh") {
        // As ten minutes after signing in.
        await owner.session.updateMany({
          where: { user: { email } },
          data: { freshAuthAt: new Date(Date.now() - 10 * 60_000) },
        });
        return "";
      }
      res.statusCode = 404;
      return "";
    })().then(
      (body) => res.end(body),
      () => res.writeHead(500).end(),
    );
  }).listen(Number(process.env.CONTROL_PORT), "127.0.0.1");

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    control.close();
    if (api.exitCode === null && api.signalCode === null) {
      const exited = new Promise((resolve) => api.once("exit", resolve));
      api.kill("SIGTERM");
      await exited;
    }
    const redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: null,
    });
    const queue = new Queue(queueName, { connection: redis });
    await queue.obliterate({ force: true });
    await queue.close();
    await redis.quit();
    await rm(uploads, { recursive: true, force: true });
    await owner.$disconnect();
    await ses.close();
    await lab.close();
    await db.drop();
    process.exit();
  };
  process.on("SIGTERM", () => void stop());
  process.on("SIGINT", () => void stop());
  api.once("exit", () => void stop());
}

void main();
