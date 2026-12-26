// The names of the queues, read from the code that adds the jobs and does them.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Queues } from "./manifests.js";

const PLACES: Record<string, [file: string, name: RegExp][]> = {
  "familia-ocr-worker": [
    ["apps/api/src/notifier/notifier.tokens.ts", /OCR_QUEUE = "([^"]+)"/g],
    ["services/ocr-pipeline/src/index.ts", /OCR_QUEUE_NAME \?\? "([^"]+)"/g],
  ],
  "familia-notifier": [
    ["apps/api/src/notifier/notifier.tokens.ts", /ALERT_QUEUE = "([^"]+)"/g],
    ["services/notifier/src/index.ts", /new (?:Queue|Worker)<\w+>\(\s*"([^"]+)"/g],
  ],
};

/** Throws if the code no longer says a name where it is expected. */
export function queueNames(root: string): Queues {
  return Object.fromEntries(
    Object.entries(PLACES).map(([deployment, places]) => [
      deployment,
      places.flatMap(([file, name]) => {
        const found = [...readFileSync(join(root, file), "utf8").matchAll(name)];
        if (found.length === 0) throw new Error(`${file}: no queue name found; see queues.ts`);
        return found.map(([, value = ""]) => value);
      }),
    ]),
  );
}
