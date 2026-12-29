// The cards for Google Wallet and Apple Wallet: what is in them, who gets one, and that there
// is none until the owner has registered. All keys here are made up.

import { execFileSync } from "node:child_process";
import { createHash, createPublicKey, verify, X509Certificate } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, inflateSync } from "node:zlib";

import { APP_NAME } from "@familia/copy";
import { generateToken } from "@familia/crypto";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { readWallets, Wallets } from "../src/emergency/wallet/wallet-settings";
import { googleSaveLink } from "../src/emergency/wallet/google-pass";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { sender, type TestUser } from "./support/records";
import {
  ISSUER_ID,
  PASS_TYPE_ID,
  SERVICE_EMAIL,
  TEAM_ID,
  unzip,
  walletEnv,
} from "./support/wallet-keys";

import type { INestApplication } from "@nestjs/common";

const GOOGLE = "/emergency/wallet/google";
const APPLE = "/emergency/wallet/apple";
const SAVE = "https://pay.google.com/gp/v/save/";
const ORIGIN = "https://familia.example";
const originalEnv = { ...process.env };
const env = walletEnv();
const fromBase64 = (text = "") => Buffer.from(text, "base64").toString("utf8");

let db: TestDb;
let owner: PrismaClient;
let app: INestApplication;
let me: TestUser;
let people = 0;
const send = sender(() => app);
const logged: string[] = [];
const record = (...args: unknown[]) =>
  void logged.push(args.map((a) => (a instanceof Error ? a.stack : JSON.stringify(a))).join(" "));
const logger = { log: record, warn: record, error: record, debug: record, verbose: record };

const settings = (changes: Record<string, string | undefined> = {}) =>
  readWallets((name) => ({ ...env, ...changes })[name]);

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

beforeEach(async () => {
  people += 1;
  me = await createUser(db, `person-${people}@example.com`);
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
  process.env = originalEnv;
});

async function start(more: Record<string, string>) {
  process.env = { ...originalEnv, WEB_ORIGINS: ORIGIN, ...more };
  app = await createTestApp(db, logger);
  Logger.overrideLogger(logger);
  app.getHttpAdapter().getInstance().set("trust proxy", 1);
}

let requests = 0;
/** From another network each time, because there is a limit for each. */
const post = (who: TestUser, path: string, body?: object) =>
  send(who, "post", path, body).set("X-Forwarded-For", `10.2.0.${(requests += 1) % 250}`);

/** Someone with health records, all of them on the card, and with the code on. */
async function withCode(who = me): Promise<string> {
  const mine = { userId: who.userId, profileId: who.profileId, source: "manual" };
  await owner.user.update({
    where: { id: who.userId },
    data: { firstName: "Zoë", lastName: "Zebralast", bloodType: "O-" },
  });
  const { id: allergy } = await owner.allergy.create({
    data: { ...mine, allergen: "Zebracillin", allergyType: "drug" },
  });
  const { id: condition } = await owner.condition.create({
    data: { ...mine, name: "Zebraitis", status: "active" },
  });
  const choice = {
    ...{ showName: true, showBirthDate: true, bloodType: "O-" },
    contacts: [{ name: "Zebracontact", relation: "", phone: "+1 555 0100" }],
    items: [
      { kind: "allergy", id: allergy, sensitive: false },
      { kind: "condition", id: condition, sensitive: false },
    ],
  };
  await send(who, "patch", "/emergency/card", { choice, since: null }).expect(200);
  const { body } = await post(who, "/emergency/link").expect(201);
  return (body.url as string).split("#")[1] ?? "";
}

/** Nothing about health, no last name, no address or ID of the person. */
function expectNothingPrivate(card: string, who = me) {
  // What is random or the time could have any digits and letters in it, also "555" and "O-".
  const text = card
    .replace(/#[\w-]{43}(?=")/g, "#code")
    .replace(/[0-9a-f]{32}(?=")/g, "random")
    .replace(/"iat":\d+/, '"iat":0');
  expect(text).not.toMatch(/zebra|O-"|555|1985|@example\.com|birth|allerg|condition|medic/i);
  expect(text).not.toContain(who.userId);
  expect(text).not.toContain(who.profileId);
}

/** The two parts of a JWT, after its signature was checked with the key's public half. */
function openJwt(url: string) {
  expect(url.startsWith(SAVE)).toBe(true);
  const [header = "", claims = "", signature = ""] = url.slice(SAVE.length).split(".");
  const { private_key: key } = JSON.parse(
    fromBase64(env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY),
  ) as Record<string, string>;
  const isSigned = verify(
    "sha256",
    Buffer.from(`${header}.${claims}`),
    createPublicKey(key ?? ""),
    Buffer.from(signature, "base64url"),
  );
  expect(isSigned).toBe(true);
  const read = (part: string) =>
    JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
  return { header: read(header), claims: read(claims) };
}

/** What openssl says about the signature of a .pkpass: another program than the one we wrote. */
function checkWithOpenssl(manifest: Buffer, signature: Buffer): string {
  const folder = mkdtempSync(join(tmpdir(), "familia-pkpass-"));
  try {
    writeFileSync(join(folder, "manifest.json"), manifest);
    writeFileSync(join(folder, "signature"), signature);
    writeFileSync(join(folder, "ca.pem"), fromBase64(env.APPLE_WALLET_WWDR_CERTIFICATE));
    const ask = (...args: string[]) =>
      execFileSync("openssl", args, { cwd: folder, stdio: ["ignore", "pipe", "pipe"] });
    const signed = ["-inform", "DER", "-in", "signature"];
    const trusted = ["-CAfile", "ca.pem", "-purpose", "any"];
    // It fails with an error if anything is wrong.
    const said = ask("cms", "-verify", ...signed, "-content", "manifest.json", ...trusted);
    expect(said.equals(manifest)).toBe(true);
    return ask("cms", "-cmsout", "-print", ...signed, "-noout").toString("utf8");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("with the settings", () => {
  beforeAll(() => start(env));
  afterAll(() => app?.close());

  it("offers both", async () => {
    const { body } = await send(me, "get", "/emergency/wallet").expect(200);
    expect(body).toEqual({ google: true, apple: true });
  });

  it("makes a link for Google Wallet with exactly what is allowed", async () => {
    const token = await withCode();
    const { body } = await post(me, GOOGLE, { token, withName: true }).expect(200);
    const { header, claims } = openJwt(body.url);
    const page = `${ORIGIN}/e#${token}`;
    const text = (value: string) => ({ defaultValue: { language: "en", value } });
    expect(header).toEqual({ alg: "RS256", typ: "JWT" });
    expect(claims).toEqual({
      iss: SERVICE_EMAIL,
      aud: "google",
      typ: "savetowallet",
      iat: expect.any(Number) as number,
      origins: [ORIGIN],
      payload: {
        genericClasses: [{ id: `${ISSUER_ID}.emergency` }],
        genericObjects: [
          {
            id: expect.stringMatching(new RegExp(`^${ISSUER_ID}\\.[0-9a-f]{32}$`)) as string,
            classId: `${ISSUER_ID}.emergency`,
            cardTitle: text(APP_NAME),
            header: text("Zoë"),
            subheader: text("Emergency information"),
            hexBackgroundColor: "#0f172a",
            barcode: { type: "QR_CODE", value: page },
            linksModuleData: { uris: [{ uri: page, description: "Emergency information" }] },
          },
        ],
      },
    });
    expectNothingPrivate(JSON.stringify(claims));

    // Without a name unless they ask for it, and each time another card.
    const again = await post(me, GOOGLE, { token, withName: false }).expect(200);
    const plain = JSON.stringify(openJwt(again.body.url).claims);
    expect(plain).not.toContain("Zoë");
    expect(plain).toContain('"header":{"defaultValue":{"language":"en","value":"Emergency inf');
    expect(again.body.url).not.toBe(body.url);
  });

  it("keeps the link for Google short enough, whatever the name", async () => {
    const token = await withCode();
    const name = "漢".repeat(100);
    await owner.user.update({ where: { id: me.userId }, data: { firstName: name } });
    const { body } = await post(me, GOOGLE, { token, withName: true }).expect(200);
    expect(JSON.stringify(openJwt(body.url).claims)).toContain(`"${"漢".repeat(20)}"`);
    expect(body.url.length).toBeLessThanOrEqual(1800);
  });

  it("makes a signed .pkpass with exactly what is allowed", async () => {
    const token = await withCode();
    const res = await post(me, APPLE, { token, withName: true })
      .buffer(true)
      .parse((message, done) => {
        const parts: Buffer[] = [];
        message.on("data", (part: Buffer) => parts.push(part));
        message.on("end", () => done(null, Buffer.concat(parts)));
      })
      .expect(200)
      .expect("Content-Type", "application/vnd.apple.pkpass")
      .expect("Cache-Control", "no-store");
    const { signature, ...files } = unzip(res.body as Buffer);
    const { "manifest.json": manifest, ...listed } = files;
    expect(Object.keys(listed).sort()).toEqual([
      ...["icon.png", "icon@2x.png", "icon@3x.png", "pass.json"],
    ]);

    // Each file is in the list with its hash, and the list is signed.
    const sha1 = (content: Buffer) => createHash("sha1").update(content).digest("hex");
    expect(JSON.parse(String(manifest))).toEqual(
      Object.fromEntries(Object.entries(listed).map(([name, content]) => [name, sha1(content)])),
    );
    const about = checkWithOpenssl(manifest as Buffer, signature as Buffer);
    expect(about).toContain("signingTime");
    // The list is not in it a second time.
    expect(about).toMatch(/eContent: <ABSENT>/);
    expect(about.match(/d\.certificate/g)).toHaveLength(2);

    const page = `${ORIGIN}/e#${token}`;
    const pass = JSON.parse(String(listed["pass.json"])) as object;
    expect(pass).toEqual({
      formatVersion: 1,
      passTypeIdentifier: PASS_TYPE_ID,
      teamIdentifier: TEAM_ID,
      serialNumber: expect.stringMatching(/^[0-9a-f]{32}$/) as string,
      organizationName: APP_NAME,
      description: "Emergency information",
      logoText: APP_NAME,
      foregroundColor: "rgb(255, 255, 255)",
      backgroundColor: "rgb(15, 23, 42)",
      sharingProhibited: true,
      barcodes: [{ format: "PKBarcodeFormatQR", message: page, messageEncoding: "iso-8859-1" }],
      generic: {
        primaryFields: [{ key: "what", value: "Emergency information" }],
        secondaryFields: [{ key: "name", value: "Zoë" }],
        backFields: [{ key: "link", value: page }],
      },
    });
    expectNothingPrivate(JSON.stringify(pass));

    for (const [name, size] of [
      ["icon.png", 29],
      ["icon@2x.png", 58],
      ["icon@3x.png", 87],
    ] as const) {
      const icon = listed[name] as Buffer;
      expect(icon.subarray(1, 4).toString()).toBe("PNG");
      expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([size, size]);
      const length = icon.readUInt32BE(33);
      const data = icon.subarray(41, 41 + length);
      expect(inflateSync(data)).toHaveLength(size * (1 + 3 * size));
      expect(icon.readUInt32BE(41 + length)).toBe(crc32(icon.subarray(37, 41 + length)));
    }
  });

  it("makes no card with another code than the person's own of today", async () => {
    const old = await withCode();
    const other = await createUser(db, `other-${people}@example.com`);
    const theirs = await withCode(other);
    const { body } = await post(me, "/emergency/link").expect(201);
    const token = (body.url as string).split("#")[1] ?? "";
    for (const path of [GOOGLE, APPLE]) {
      for (const wrong of [old, theirs, generateToken(32)]) {
        const res = await post(me, path, { token: wrong, withName: true }).expect(409);
        expect(res.body).toEqual({ error: "code_changed" });
      }
      await post(me, path, { token }).expect(400);
      await post(me, path, { token: "short", withName: false }).expect(400);
      await post(me, path, { token, withName: false, note: "x" }).expect(400);
      await post(me, path, { token, withName: false }).expect(200);
    }
    // Off again: the code on the card opens nothing, and no card is made any more.
    await send(me, "delete", "/emergency/link").expect(204);
    await post(me, "/emergency/open", { token }).expect(404);
    for (const path of [GOOGLE, APPLE]) {
      await post(me, path, { token, withName: false }).expect(409);
    }
  });

  it("notes in the activity that a card was made, and nothing of what is on it", async () => {
    const token = await withCode();
    await post(me, GOOGLE, { token, withName: true }).expect(200);
    const entries = await owner.auditEntry.findMany({
      where: { actorUserId: me.userId, eventType: "emergency.profile_updated" },
      orderBy: { createdAt: "desc" },
    });
    expect(entries[0]?.metadata).toEqual({ kind: "wallet" });
  });

  it("logs no code, no card and no key", async () => {
    const token = await withCode();
    const { body } = await post(me, GOOGLE, { token, withName: true }).expect(200);
    await post(me, APPLE, { token, withName: true }).expect(200);
    await post(me, APPLE, { token: generateToken(32), withName: true }).expect(409);
    const all = logged.join("\n");
    expect(all).not.toContain(token);
    expect(all).not.toContain(body.url.slice(SAVE.length, SAVE.length + 40));
    expect(all).not.toMatch(/PRIVATE KEY|Zoë|gserviceaccount/);
    for (const value of Object.values(env)) expect(all).not.toContain(value.slice(0, 60));
  });
});

describe("without the settings", () => {
  beforeAll(() => start(Object.fromEntries(Object.keys(env).map((name) => [name, ""]))));
  afterAll(() => app?.close());

  it("offers nothing and makes nothing", async () => {
    const { body } = await send(me, "get", "/emergency/wallet").expect(200);
    expect(body).toEqual({ google: false, apple: false });
    const token = await withCode();
    for (const path of [GOOGLE, APPLE]) {
      const res = await post(me, path, { token, withName: true }).expect(404);
      expect(res.body).toEqual({ error: "not_found" });
    }
  });
});

describe("the settings", () => {
  afterEach(() => vi.useRealTimers());

  it("are read in base64, and also as text on one line", () => {
    expect(settings()).toMatchObject({ google: { issuerId: ISSUER_ID }, problems: [] });
    const oneLine = (name: string) => fromBase64(env[name]).trim().replaceAll("\n", "\\n");
    const changes = Object.fromEntries(
      ["APPLE_WALLET_CERTIFICATE", "APPLE_WALLET_KEY", "APPLE_WALLET_WWDR_CERTIFICATE"].map(
        (name) => [name, oneLine(name)],
      ),
    );
    const account = fromBase64(env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY);
    const found = settings({ ...changes, GOOGLE_WALLET_SERVICE_ACCOUNT_KEY: account });
    expect(found.problems).toEqual([]);
    expect(found.apple?.certificate.serialNumber).toBe(
      new X509Certificate(fromBase64(env.APPLE_WALLET_CERTIFICATE)).serialNumber,
    );
  });

  it("offer one wallet without the other", () => {
    const none = Object.fromEntries(
      Object.keys(env)
        .filter((name) => name.startsWith("APPLE"))
        .map((name) => [name, undefined]),
    );
    const found = settings(none);
    expect([found.google !== null, found.apple, found.problems]).toEqual([true, null, []]);
  });

  it("offer nothing when one is missing or wrong, and name it without its value", () => {
    const other = walletEnv();
    const wrong: [string, string | undefined][] = [
      ...Object.keys(env).flatMap((name): [string, string | undefined][] => [
        [name, undefined],
        [name, "zebra-secret"],
      ]),
      // Not the pair of the certificate, or not the one that issued it.
      ["APPLE_WALLET_KEY", other.APPLE_WALLET_KEY],
      ["APPLE_WALLET_WWDR_CERTIFICATE", other.APPLE_WALLET_WWDR_CERTIFICATE],
      // Those of someone else.
      ["GOOGLE_WALLET_SERVICE_ACCOUNT_KEY", '{"client_email":"zebra@secret"}'],
    ];
    for (const [name, value] of wrong) {
      const found = settings({ [name]: value });
      expect(found.problems, name).toContain(name);
      expect(JSON.stringify(found.problems)).not.toMatch(/zebra/);
      const isGoogle = name.startsWith("GOOGLE");
      expect(isGoogle ? found.google : found.apple, name).toBeNull();
      expect(isGoogle ? found.apple : found.google, name).not.toBeNull();
    }
    // The certificate says which team and which kind of card it is for.
    for (const change of [
      { APPLE_WALLET_TEAM_ID: "ZZZZZ99999" },
      { APPLE_WALLET_PASS_TYPE_ID: "pass.example.other" },
    ]) {
      expect(settings(change)).toMatchObject({
        apple: null,
        problems: ["APPLE_WALLET_CERTIFICATE"],
      });
    }
  });

  const walletsWith = (values: Record<string, string>) => {
    Logger.overrideLogger(logger);
    return new Wallets(new ConfigService(values));
  };

  it("stop the card for Apple Wallet once the certificate has run out", () => {
    const wallets = walletsWith(env);
    expect(wallets.apple).not.toBeNull();
    vi.useFakeTimers({ now: Date.now() + 40 * 24 * 60 * 60_000, toFake: ["Date"] });
    expect(wallets.apple).toBeNull();
    expect(wallets.google).not.toBeNull();
    logged.length = 0;
    walletsWith(env);
    expect(logged.join("\n")).toContain("a certificate of Apple is not valid today");
  });

  it("write only the names of the wrong ones into the log", () => {
    logged.length = 0;
    walletsWith({ ...env, APPLE_WALLET_KEY: "zebra-secret" });
    const lines = logged.join("\n");
    expect(lines).toContain("a wallet card is not offered: check APPLE_WALLET_KEY");
    expect(lines).not.toContain("zebra-secret");
  });
});

it("a link has the time at which it was made", () => {
  const { google } = settings();
  if (!google) throw new Error("no settings");
  const at = new Date("2026-12-29T10:00:00Z");
  const card = { url: `${ORIGIN}/e#x`, firstName: null };
  const { claims } = openJwt(googleSaveLink(card, google, { origin: ORIGIN, at }));
  expect(claims.iat).toBe(at.getTime() / 1000);
});

it("the look for private things ignores what is random, and nothing else", () => {
  const card = (more: object) =>
    JSON.stringify({
      iat: 1985555000,
      id: `1.${"5".repeat(32)}`,
      url: `/e#${"O-".padStart(43, "5")}`,
      ...more,
    });
  expect(() => expectNothingPrivate(card({}))).not.toThrow();
  for (const value of ["+1 555 0100", "1985-05-01", "O-", me.userId, me.profileId]) {
    expect(() => expectNothingPrivate(card({ value }))).toThrow();
  }
});
