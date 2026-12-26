import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const WORKER_ROOT = resolve(__dirname, "../../../../services/ocr-pipeline");

/**
 * Starts the real text-extraction worker. `env` is added to an environment that
 * holds no database URL at all.
 */
export function startWorker(env: Record<string, string | undefined>): {
  child: ChildProcess;
  output(): string;
} {
  const tsx = createRequire(join(WORKER_ROOT, "package.json")).resolve("tsx");
  const child = spawn(process.execPath, ["--import", tsx, "src/index.ts"], {
    cwd: WORKER_ROOT,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "test",
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
      // Never the real queue: this worker must not take another one's jobs.
      OCR_QUEUE_NAME: "ocr-test-idle",
      ...env,
    },
  });
  let output = "";
  const collect = (chunk: Buffer) => (output += chunk.toString());
  child.stdout?.on("data", collect);
  child.stderr?.on("data", collect);
  return { child, output: () => output };
}
