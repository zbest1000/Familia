// How the rate limit tells clients apart. The limits themselves are in otp.test.ts.

import { Controller, Get, type INestApplication, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";

import { ClientAddressThrottlerGuard, clientNetwork } from "../src/common/throttler.guard";

const WINDOW_MS = 1_000;

@Controller()
class PingController {
  @Get("ping")
  ping(): string {
    return "pong";
  }
}

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: WINDOW_MS, limit: 3 }])],
  controllers: [PingController],
  providers: [{ provide: APP_GUARD, useClass: ClientAddressThrottlerGuard }],
})
class PingModule {}

let app: INestApplication;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [PingModule] }).compile();
  app = module.createNestApplication();
  app.getHttpAdapter().getInstance().set("trust proxy", 1);
  await app.listen(0, "127.0.0.1");
});

afterAll(() => app?.close());

const ping = async (client: string) =>
  (await request(app.getHttpServer()).get("/ping").set("X-Forwarded-For", client)).status;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("does not carry one client's requests over when another client is released", async () => {
  const [blocked, ordinary] = ["192.0.2.1", "192.0.2.2"];
  for (const status of [200, 200, 200, 429]) expect(await ping(blocked)).toBe(status);

  await wait(WINDOW_MS / 2);
  for (let i = 0; i < 3; i++) expect(await ping(ordinary)).toBe(200);

  // The first client is released while the other's requests still count.
  await wait(WINDOW_MS / 2 + 100);
  expect(await ping(blocked)).toBe(200);

  // By now those are more than one window old, so they must not count.
  await wait(WINDOW_MS / 2 + 100);
  expect(await ping(ordinary)).toBe(200);
});

it("gives one IPv6 network one limit, and its neighbour another", async () => {
  for (const [host, status] of [
    ["2001:db8:1:2::1", 200],
    ["2001:db8:1:2:ffff::2", 200],
    ["2001:db8:1:2:3:4:5:6", 200],
    ["2001:db8:1:2:a:b:c:d", 429],
    ["2001:db8:1:3::1", 200],
  ] as const) {
    expect(await ping(host), host).toBe(status);
  }
});

it.each([
  ["198.51.100.7", "198.51.100.7"],
  ["::ffff:198.51.100.7", "198.51.100.7"],
  ["::ffff:c633:6407", "198.51.100.7"],
  ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
  ["2001:0DB8:0001:0002::6", "2001:db8:1:2::/64"],
  ["fe80::1%eth0", "fe80:0:0:0::/64"],
  ["::1", "0:0:0:0::/64"],
  [undefined, "unknown"],
])("counts %s as %s", (address, network) => {
  expect(clientNetwork(address)).toBe(network);
});
