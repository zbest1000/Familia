// Reads each document in a process of its own.
//
// Files come from strangers, and the libraries that open them can hang, use up the
// processor or crash. A process can be stopped whatever it is doing, and takes
// nothing else with it. It also gets none of the worker's passwords.

import { fork } from "node:child_process";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

import { ReadError } from "./errors.js";

import type { ExtractionResult } from "./extract.js";

export type DocumentFile = { buffer: Buffer; contentType: string };

export type Answer =
  | { result: ExtractionResult }
  | { failure: { errorClass: string; retry: boolean } };

// 20 pages full of small print took about 4 minutes on one busy processor.
// terminationGracePeriodSeconds in 40-ocr-worker-deployment.yaml must stay above this.
const TIME_LIMIT_MS = 5 * 60_000;

// .ts under tsx, .js when built
const READER = fileURLToPath(
  new URL(`./reader-process${extname(import.meta.url)}`, import.meta.url),
);

const KEPT_VARIABLES = ["PATH", "NODE_ENV", "NODE_OPTIONS"];

/** Settles only when the process has ended. Rejects with a ReadError. */
export function readInOwnProcess(
  file: DocumentFile,
  { timeLimitMs = TIME_LIMIT_MS, script = READER } = {},
): Promise<ExtractionResult> {
  return new Promise((resolve, reject) => {
    let answer: Answer = { failure: { errorClass: "ReaderCrashed", retry: true } };
    const child = fork(script, [], {
      env: Object.fromEntries(
        Object.entries(process.env).filter(([name]) => KEPT_VARIABLES.includes(name)),
      ),
      // Warnings of the libraries can quote the document.
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      serialization: "advanced",
    });
    const stopWith = (last: Answer) => {
      answer = last;
      child.kill("SIGKILL");
    };
    const settle = () => {
      clearTimeout(timer);
      if ("result" in answer) resolve(answer.result);
      else reject(new ReadError(answer.failure.errorClass, answer.failure));
    };
    const timer = setTimeout(
      // Not again: it would take as long the next time.
      () => stopWith({ failure: { errorClass: "TimeLimit", retry: false } }),
      timeLimitMs,
    );
    child.once("message", (message) => stopWith(message as Answer));
    child.once("exit", settle);
    // Either it did not start, and there will be no exit, or it is about to exit.
    child.on("error", () => {
      if (child.pid === undefined) settle();
    });
    child.send(file, () => {});
  });
}
