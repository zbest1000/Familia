// Whose address a request counts against, on the two ways to reach the API:
//
//   phone -> [proxies] ------------> API   TRUSTED_PROXY_HOPS counts these
//   web   -> [proxies] -> Next.js -> API   Next.js names the visitor, and
//                                          proves who it is with a secret

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";

import type { INestApplication } from "@nestjs/common";

const SECRET = "w".repeat(32);
const VISITOR = "198.51.100.7";
const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let owner: PrismaClient;
let app: INestApplication | undefined;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterEach(async () => {
  await app?.close();
  process.env = { ...originalEnv };
});

afterAll(async () => {
  await owner?.$disconnect();
  await ses?.close();
  await db?.drop();
});

const start = async (hops: string, secret = SECRET) => {
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: hops, WEB_PROXY_SECRET: secret });
  app = await createTestApp(db);
};

/** The address that the API recorded for a request with these headers. */
async function addressFor(headers: Record<string, string>): Promise<string | undefined> {
  const res = await request(app?.getHttpServer())
    .post("/auth/signin/start")
    .set(headers)
    .send({ email: "ada@example.com" })
    .expect(200);
  const challenge = await owner.authChallenge.findUniqueOrThrow({
    where: { id: res.body.challengeId },
  });
  return challenge.ipAddress?.replace(/^::ffff:/, "");
}

const fromWeb = (address: string, secret = SECRET) => ({
  "X-Familia-Client-Address": address,
  "X-Familia-Proxy-Secret": secret,
});

// 0: local and compose, where phones connect directly. 1: k8s, through the Ingress.
describe.each(["0", "1"])("with TRUSTED_PROXY_HOPS=%s", (hops) => {
  const direct = hops === "0" ? "127.0.0.1" : "203.0.113.9";
  // The Ingress writes this header itself. With no proxy, only a forger sends it.
  const phone = { "X-Forwarded-For": "203.0.113.9" };

  it("uses the visitor's address for a request through the web app", async () => {
    await start(hops);
    expect(await addressFor(fromWeb(VISITOR))).toBe(VISITOR);
    expect(await addressFor(fromWeb("2001:db8::1"))).toBe("2001:db8::1");
    // Whatever X-Forwarded-For says.
    expect(await addressFor({ ...fromWeb(VISITOR), "X-Forwarded-For": "6.6.6.6" })).toBe(VISITOR);
  });

  it("uses the connection or the trusted proxy for a phone", async () => {
    await start(hops);
    expect(await addressFor(phone)).toBe(direct);
  });

  it("does not believe a phone that claims to be the web app", async () => {
    await start(hops);
    for (const secret of ["", "wrong", `${SECRET}x`, SECRET.slice(1)]) {
      expect(await addressFor({ ...phone, ...fromWeb("6.6.6.6", secret) })).toBe(direct);
    }
    expect(await addressFor({ ...phone, "X-Familia-Client-Address": "6.6.6.6" })).toBe(direct);
  });

  it("does not believe an empty secret when none is set", async () => {
    await start(hops, "");
    expect(await addressFor({ ...phone, ...fromWeb("6.6.6.6", "") })).toBe(direct);
  });

  it("ignores something that is not an address", async () => {
    await start(hops);
    expect(await addressFor({ ...phone, ...fromWeb("not-an-address") })).toBe(direct);
  });
});

it("gives each web visitor their own limit", async () => {
  await start("0");
  const status = async (address: string) =>
    (await request(app?.getHttpServer()).post("/auth/signin/verify").set(fromWeb(address)).send({}))
      .status;
  for (let i = 0; i < 10; i++) expect(await status(VISITOR)).toBe(400);
  expect(await status(VISITOR)).toBe(429);
  expect(await status("198.51.100.8")).toBe(400);
});
