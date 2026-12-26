// Started by reader.ts, once for each document. Gets the file, answers, and is
// then stopped from outside. If it ends without an answer, reader.ts notices.

import { errorClass, ReadError } from "./errors.js";
import { extract } from "./extract.js";

import type { Answer, DocumentFile } from "./reader.js";

process.once("message", (file: DocumentFile) => {
  void extract(file)
    .then(
      (result): Answer => ({ result }),
      (err: unknown): Answer => ({
        failure: {
          errorClass: errorClass(err),
          retry: err instanceof ReadError ? err.retry : true,
        },
      }),
    )
    .then((answer) => process.send?.(answer));
});

// The worker has gone.
process.once("disconnect", () => process.exit());
