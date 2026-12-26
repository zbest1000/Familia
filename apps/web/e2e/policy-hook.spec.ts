// The policy comes from preload.mjs, which Node.js runs before the server. These
// tests start servers in which it is late, broken or missing.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, request, type IncomingMessage, type Server } from "node:http";

import { expect, test } from "@playwright/test";

import { PORTS } from "../playwright.config";

import { ownWebEnv, startWeb, stopWeb, webCommand, type Preloads } from "./own-web";

import type { ChildProcess } from "node:child_process";

const HEADER = "content-security-policy";

/** Null while nothing listens. */
const get = (path: string, headers = {}) =>
  new Promise<{ res: IncomingMessage; body: string } | null>((resolve) => {
    const req = request({ port: PORTS.ownWeb, host: "127.0.0.1", path, headers, agent: false });
    req.on("error", () => resolve(null));
    req.on("response", (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ res, body }));
    });
    req.end();
  });

test("the very first answers have the policy", async () => {
  const [node = "", ...args] = webCommand();
  const web = spawn(node, args, { env: ownWebEnv("http://127.0.0.1:1"), stdio: "ignore" });
  try {
    const answers: Promise<{ res: IncomingMessage; body: string } | null>[] = [];
    const deadline = Date.now() + 15_000;
    // From before it listens until well after its first answer.
    let first = 0;
    while (Date.now() < (first || deadline)) {
      const answer = get("/signin");
      answers.push(answer);
      void answer.then((a) => a && (first ||= Date.now() + 500));
      await new Promise((resolve) => setTimeout(resolve, 3));
    }
    const got = (await Promise.all(answers)).filter((answer) => answer !== null);
    expect(got.length).toBeGreaterThan(5);
    const without = got.filter(({ res }) => !res.headers[HEADER]);
    expect(without.map(({ res }) => res.statusCode)).toEqual([]);
    expect(got.map(({ res }) => res.statusCode)).not.toContain(500);
  } finally {
    web.kill();
    await new Promise((resolve) => web.once("exit", resolve));
  }
});

test.describe("no page is served, whatever the visitor sends,", () => {
  const BROKEN: Record<string, Preloads> = {
    "when the hook does not run": {
      before: `
        import channel from "node:diagnostics_channel";
        import { syncBuiltinESMExports } from "node:module";
        channel.subscribe = () => {};
        syncBuiltinESMExports();`,
    },
    "when the policy can't be put in the answer": {
      before: `
        import { ServerResponse } from "node:http";
        const { setHeader } = ServerResponse.prototype;
        ServerResponse.prototype.setHeader = function (name, value) {
          return /content-security-policy/i.test(name) ? this : setHeader.call(this, name, value);
        };`,
    },
    "when putting it there fails": {
      before: `
        import { ServerResponse } from "node:http";
        const { setHeader } = ServerResponse.prototype;
        ServerResponse.prototype.setHeader = function (name, value) {
          if (/content-security-policy/i.test(name)) throw new Error("no");
          return setHeader.call(this, name, value);
        };
        process.on("uncaughtException", () => {});`,
    },
  };

  for (const [what, preloads] of Object.entries(BROKEN)) {
    test(what, async () => {
      const api: Server = createServer((_, res) => res.end("{}"));
      let web: ChildProcess | undefined;
      try {
        web = await startWeb(api, 60, preloads, 500);
        const policy = "script-src 'nonce-mine'";
        const proof = `${"0".repeat(64)} 127.0.0.1`;
        for (const headers of [
          {},
          { [HEADER]: policy },
          { [HEADER]: policy, "x-familia-policy": "undefined" },
          { [HEADER]: policy, "x-familia-policy": "" },
          { [HEADER]: policy, "x-familia-policy": proof, "x-familia-connection": proof },
        ]) {
          for (const path of ["/signin", "/", "/accept/x"]) {
            const answer = await get(path, headers);
            expect(answer?.res.statusCode, path).toBe(500);
            // Next.js' own page for errors, which shows "Something went wrong".
            expect(answer?.body).toContain('<html id="__next_error__">');
            expect(answer?.body).not.toContain("<h1");
          }
        }
      } finally {
        if (web) await stopWeb(api, web);
      }
    });
  }
});

/** The arguments of a command in package.json, without "node" at the start. */
function commandOf(name: "dev" | "start"): string[] {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<"dev" | "start", string>;
  };
  // eslint-disable-next-line security/detect-object-injection -- one of two fixed names
  return scripts[name]
    .replace(/-p \d+/, `-p ${PORTS.ownWeb}`)
    .split(" ")
    .slice(1);
}

test.describe("with NODE_ENV=development,", () => {
  const policyFrom = async (args: string[]) => {
    const env = {
      ...ownWebEnv("http://127.0.0.1:1"),
      NODE_ENV: "development" as const,
    };
    const web = spawn(process.execPath, args, { env, stdio: "ignore" });
    try {
      let policy: string | string[] | undefined;
      await expect
        .poll(async () => (policy = (await get("/signin"))?.res.headers[HEADER]), {
          timeout: 15_000,
        })
        .toBeTruthy();
      return String(policy);
    } finally {
      web.kill();
      await new Promise((resolve) => web.once("exit", resolve));
    }
  };

  test("the start command keeps the full policy", async () => {
    expect(await policyFrom(commandOf("start"))).not.toContain("unsafe");
  });

  test("only the dev command allows what Next.js needs there", async () => {
    // Its hook in a bare server, because `next dev` would write over the build.
    const [flag = "", hook = ""] = commandOf("dev");
    const server = `require("node:http").createServer((_, res) => res.end()).listen(${PORTS.ownWeb})`;
    expect(await policyFrom([flag, hook, "-e", server])).toContain("'unsafe-eval'");
  });
});

test("the server does not start without the hook", async () => {
  const [node = "", ...args] = webCommand();
  const server = args.at(-1) ?? "";
  const web = spawn(node, [server], { env: ownWebEnv("http://127.0.0.1:1") });
  let output = "";
  web.stderr.on("data", (chunk) => (output += chunk));
  const timer = setTimeout(() => web.kill("SIGKILL"), 15_000);
  const code = await new Promise((resolve) => web.once("exit", resolve));
  clearTimeout(timer);
  expect(output).toContain("Refusing to start: run Node.js with --import ./preload.mjs");
  expect(code).toBe(1);
});
