// Finds test suites that exist but do not run, or that ran once and are gone. Turborepo
// says nothing about a package without the script, and Vitest's --passWithNoTests says
// nothing about one without tests.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Every suite: a folder, the script that runs it, and which of its files are the tests. */
export const SUITES: { folder: string; script: string; tests: RegExp }[] = [
  { folder: "apps/api", script: "test", tests: /^tests\/[^/]+\.test\.ts$/ },
  { folder: "apps/api", script: "test:invariants", tests: /^tests\/invariants\/.+\.test\.ts$/ },
  { folder: "apps/web", script: "test:e2e", tests: /^e2e\/.+\.spec\.ts$/ },
  { folder: "packages/consent-engine", script: "test:invariants", tests: /^tests\/invariants/ },
  ...[
    "apps/mobile",
    "packages/consent-engine",
    "packages/copy",
    "packages/crypto",
    "packages/domain",
    "packages/fhir",
    "packages/observability",
    "packages/state-machines",
    "services/notifier",
    "services/ocr-pipeline",
    "tools/checks",
  ].map((folder) => ({ folder, script: "test", tests: /\.test\.tsx?$/ })),
];

const GROUPS = ["apps", "packages", "services", "tools"];

/** What is wrong, one line for each problem. */
export function checkSuites(root: string, suites = SUITES): string[] {
  const problems: string[] = [];
  for (const { folder, script, tests } of suites) {
    const command = scripts(root, folder)[script];
    if (!command) problems.push(`${folder}: package.json has no script "${script}"`);
    if (command?.includes("--passWithNoTests")) {
      problems.push(`${folder}: "${script}" must fail without tests: remove --passWithNoTests`);
    }
    if (!testFiles(root, folder).some((file) => tests.test(file))) {
      problems.push(`${folder}: the tests of "${script}" are gone`);
    }
  }
  const known = new Set(suites.map(({ folder }) => folder));
  for (const folder of packages(root)) {
    if (!known.has(folder) && testFiles(root, folder).length > 0) {
      problems.push(`${folder}: has tests now: add it to SUITES in tools/checks/src/suites.ts`);
    }
  }
  return problems;
}

function packages(root: string): string[] {
  return GROUPS.filter((group) => existsSync(join(root, group))).flatMap((group) =>
    readdirSync(join(root, group))
      .map((name) => `${group}/${name}`)
      .filter((folder) => existsSync(join(root, folder, "package.json"))),
  );
}

function scripts(root: string, folder: string): Record<string, string | undefined> {
  const file = join(root, folder, "package.json");
  if (!existsSync(file)) return {};
  return (
    (JSON.parse(readFileSync(file, "utf8")) as { scripts?: Record<string, string> }).scripts ?? {}
  );
}

/** Paths from `folder`, with "/" on every system. */
function testFiles(root: string, folder: string, inside = ""): string[] {
  const here = join(root, folder, inside);
  if (!existsSync(here)) return [];
  return readdirSync(here, { withFileTypes: true }).flatMap((entry) => {
    const path = inside ? `${inside}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      return ["node_modules", "dist", ".next", ".turbo"].includes(entry.name)
        ? []
        : testFiles(root, folder, path);
    }
    return /\.(test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
