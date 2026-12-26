import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const SERVICES = resolve(__dirname, "../../../../services");

export type RunningWorker = { child: ChildProcess; output(): string };
type Env = Record<string, string | undefined>;

/**
 * Starts the real text-extraction worker. `env` is added to an environment that
 * holds no database URL at all.
 */
export const startWorker = (env: Env): RunningWorker => startService("ocr-pipeline", env);

/** The queue's name is fixed, so give it a Redis database of its own in REDIS_URL. */
export const startNotifier = (env: Env & { REDIS_URL: string }): RunningWorker =>
  startService("notifier", env);

function startService(name: string, env: Env): RunningWorker {
  const cwd = join(SERVICES, name);
  const tsx = createRequire(join(cwd, "package.json")).resolve("tsx");
  const child = spawn(process.execPath, ["--import", tsx, "src/index.ts"], {
    cwd,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "test",
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
      // Never the real queue: this worker must not take another one's jobs.
      OCR_QUEUE_NAME: "ocr-test-idle",
      ...env,
    },
  });
  return { child, output: collectOutput(child) };
}

export function collectOutput(child: ChildProcess): () => string {
  let output = "";
  const collect = (chunk: Buffer) => (output += chunk.toString());
  child.stdout?.on("data", collect);
  child.stderr?.on("data", collect);
  return () => output;
}

export async function stop(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((done) => child.once("exit", done));
  child.kill("SIGTERM");
  await exited;
}
