import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

// Port 1, because nothing needs to answer.
it("uses all of REDIS_URL, the database number included", async () => {
  vi.stubEnv("REDIS_URL", "rediss://someone:p%40ss@localhost:1/7");
  const { notificationsQueue } = await import("../src/index.js");
  const { options } = notificationsQueue.opts.connection as unknown as {
    options: Record<string, unknown>;
  };
  expect(options).toMatchObject({
    host: "localhost",
    port: 1,
    db: 7,
    username: "someone",
    password: "p@ss",
    tls: true,
    maxRetriesPerRequest: null,
  });
});
