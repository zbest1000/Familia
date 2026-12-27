// What the servers send to the tracing service: the real API, notifier and document
// worker, with everything that OpenTelemetry records about them by itself, sending to
// a collector of our own. It stands for a system that must learn nothing about anyone.

import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import IORedis from "ioredis";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createTestDb, createUser, type TestDb } from "./support/db";
import { shareFamily } from "./support/families";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { DETAILS, FROM_PAGE } from "./support/sign-in";
import { collectOutput, startNotifier, startWorker, stop } from "./support/worker";

import type { AddressInfo } from "node:net";

const PORT = 23510;
const API = `http://127.0.0.1:${PORT}`;
// The notifier's queue has a fixed name, so this needs a Redis database of its own.
const REDIS_URL = new URL("/6", process.env.REDIS_URL ?? "redis://localhost:6379").href;
const OCR_QUEUE_NAME = "ocr-test-tracing";

type Span = {
  name: string;
  attributes: { key: string; value: Record<string, unknown> }[];
  events?: unknown[];
};
type ScopeSpans = { scope: { name: string }; spans: Span[] };
type Received = { path: string; body: string };

const received: Received[] = [];
const children: ChildProcess[] = [];
let collector: Server;
let db: TestDb;
let owner: PrismaClient;
let ses: FakeSes;
let redis: IORedis;
let uploads: string;
let apiOutput: () => string;

beforeAll(async () => {
  collector = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      received.push({ path: req.url ?? "", body: Buffer.concat(chunks).toString("utf8") });
      res.setHeader("Content-Type", "application/json").end("{}");
    });
  });
  await new Promise<void>((done) => collector.listen(0, "127.0.0.1", done));
  uploads = await mkdtemp(join(tmpdir(), "familia-tracing-"));
  redis = new IORedis(REDIS_URL);
  await redis.flushdb();
  ses = await startFakeSes();
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });

  const shared = {
    REDIS_URL,
    OCR_QUEUE_NAME,
    LOCAL_STORAGE_ROOT: uploads,
    OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${(collector.address() as AddressInfo).port}`,
    OTEL_BSP_SCHEDULE_DELAY: "100",
  };
  const { MIGRATION_DATABASE_URL: _owner, ...inherited } = process.env;
  const api = spawn(
    process.execPath,
    ["--require", join(__dirname, "support/typescript.cjs"), "src/main.ts"],
    {
      cwd: join(__dirname, ".."),
      env: {
        ...inherited,
        ...ses.env,
        ...shared,
        NODE_ENV: "test",
        PORT: String(PORT),
        DATABASE_URL: db.appUrl,
        SYSTEM_DATABASE_URL: db.systemUrl,
        OTEL_SERVICE_NAME: "test-api",
      },
    },
  );
  apiOutput = collectOutput(api);
  children.push(
    api,
    startNotifier({ ...shared, OTEL_SERVICE_NAME: "test-notifier" }).child,
    startWorker({
      ...shared,
      WORKER_DATABASE_URL: db.workerUrl,
      OTEL_SERVICE_NAME: "test-worker",
    }).child,
  );
  await vi.waitFor(
    async () => {
      const res = await fetch(`${API}/health/ready`).catch(() => null);
      if (!res?.ok) throw new Error(`the API is not ready:\n${apiOutput()}`);
    },
    { timeout: 45_000, interval: 250 },
  );
});

afterAll(async () => {
  await Promise.all(children.map(stop));
  await redis?.flushdb();
  await redis?.quit();
  await owner?.$disconnect();
  await ses?.close();
  await db?.drop();
  collector?.closeAllConnections();
  collector?.close();
  if (uploads) await rm(uploads, { recursive: true, force: true });
});

async function send(
  method: string,
  path: string,
  status: number,
  { bearer, body, headers }: SendOptions = {},
) {
  return (await sendAndRead(method, path, status, { bearer, body, headers })).body;
}

type SendOptions = {
  bearer?: string | undefined;
  body?: object | FormData | undefined;
  headers?: Record<string, string> | undefined;
};

async function sendAndRead(
  method: string,
  path: string,
  status: number,
  { bearer, body, headers }: SendOptions,
) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      "User-Agent": "marked-agent",
      // A visitor can write anything into these, and they are made to be passed on.
      traceparent: `00-${"ab".repeat(16)}-${"cd".repeat(8)}-01`,
      tracestate: "x=marked-state",
      baggage: "x=marked-baggage",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body ? { body: isForm ? body : JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  expect(`${method} ${path}: ${res.status} ${text}`).toContain(`: ${status} `);
  return {
    body: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text,
    cookies: res.headers.getSetCookie(),
  };
}

const services = (body: string): string[] =>
  [...body.matchAll(/"key":"service\.name","value":\{"stringValue":"([\w-]+)"\}/g)].map(
    ([, name]) => name ?? "",
  );

function spans(): (Span & { scope: string })[] {
  return received
    .filter(({ path }) => path === "/v1/traces")
    .flatMap(({ body }) => JSON.parse(body).resourceSpans as { scopeSpans: ScopeSpans[] }[])
    .flatMap(({ scopeSpans }) => scopeSpans)
    .flatMap(({ scope, spans }) => spans.map((span) => ({ ...span, scope: scope.name })));
}

it("says nothing about anyone, whatever they do and whatever goes wrong", async () => {
  // Signing up: an email address, a code, a name and a birth date.
  const email = "marked-address@example.com";
  const BORN = "1981-04-05";
  const start = await send("POST", "/auth/signup/start", 200, { body: { email } });
  const code = ses.lastCode();
  const { cookies } = await sendAndRead("POST", "/web/auth/signup/confirm", 204, {
    headers: FROM_PAGE,
    body: { challengeId: start.challengeId, code },
  });
  const [signup = ""] = cookies[0]?.split(";") ?? [];
  await send("POST", "/web/auth/signup/complete", 201, {
    headers: { ...FROM_PAGE, Cookie: signup },
    body: { ...DETAILS, firstName: "Markedfirst", lastName: "Markedlast", dateOfBirth: BORN },
  });
  const signin = await send("POST", "/auth/signin/start", 200, { body: { email } });
  const signedIn = await send("POST", "/auth/signin/verify", 200, {
    body: { challengeId: signin.challengeId, code: ses.lastCode() },
  });
  const bearer: string = signedIn.accessToken;
  const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email } });

  // Health records: words, and an ID in a path.
  const medicine = await send("POST", "/health/medications", 201, {
    bearer,
    body: { name: "Markedicine", doseText: "77 markedmg" },
  });
  await send("PATCH", `/health/medications/${medicine.id}`, 200, {
    bearer,
    body: { notes: "marked-notes" },
  });
  await send("GET", "/audit?eventType=marked-query", 200, { bearer });
  await send("GET", "/marked-unknown-path/marked-address@example.com", 404);

  // A document, which goes to the worker through Redis.
  const form = new FormData();
  form.set("title", "Marked title");
  form.set("file", new Blob(["marked content"], { type: "text/plain" }), "marked-file.txt");
  const document = await send("POST", "/vault/documents", 201, { bearer, body: form });
  await vi.waitFor(
    async () => {
      const { extractionState } = await owner.vaultDocument.findUniqueOrThrow({
        where: { id: document.id },
      });
      expect(extractionState).not.toBe("ocr_pending");
    },
    { timeout: 30_000, interval: 200 },
  );

  // An invite, whose link works for anyone who has it, and an alert in the sender's name.
  const invite = await send("POST", "/family/invites", 201, {
    bearer,
    body: { proposedRelationship: "cousin" },
  });
  const relative = await createUser(db, "marked-relative@example.com");
  await send("GET", `/family/invites/by-token/${invite.token}`, 200);
  await send("POST", `/family/invites/by-token/${invite.token}/accept`, 201, {
    bearer: relative.bearer,
    body: {},
  });
  await shareFamily(owner, userId, relative.userId);
  const alert = await send("POST", "/family/alerts", 201, {
    bearer,
    body: {
      type: "general_health_update",
      topic: "Markedtopic",
      recipientUserIds: [relative.userId],
    },
  });
  await vi.waitFor(async () => expect(await redis.zcard("bull:notifications:completed")).toBe(1), {
    timeout: 15_000,
    interval: 200,
  });
  // Nor does the queue hold more than it takes to send it.
  const [job] = await redis.keys("bull:notifications:alert*");
  expect(JSON.parse((await redis.hget(job ?? "", "data")) ?? "")).toEqual({
    channel: "push",
    recipientUserId: relative.userId,
    copyKey: "push.alertReceived",
  });

  // An error whose message quotes what the person entered.
  await owner.$executeRawUnsafe(`
    CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN RAISE EXCEPTION 'refused: %', NEW.name; END $$`);
  await owner.$executeRawUnsafe(
    `CREATE TRIGGER refuse BEFORE INSERT ON "Condition" FOR EACH ROW EXECUTE FUNCTION refuse()`,
  );
  await send("POST", "/health/conditions", 500, { bearer, body: { name: "Markeditis" } });

  // All of it has arrived. Metrics come each minute, and when a server stops.
  await Promise.all(children.map(stop));
  const everything = received.map(({ body }) => body).join("\n");
  expect(new Set(services(everything))).toEqual(
    new Set(["test-api", "test-notifier", "test-worker"]),
  );
  // The logs of all three servers have IDs in them.
  expect(new Set(received.map(({ path }) => path))).toEqual(new Set(["/v1/traces", "/v1/metrics"]));

  const about = [
    /marked/i,
    code,
    BORN,
    signup.split("=")[1] ?? "",
    signedIn.accessToken,
    signedIn.refreshToken,
    start.challengeId,
    userId,
    medicine.id,
    document.id,
    invite.id,
    invite.token,
    relative.userId,
    relative.bearer,
    alert.id,
    uploads,
  ];
  for (const secret of about) {
    const at = everything.search(
      secret instanceof RegExp ? secret : new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
    expect(at < 0 ? "" : everything.slice(Math.max(0, at - 200), at + 100)).toBe("");
  }
  // Nor any other ID, address or email address.
  expect(everything).not.toMatch(/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/i);
  expect(everything).not.toMatch(/127\.0\.0\.1|localhost|@example/);

  // It still says what was slow and what failed.
  const all = spans();
  const names = all.map((span) => span.name);
  expect(names).toEqual(
    expect.arrayContaining([
      "POST /web/auth/signup/complete",
      "PATCH /health/medications/:id",
      "GET /family/invites/by-token/:token",
      "MedicationsController.update",
      "SESv2.SendEmail",
    ]),
  );
  expect(all.map((span) => span.scope)).toContain("@opentelemetry/instrumentation-ioredis");
  const failed = all.filter((span) => span.name === "POST /health/conditions");
  expect(
    failed.map((span) => span.attributes.find((a) => /status_code/.test(a.key))?.value),
  ).toEqual([{ intValue: 500 }]);
  const errors = all.flatMap((span) => span.attributes.filter((a) => a.key === "error.type"));
  expect(errors.map((a) => a.value)).toContainEqual({
    stringValue: "PrismaClientUnknownRequestError",
  });
  expect(all.flatMap((span) => span.events ?? [])).toEqual([]);
}, 120_000);
