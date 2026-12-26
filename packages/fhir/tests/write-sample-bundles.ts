// Usage: pnpm --filter @familia/fhir sample-bundles <folder>
// Writes us.json and international.json for the HL7 validator (see ci.yml).

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { sampleBundle } from "./sample-bundles.js";

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("say which folder to write to");
mkdirSync(folder, { recursive: true });
for (const region of ["us", "international"] as const) {
  const file = resolve(join(folder, `${region}.json`));
  const bundle = sampleBundle(region);
  writeFileSync(file, JSON.stringify(bundle, null, 2));
  console.log(`${file}: ${bundle.entry?.length ?? 0} resources`);
}
