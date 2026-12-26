import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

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

const SERVICE = fileURLToPath(new URL("..", import.meta.url));

/** The real worker, until it logs `text` or ends. One that does neither is a failure. */
async function output(env: Record<string, string>, text: string): Promise<string> {
  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: SERVICE,
    env: { PATH: process.env.PATH, ...env },
  });
  let printed = "";
  const collect = (chunk: Buffer) => {
    printed += chunk.toString();
    // Not at once, so that whatever follows is seen as well.
    if (printed.includes(text)) setTimeout(() => child.kill("SIGKILL"), 300);
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  let hangs = false;
  const timer = setTimeout(() => {
    hangs = true;
    child.kill("SIGKILL");
  }, 50_000);
  await new Promise((done) => child.once("close", done));
  clearTimeout(timer);
  if (hangs) throw new Error(`The worker did not end. It printed:\n${printed}`);
  return printed;
}

it.each([
  ["is not set", {}, "REDIS_URL must be set"],
  ["is empty", { REDIS_URL: "" }, "REDIS_URL must be set"],
  [
    "cannot be read",
    { REDIS_URL: "redis://default:hunter2/x@localhost:1" },
    "REDIS_URL must look like",
  ],
])("does not start in production when REDIS_URL %s", async (_case, env, message) => {
  const printed = await output({ NODE_ENV: "production", ...env }, "worker started");
  expect(printed).toContain(`Refusing to start: ${message}`);
  expect(printed).not.toContain("worker started");
  expect(printed).not.toContain("hunter2");
});

it("never logs the password when Redis refuses it", async () => {
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      const commands = chunk.toString().match(/^\*\d+/gm) ?? [];
      socket.write(commands.map(() => "-WRONGPASS invalid username-password pair\r\n").join(""));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const { port } = server.address() as AddressInfo;
    const REDIS_URL = `redis://default:hunter2-secret@127.0.0.1:${port}`;
    const printed = await output({ REDIS_URL }, "WRONGPASS");
    expect(printed).toContain("WRONGPASS");
    expect(printed).not.toContain("hunter2");
  } finally {
    server.close();
  }
});
