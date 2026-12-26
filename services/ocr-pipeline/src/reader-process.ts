// Started by reader.ts, once for each document. Gets the file, answers, and is
// then stopped from outside. If it ends without an answer, reader.ts notices.

import { Socket } from "node:net";
import { buffer } from "node:stream/consumers";

import { errorClass, ReadError } from "./errors.js";
import { extract } from "./extract.js";

import type { Answer } from "./answer.js";

const answers = new Socket({ fd: 3 });
// The worker has gone.
answers.once("close", () => process.exit());
answers.on("error", () => {});
answers.resume();

const [, , contentType = ""] = process.argv;
const answer = await extract({ buffer: await buffer(process.stdin), contentType }).then(
  (result): Answer => ({ result }),
  (err: unknown): Answer => ({
    failure: {
      errorClass: errorClass(err),
      retry: err instanceof ReadError ? err.retry : true,
    },
  }),
);
answers.end(JSON.stringify(answer));
