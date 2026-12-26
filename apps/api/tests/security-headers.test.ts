// .github/workflows/security.yml leaves out six scan rules that report `helmet()`
// even though it sets these headers. This test takes their place.

import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";

const YEAR = 365 * 24 * 60 * 60;

let db: TestDb;
let app: INestApplication;
let base: string;
let bearer: string;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as { address(): AddressInfo }).address();
  base = `http://127.0.0.1:${port}`;
  ({ bearer } = await createUser(db, "headers@example.com"));
});

afterAll(async () => {
  await app?.close();
  await db?.drop();
});

const signedIn = () => ({ headers: { Authorization: `Bearer ${bearer}` } });
const badJson = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" };

it.each<[string, number, string, () => RequestInit]>([
  ["a record list", 200, "/health/conditions", signedIn],
  ["a request without a sign-in", 401, "/health/conditions", () => ({})],
  ["an unknown address", 404, "/nothing-here", () => ({})],
  ["a body that cannot be read", 400, "/auth/signin/start", () => badJson],
])("sends every security header with %s", async (_name, status, path, init) => {
  const res = await fetch(base + path, init());
  expect(res.status).toBe(status);

  const header = (name: string) => res.headers.get(name);
  const hsts = header("strict-transport-security") ?? "";
  expect(Number(/max-age=(\d+)/.exec(hsts)?.[1])).toBeGreaterThanOrEqual(YEAR);
  expect(hsts).toContain("includeSubDomains");
  expect(header("x-content-type-options")).toBe("nosniff");
  expect(header("x-dns-prefetch-control")).toBe("off");
  expect(header("x-download-options")).toBe("noopen");
  // "0" is right: the old browser filter that this header controls caused leaks itself.
  expect(header("x-xss-protection")).toBe("0");
  expect(header("x-powered-by")).toBeNull();
});
