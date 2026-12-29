// Request bodies that the API refuses before a controller runs. Anyone can send
// them, so they get the right answer and leave no error in the log.

import { once } from "node:events";
import { connect, type AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TotpService } from "../src/auth/totp.service";
import { StorageService } from "../src/storage/storage.service";
import { VaultService } from "../src/vault/vault.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

const ZEBRA = "Zebra-condition"; // in every body: no answer or log line may repeat it
const JSON_TYPE = "application/json";
const FORM_TYPE = "application/x-www-form-urlencoded";
const FORM_DATA = "multipart/form-data; boundary=b";
const MB = 1024 * 1024;

let db: TestDb;
let app: INestApplication;
let port: number;
let bearer: string;
const logs: string[] = [];

beforeAll(async () => {
  db = await createTestDb();
  const record = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
  app = await createTestApp(db, { log: record, warn: record, error: record, fatal: record });
  await app.listen(0, "127.0.0.1");
  port = (app.getHttpServer() as { address(): AddressInfo }).address().port;
  ({ bearer } = await createUser(db, "bodies@example.com"));
});

afterAll(async () => {
  await app?.close();
  await db?.drop();
});

beforeEach(() => {
  logs.length = 0;
});

const head = (route: string, headers: Record<string, string>) =>
  [
    `${route.includes(" ") ? route : `POST ${route}`} HTTP/1.1`,
    "Host: api",
    "Connection: close",
    `Authorization: Bearer ${bearer}`,
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "\r\n",
  ].join("\r\n");

/** `route`: "/path", or "GET /path". Byte for byte, because HTTP clients repair or refuse some of these. */
async function send(route: string, headers: Record<string, string>, body: Buffer | string) {
  const bytes = Buffer.from(body as string);
  const socket = connect(port, "127.0.0.1");
  const chunks: Buffer[] = [];
  socket.on("data", (chunk: Buffer) => chunks.push(chunk));
  socket.write(head(route, { "Content-Length": String(bytes.length), ...headers }));
  socket.write(bytes);
  await once(socket, "close");
  const answer = Buffer.concat(chunks).toString();
  const json = answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  return { status: Number(answer.split(" ")[1]), body: JSON.parse(json) as unknown };
}

/** Breaks off in the middle of the body. */
async function breakOff(route: string, headers: Record<string, string>, body: string) {
  const socket = connect(port, "127.0.0.1");
  socket.write(head(route, { "Content-Length": "5000", ...headers }) + body);
  await sleep(200);
  socket.destroy();
  await sleep(300);
}

const part = (name: string, value: string, more = "") =>
  `--b\r\nContent-Disposition: form-data; name="${name}"${more}\r\n\r\n${value}\r\n`;
const file = (value = ZEBRA) => part("file", value, `; filename="${ZEBRA}.txt"`);

const invalid = [400, { error: "invalid_body" }];
const tooLarge = [413, { error: "too_large" }];
const unsupported = [415, { error: "unsupported_body" }];

type Case = [string, Record<string, string>, Buffer | string, unknown[]];

describe("any route", () => {
  const good = JSON.stringify({ email: `${ZEBRA}@example.com` });
  const manyFields = Array.from({ length: 1001 }, (_, i) => `${ZEBRA}${i}=1`).join("&");
  const cases: Case[] = [
    ["too large", { "Content-Type": JSON_TYPE }, `"${ZEBRA.repeat(10_000)}"`, tooLarge],
    [
      "too large once it is unpacked",
      { "Content-Type": JSON_TYPE, "Content-Encoding": "gzip" },
      gzipSync(JSON.stringify({ email: ZEBRA.repeat(10_000) })),
      tooLarge,
    ],
    ["too many fields", { "Content-Type": FORM_TYPE }, manyFields, tooLarge],
    ["broken JSON", { "Content-Type": JSON_TYPE }, `{"email": ${ZEBRA}`, invalid],
    ["JSON that is no object", { "Content-Type": JSON_TYPE }, `"${ZEBRA}"`, invalid],
    [
      "not packed as it says",
      { "Content-Type": JSON_TYPE, "Content-Encoding": "gzip" },
      good,
      invalid,
    ],
    [
      "an unknown encoding",
      { "Content-Type": JSON_TYPE, "Content-Encoding": ZEBRA },
      good,
      unsupported,
    ],
    ["an unknown charset", { "Content-Type": `${JSON_TYPE}; charset=${ZEBRA}` }, good, unsupported],
  ];
  it.each(cases)("refuses a body that is %s", async (_name, headers, body, expected) => {
    const res = await send("/auth/signin/start", headers, body);
    expect([res.status, res.body]).toEqual(expected);
    expect(logs).toEqual([]);
  });

  // Not read at all, so the controller finds that everything is missing.
  it.each([
    ["no content type", {}],
    ["another content type", { "Content-Type": "text/plain" }],
    ["a broken content type", { "Content-Type": `${JSON_TYPE}; ${ZEBRA}` }],
    ["a content type that is none", { "Content-Type": `;${ZEBRA}=` }],
  ])("refuses a body with %s", async (_name, headers) => {
    const res = await send("/auth/signin/start", headers as Record<string, string>, `{${ZEBRA}`);
    expect([400, 415]).toContain(res.status);
    expect(res.body).toHaveProperty("error");
    expect(JSON.stringify(res.body)).not.toMatch(/zebra/i);
    expect(logs).toEqual([]);
  });

  it("logs nothing when the client breaks off", async () => {
    await breakOff("/auth/signin/start", { "Content-Type": JSON_TYPE }, `{"email": "${ZEBRA}`);
    expect(logs).toEqual([]);
  });
});

describe("uploading a document", () => {
  const end = "--b--\r\n";
  const cases: Case[] = [
    ["JSON", { "Content-Type": JSON_TYPE }, JSON.stringify({ file: ZEBRA }), invalid],
    ["text", { "Content-Type": "text/plain" }, ZEBRA, invalid],
    ["without a content type", {}, ZEBRA, invalid],
    ["empty", {}, "", invalid],
    [
      "another kind of multipart",
      { "Content-Type": "multipart/mixed; boundary=b" },
      file(),
      invalid,
    ],
    ["without a boundary", { "Content-Type": "multipart/form-data" }, file() + end, invalid],
    [
      "with a broken content type",
      { "Content-Type": `multipart/form-data; boundary=b; ${ZEBRA}` },
      file() + end,
      [400, { error: "missing_file" }], // the parser does not read it
    ],
    [
      "with spaces in the content type",
      { "Content-Type": "multipart/form-data; boundary = b" },
      file() + end,
      invalid,
    ],
    [
      "with a NUL in the headers of the file",
      { "Content-Type": FORM_DATA },
      `--b\r\nContent-Disposition: form-data; name="file"; filename="x\0.txt"\r\nContent-Type: text/\0plain\r\n\r\nx\r\n${end}`,
      invalid,
    ],
    ["without an end", { "Content-Type": FORM_DATA }, file(), invalid],
    [
      "with a broken part",
      { "Content-Type": FORM_DATA },
      `--b\r\n${ZEBRA} ${ZEBRA}\r\n\r\nx\r\n${end}`,
      invalid,
    ],
    ["with two files", { "Content-Type": FORM_DATA }, file() + file() + end, invalid],
    [
      "with the file in another field",
      { "Content-Type": FORM_DATA },
      part(ZEBRA, "x", `; filename="x.txt"`) + end,
      invalid,
    ],
    [
      "with a file name that no disk accepts",
      { "Content-Type": FORM_DATA },
      part("file", "x", `; filename*=utf-8''${ZEBRA}%00.txt`) + end,
      invalid,
    ],
    [
      "without a file",
      { "Content-Type": FORM_DATA },
      part("title", ZEBRA) + end,
      [400, { error: "missing_file" }],
    ],
    ["too large", { "Content-Type": FORM_DATA }, file("x".repeat(25 * MB + 1)) + end, tooLarge],
  ];
  it.each(cases)("refuses a body that is %s", async (_name, headers, body, expected) => {
    const res = await send("/vault/documents", headers, body);
    expect([res.status, res.body]).toEqual(expected);
    expect(logs).toEqual([]);
  });

  it("logs nothing when the client breaks off", async () => {
    await breakOff("/vault/documents", { "Content-Type": FORM_DATA }, file().slice(0, -2));
    expect(logs).toEqual([]);
  });
});

describe("an error of our own that looks like a refused body", () => {
  const looks = (err: Error) =>
    Object.assign(err, {
      status: 413,
      statusCode: 413,
      expose: true,
      type: "entity.too.large",
      code: "LIMIT_FILE_SIZE",
    });

  it.each([
    ["Error", looks(new Error(ZEBRA))],
    ["SyntaxError", Object.assign(looks(new SyntaxError(ZEBRA)), { status: 400 })],
  ])("is still a logged 500: %s", async (kind, err) => {
    const expected = `request failed: status=500 class=${kind} code=none`;
    const undo = vi.spyOn(app.get(TotpService), "undo").mockRejectedValue(err);
    const upload = vi.spyOn(app.get(VaultService), "upload").mockRejectedValue(err);
    const token = JSON.stringify({ token: "Z".repeat(43) });
    try {
      for (const res of [
        await send("/auth/totp/undo", { "Content-Type": JSON_TYPE }, token),
        await send("/vault/documents", { "Content-Type": FORM_DATA }, `${file()}--b--\r\n`),
      ]) {
        expect([res.status, res.body]).toEqual([500, { error: "internal_error" }]);
      }
    } finally {
      undo.mockRestore();
      upload.mockRestore();
    }
    expect(logs).toHaveLength(2);
    for (const line of logs) expect(line).toContain(expected);
    expect(logs.join()).not.toMatch(/zebra/i);
  });

  it("is still a logged 500 when the storage fails", async () => {
    const put = vi.spyOn(app.get(StorageService), "put").mockRejectedValue(looks(new Error(ZEBRA)));
    const body = `${file()}--b--\r\n`;
    const res = await send("/vault/documents", { "Content-Type": FORM_DATA }, body);
    put.mockRestore();
    expect(res.status).toBe(500);
    expect(logs.filter((line) => line.includes("request failed"))).toHaveLength(1);
  });
});

// Postgres cannot store the character U+0000 in a text.
describe("a NUL character", () => {
  const NUL = `${ZEBRA}\0`;
  const ID = "7b7b7b7b-1111-4222-8333-444455556666";
  const web = { "X-Requested-With": "familia", Origin: "http://localhost:3001", Authorization: "" };

  const refusedText = async (
    route: string,
    headers: Record<string, string> = {},
    body: Buffer | string = "",
  ) => {
    const res = await send(route, headers, body);
    expect([route, res.status]).toEqual([route, 400]);
    expect(res.body).toMatchObject({ error: "validation_error", issues: [{ code: "custom" }] });
    expect(JSON.stringify(res.body)).not.toMatch(/zebra/i);
    expect(logs).toEqual([]);
  };

  it.each<[string, object, Record<string, string>?]>([
    ["/auth/signup/start", { email: NUL }],
    ["/web/auth/signup/confirm", { challengeId: ID, code: NUL }, web],
    ["/web/auth/signup/complete", { firstName: NUL }, web],
    ["/web/auth/signup/complete", { email: NUL }, web],
    ["/account/setup", { lastName: NUL }],
    ["PATCH /account", { firstName: NUL }],
    ["/account/consents", { kind: "terms", version: NUL }],
    ["/auth/signin/start", { email: NUL }],
    ["/auth/signin/verify", { challengeId: NUL, code: "12345678" }],
    ["/auth/signin/second-step", { challengeId: ID, code: NUL }],
    ["/auth/refresh", { refreshToken: NUL }],
    ["/web/auth/signin/verify", { challengeId: ID, code: NUL }, web],
    ["/auth/fresh", { method: "totp", code: NUL }],
    ["/auth/totp/undo", { token: NUL }],
    ["/health/conditions", { name: NUL }],
    ["/health/conditions", { name: "x", notes: NUL }],
    [`PATCH /health/conditions/${ID}`, { notes: NUL }],
    ["/health/medications", { name: NUL }],
    [`PATCH /health/medications/${ID}`, { name: NUL }],
    ["/health/check-ins", { freeText: NUL }],
    ["/health/check-ins", { symptoms: ["x", NUL] }],
    ["/health/check-ins", { more: [{ deep: { [NUL]: 1 } }] }],
    ["/wearables/samples", { samples: [{ rid: NUL }] }],
    ["/exports/doctor-packet", { reason: NUL }],
    [`/families/proposed/${ID}/agree`, { accept: { family_name_age: NUL } }],
    ["/doctor-shares/open", { token: NUL, code: "123456" }],
    ["/doctor-shares/notes", { token: ID, code: "123456", doctorName: NUL }],
    ["/family/alerts", { type: "emergency", topic: NUL, recipientUserIds: [ID] }],
  ])("is refused in JSON: %s %j", async (route, body, headers = {}) => {
    await refusedText(route, { "Content-Type": JSON_TYPE, ...headers }, JSON.stringify(body));
  });

  it("is refused in form fields", async () => {
    const form = `email=${ZEBRA}%00`;
    await refusedText("/auth/signin/start", { "Content-Type": FORM_TYPE }, form);
    const upload = (more: string) => `${file()}${more}--b--\r\n`;
    const type = { "Content-Type": FORM_DATA };
    await refusedText("/vault/documents", type, upload(part("title", NUL)));
    await refusedText("/vault/documents", type, upload(part("other[a]", NUL)));
  });

  // The name becomes the title if none is sent. This one is "a" and half a pair.
  it.each<[string, string, string?]>([
    ["name", `filename*=utf-16le''%61%00%3D%D8\r\nContent-Type: text/plain`],
    ["name, with a title", `filename*=utf-16le''%61%00%3D%D8\r\nContent-Type: text/plain`, "x"],
  ])("is refused in the %s of a file", async (_name, more, title) => {
    const start = `--b\r\nContent-Disposition: form-data; name="file"; ${more}`;
    const body = `${title ? part("title", title) : ""}${start}\r\n\r\nx\r\n--b--\r\n`;
    await refusedText("/vault/documents", { "Content-Type": FORM_DATA }, body);
  });

  it.each([
    "GET /health/conditions?userId=Zebra%00",
    "GET /health/medications?userId=Zebra%00",
    "GET /health/check-ins?limit=1%00",
    "GET /audit?cursor=Zebra%00",
    "GET /audit?eventType=Zebra%00",
    "GET /audit?Zebra%00=1",
    "DELETE /family/notes/Zebra%00",
    "DELETE /families/proposed/Zebra%00",
    "DELETE /auth/sessions/Zebra%00",
    `GET /vault/documents/Zebra%00`,
  ])("is refused in the address: %s", async (route) => {
    await refusedText(route);
  });

  // Half of a pair, such as a cut emoji. The database refuses it just the same.
  it("is not the only one: half a character is refused too", async () => {
    for (const half of ["\\ud83d", "\\udc8a"]) {
      const body = `{"name": "${ZEBRA}${half}"}`;
      await refusedText("/health/conditions", { "Content-Type": JSON_TYPE }, body);
    }
  });

  it("does not take long to find, however deep the body is", async () => {
    const depth = 40_000;
    const body = `{"a":${"[".repeat(depth)}"\\u0000"${"]".repeat(depth)}}`;
    await refusedText("/auth/signin/start", { "Content-Type": JSON_TYPE }, body);
  });

  it("leaves other text alone", async () => {
    const name = "Größe \\u0000 \n 家族 💊";
    const body = JSON.stringify({ name, status: "active" });
    const res = await send("/health/conditions", { "Content-Type": JSON_TYPE }, body);
    expect([res.status, res.body]).toMatchObject([201, { name }]);
  });
});
