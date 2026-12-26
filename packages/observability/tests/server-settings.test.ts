import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import { assertStorageSettings, redisUrl } from "../src/server-settings.js";

const PASSWORD = "p4ssw0rd-never-shown";
const LIVE = ["production", "prod", "Development", "", undefined];

function refusal(run: () => unknown): string {
  try {
    run();
  } catch (err) {
    return `${(err as Error).stack}`;
  }
  return "started";
}

describe("redisUrl", () => {
  it.each(LIVE)("is required with NODE_ENV=%j", (NODE_ENV) => {
    for (const REDIS_URL of [undefined, "", " "]) {
      const message = refusal(() => redisUrl({ NODE_ENV, REDIS_URL }));
      expect(message).toContain("Refusing to start: REDIS_URL must be set");
    }
  });

  it.each(["development", "test"])("is the local server with NODE_ENV=%s", (NODE_ENV) => {
    expect(redisUrl({ NODE_ENV })).toBe("redis://localhost:6379");
  });

  it.each([
    ["a / in the password", `redis://default:${PASSWORD}/x@redis.example:6379`],
    ["a / after digits", `redis://default:12/${PASSWORD}@redis.example:6379`],
    ["a # in the password", `redis://default:12#${PASSWORD}@redis.example:6379`],
    ["a ? in the password", `redis://default:12?${PASSWORD}@redis.example:6379`],
    ["a % in the password", `redis://default:%${PASSWORD}@redis.example:6379`],
    ["a bad port", `redis://default:${PASSWORD}@redis.example:port`],
    ["a port that is too high", `redis://default:${PASSWORD}@redis.example:66666`],
    ["no server", `redis://default:${PASSWORD}@`],
    ["another protocol", `https://default:${PASSWORD}@redis.example`],
    ["no protocol", `default:${PASSWORD}@redis.example:6379`],
    ["a path that is no number", `redis://default:${PASSWORD}@redis.example/one`],
    ["only a password", PASSWORD],
  ])("refuses %s, without showing it", (_case, REDIS_URL) => {
    for (const NODE_ENV of ["production", "development"]) {
      const message = refusal(() => redisUrl({ NODE_ENV, REDIS_URL }));
      expect(message).toContain("Refusing to start: REDIS_URL must look like");
      expect(message).not.toContain(PASSWORD);
      expect(message).not.toContain("redis.example");
    }
  });

  // Each could mean something else to Node's old parser, which ioredis uses.
  const ODD = [...`!"$&'()*+,-.:;<=>[\\]^_\`{|}~ @`].map((character) => `a${character}b`);

  it("gives ioredis nothing that it misreads or prints", () => {
    const read = (values: string[]) => {
      const ioredis = pathToFileURL(createRequire(import.meta.url).resolve("ioredis")).href;
      const script = `
        const { default: Redis } = await import(${JSON.stringify(ioredis)});
        const read = ${JSON.stringify(values)}.map((url) => {
          const { host, port, db, username, password, tls } =
            new Redis(url, { lazyConnect: true }).options;
          return { host, port, db, username, password, tls };
        });
        process.on("warning", (w) => { console.error(w.message); process.exitCode = 1; });
        setImmediate(() => console.log(JSON.stringify(read)));`;
      const args = ["--input-type=module", "--eval", script];
      const { status, stdout, stderr } = spawnSync(process.execPath, args, {
        encoding: "utf8",
        timeout: 50_000,
      });
      expect(status, stdout + stderr).toBe(0);
      return JSON.parse(stdout) as object[];
    };
    const values = ODD.map((password) =>
      redisUrl({ REDIS_URL: `rediss://someone:${password}@redis.example:6380/7` }),
    );
    expect(read(values)).toEqual(
      ODD.map((password) => ({
        host: "redis.example",
        port: 6380,
        db: 7,
        username: "someone",
        password,
        tls: true,
      })),
    );
  }, 60_000);
});

describe("assertStorageSettings", () => {
  const S3 = {
    S3_REGION: "us-east-1",
    S3_BUCKET: "documents",
    AWS_ACCESS_KEY_ID: "id",
    AWS_SECRET_ACCESS_KEY: PASSWORD,
  };

  it.each(LIVE)("needs all of S3 with NODE_ENV=%j", (NODE_ENV) => {
    expect(refusal(() => assertStorageSettings({ ...S3, NODE_ENV }))).toBe("started");
    for (const name of Object.keys(S3)) {
      for (const value of ["", undefined]) {
        const message = refusal(() => assertStorageSettings({ ...S3, NODE_ENV, [name]: value }));
        expect(message).toContain(`Refusing to start: file storage needs ${name}`);
        expect(message).not.toContain(PASSWORD);
      }
    }
  });

  it("refuses the example keys, except with a server of one's own", () => {
    const example = { ...S3, AWS_ACCESS_KEY_ID: "test", AWS_SECRET_ACCESS_KEY: "test" };
    expect(refusal(() => assertStorageSettings(example))).toContain("example values");
    const local = { ...example, S3_ENDPOINT: "http://localhost:4566" };
    expect(refusal(() => assertStorageSettings(local))).toBe("started");
  });

  it.each(["development", "test"])("may be a folder with NODE_ENV=%s", (NODE_ENV) => {
    expect(refusal(() => assertStorageSettings({ NODE_ENV }))).toBe("started");
  });
});
