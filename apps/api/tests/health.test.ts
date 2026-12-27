import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";

import { Logger } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let userDb: UserDbService;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  // The connection the running app uses, not a separate one with the same URL.
  userDb = app.get(UserDbService);
});

afterAll(async () => {
  await app?.close();
  await db?.drop();
});

it("connects as a restricted role", async () => {
  const [r] = await userDb.runForAnyAccount(
    "any user",
    (tx) => tx.$queryRaw<{ su: boolean; bypass: boolean; owned: bigint }[]>`
    SELECT rolsuper AS su, rolbypassrls AS bypass,
      (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tableowner=current_user) AS owned
    FROM pg_roles WHERE rolname = current_user`,
  );
  expect(r).toEqual({ su: false, bypass: false, owned: 0n });
});

it("reports ready", () => request(app.getHttpServer()).get("/health/ready").expect(200));

it("reports the database as usable", async () => {
  const res = await request(app.getHttpServer()).get("/health/ready");
  expect(res.body).toEqual({ status: "ok", checks: { postgres: "ok" } });
});

/** Stands between the app and Postgres, so that a test can cut the connection. */
async function startProxy(targetUrl: string) {
  const target = new URL(targetUrl);
  const sockets = new Set<Socket>();
  let frozen = false;
  const server: Server = createServer((client) => {
    const upstream = connect(Number(target.port || 5432), target.hostname);
    for (const [from, to] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      sockets.add(from);
      from.on("error", () => to.destroy());
      from.on("close", () => to.destroy());
      from.on("data", (chunk) => {
        if (!frozen) to.write(chunk);
      });
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = new URL(targetUrl);
  url.hostname = "127.0.0.1";
  url.port = String((server.address() as AddressInfo).port);
  return {
    url: url.toString(),
    /** Connections stay open, but nothing gets through any more. */
    freeze: () => {
      frozen = true;
    },
    /** Ends every connection and refuses new ones. */
    stop: () => {
      server.close();
      sockets.forEach((s) => s.destroy());
    },
  };
}

it.each(["stop", "freeze"] as const)(
  "reports 503 on /health/ready and 200 on /health when Postgres is gone (%s)",
  async (failure) => {
    const logged = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
    const proxy = await startProxy(db.systemUrl);
    const other = await createTestApp({ ...db, systemUrl: proxy.url });
    try {
      const http = request(other.getHttpServer());
      await http.get("/health/ready").expect(200);
      if (failure === "stop") proxy.stop();
      else proxy.freeze();
      const degraded = { status: "degraded", checks: { postgres: "unreachable" } };
      expect((await http.get("/health/ready").expect(503)).body).toEqual(degraded);
      expect((await http.get("/health").expect(200)).body).toEqual(degraded);
      await http.get("/health/live").expect(200);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining("postgres check failed"));
    } finally {
      logged.mockRestore();
      proxy.stop();
      await other.close();
    }
  },
);
