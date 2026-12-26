// Reads each document in a process of its own.
//
// Files come from strangers, and the libraries that open them can hang, use up the
// processor or crash. A process can be stopped whatever it is doing, and takes
// nothing else with it.
//
// This is no wall against a file that takes the process over. The worker's passwords
// are not in its environment, but it runs as the same user, so it could still read
// them from the worker's, and it can reach the network.

import { type ChildProcess, spawn, type SpawnOptions } from "node:child_process";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

import { type Answer, type ExtractionResult, parseAnswer } from "./answer.js";
import { ReadError } from "./errors.js";

import type { Duplex } from "node:stream";

export type DocumentFile = { buffer: Buffer; contentType: string };

// 20 pages full of small print took about 4 minutes on one busy processor.
// terminationGracePeriodSeconds in 40-ocr-worker-deployment.yaml must stay above this.
const TIME_LIMIT_MS = 5 * 60_000;

// .ts under tsx, .js when built
const READER = fileURLToPath(
  new URL(`./reader-process${extname(import.meta.url)}`, import.meta.url),
);

const KEPT_VARIABLES = ["PATH", "NODE_ENV", "NODE_OPTIONS"];

/**
 * For glibc. Otherwise it keeps much of what a page used, more on a machine with more
 * processors, and a later page then finds too little.
 */
const GIVE_BACK_MEMORY = {
  MALLOC_ARENA_MAX: "2",
  MALLOC_MMAP_THRESHOLD_: "131072",
  MALLOC_TRIM_THRESHOLD_: "131072",
};

/**
 * What one reading process may have. Two of them and the worker must fit in the 2 GB
 * of 40-ocr-worker-deployment.yaml. The largest pictures that we accept need 660.
 * Tesseract and canvas do not say when they get no more: see tesseract-thread.ts and
 * rasterize.ts.
 */
export const MEMORY_LIMIT_MB = 800;

/** The longest text that we keep, written as JSON, takes 300,000 at most. */
const MAX_ANSWER_BYTES = 1_000_000;

/**
 * On Linux the kernel holds the process to two limits.
 * Memory: it gets none above the limit, and crashes. Its address space is no measure,
 * because V8 and WebAssembly reserve far more than they use.
 * Processor time: for a busy process whose worker was killed, so that nobody else stops
 * it. Twice the time limit, because its threads can work at the same time.
 */
function startLimited(
  script: string,
  args: string[],
  timeLimitMs: number,
  options: SpawnOptions,
): ChildProcess {
  const command = [...process.execArgv, script, ...args];
  if (process.platform !== "linux") return spawn(process.execPath, command, options);
  const limits = [
    `--data=${MEMORY_LIMIT_MB * 1024 * 1024}`,
    `--cpu=${Math.ceil((2 * timeLimitMs) / 1000)}`,
  ];
  return spawn("prlimit", [...limits, "--", process.execPath, ...command], options);
}

/** Settles only when the process has ended. Rejects with a ReadError. */
export function readInOwnProcess(
  file: DocumentFile,
  { timeLimitMs = TIME_LIMIT_MS, script = READER } = {},
): Promise<ExtractionResult> {
  return new Promise((resolve, reject) => {
    const child = startLimited(script, [file.contentType], timeLimitMs, {
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(([name]) => KEPT_VARIABLES.includes(name)),
        ),
        ...GIVE_BACK_MEMORY,
      },
      // The file goes in through the first, the answer comes back through the last.
      // Between them: warnings of the libraries, which can quote the document.
      stdio: ["pipe", "ignore", "ignore", "pipe"],
    });
    // Missing when the process could not start.
    const answers = child.stdio?.[3] as Duplex | undefined;

    let stopped: Answer | undefined;
    const stopWith = (reason?: Answer) => {
      stopped ??= reason;
      child.kill("SIGKILL");
      answers?.destroy();
    };

    const received: Buffer[] = [];
    let bytes = 0;
    answers?.on("data", (part: Buffer) => {
      received.push(part);
      bytes += part.length;
      if (bytes > MAX_ANSWER_BYTES) stopWith(CRASHED);
    });
    answers?.once("end", () => stopWith());
    // The process can end while we write or read. What counts is the answer.
    answers?.on("error", () => {});
    child.stdin?.on("error", () => {});
    child.stdin?.end(file.buffer);

    const timer = setTimeout(
      // Not again: it would take as long the next time.
      () => stopWith({ failure: { errorClass: "TimeLimit", retry: false } }),
      timeLimitMs,
    );
    const settle = () => {
      clearTimeout(timer);
      const answer = stopped ?? parseAnswer(Buffer.concat(received).toString()) ?? CRASHED;
      if ("result" in answer) resolve(answer.result);
      else reject(new ReadError(answer.failure.errorClass, answer.failure));
    };
    // The process has ended, and all that it wrote is here.
    child.once("close", settle);
    // Either it did not start, and there will be no close, or it is about to end.
    child.on("error", () => {
      if (child.pid === undefined) settle();
    });
  });
}

const CRASHED: Answer = { failure: { errorClass: "ReaderCrashed", retry: true } };
