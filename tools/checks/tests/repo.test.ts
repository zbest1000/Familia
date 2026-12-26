import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkManifests } from "../src/manifests.js";
import { checkSuites } from "../src/suites.js";

const ROOT = resolve(import.meta.dirname, "../../..");
const K8S = join(ROOT, "deploy/k8s");

const files = Object.fromEntries(
  readdirSync(K8S)
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => [name, readFileSync(join(K8S, name), "utf8")]),
);
const readme = readFileSync(join(K8S, "README.md"), "utf8");

describe("deploy/k8s", () => {
  it("is valid, agrees with itself and is all in the release steps", () => {
    expect(checkManifests(files, readme)).toEqual([]);
  });

  /** The problems after replacing `from` by `to` in one file. */
  function after(file: string, from: string | RegExp, to: string): string[] {
    const text = new Map(Object.entries(files)).get(file) ?? readme;
    const changed = text.replace(from, to);
    expect(changed).not.toBe(text);
    return file === "README.md"
      ? checkManifests(files, changed)
      : checkManifests({ ...files, [file]: changed }, readme);
  }

  it.each<[string, string, string | RegExp, string, string]>([
    ["broken YAML", "01-configmap.yaml", "data:", "data: [", "01-configmap.yaml: "],
    ["an old API version", "02-external-secrets.yaml", ".io/v1\n", ".io/v1beta1\n", "apiVersion"],
    [
      "a Secret that is gone",
      "20-api-deployment.yaml",
      "name: familia-secrets",
      "name: x",
      "no Secret x",
    ],
    [
      "a ConfigMap that is gone",
      "30-web-deployment.yaml",
      "name: familia-config",
      "name: x",
      "no ConfigMap x",
    ],
    [
      "a Secret key that is gone",
      "02-external-secrets.yaml",
      "- secretKey: MIGRATION_",
      "- secretKey: ",
      "has no key MIGRATION_DATABASE_URL",
    ],
    [
      "a setting that nothing sets",
      "02-external-secrets.yaml",
      "- secretKey: FIELD_KEYS",
      "- secretKey: OTHER",
      "nothing sets FIELD_KEYS",
    ],
    [
      "a service account that is gone",
      "50-notifier-deployment.yaml",
      "automountServiceAccountToken: false",
      "serviceAccountName: x",
      "no ServiceAccount x",
    ],
    [
      "the cluster's token in a pod",
      "50-notifier-deployment.yaml",
      "automountServiceAccountToken: false",
      "enableServiceLinks: false",
      "automountServiceAccountToken",
    ],
    [
      "a label that no pod has",
      "21-api-service.yaml",
      /name: familia-api\n {2}ports/,
      "name: x\n  ports",
      "matches no pod",
    ],
    [
      "an address that is not served",
      "01-configmap.yaml",
      "https://app.",
      "https://www.",
      "WEB_ORIGINS",
    ],
    [
      "a KEDA setting that does not exist",
      "41-ocr-worker-keda.yaml",
      "parameter: address",
      "parameter: addressFromConnectionString",
      "KEDA gets no Redis address",
    ],
    [
      "a collector out of reach",
      "70-network-policy.yaml",
      /port: 4318/g,
      "port: 4317",
      "OTEL_EXPORTER_OTLP_ENDPOINT",
    ],
    [
      "a budget that blocks a node",
      "80-pdb.yaml",
      /maxUnavailable/g,
      "minAvailable",
      "no node can be drained",
    ],
    [
      "a file that no step applies",
      "README.md",
      /deploy\/k8s\/02-external-secrets.yaml/g,
      "x",
      "never applies 02-external-secrets.yaml",
    ],
    [
      "a secret that is not explained",
      "README.md",
      /`familia\/prod\/field-keys`/g,
      "x",
      "familia/prod/field-keys",
    ],
  ])("notices %s", (_case, file, from, to, problem) => {
    expect(after(file, from, to).join("\n")).toContain(problem);
  });

  it("notices steps in the wrong order", () => {
    const lines = readme.split("\n");
    const migration = lines.findIndex((line) =>
      line.includes("apply -f deploy/k8s/10-migrate-job"),
    );
    const [line = ""] = lines.splice(migration, 1);
    const settings = lines.findIndex((l) => l.includes("deploy/k8s/01-configmap.yaml"));
    lines.splice(settings, 0, line);
    expect(checkManifests(files, lines.join("\n")).join("\n")).toContain("before the migration");
  });
});

describe("test suites", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "suites-"));
    mkdirSync(join(folder, "packages/a/tests/invariants"), { recursive: true });
    write({ test: "vitest run", "test:invariants": "vitest run tests/invariants" });
    writeFileSync(join(folder, "packages/a/tests/invariants/x.test.ts"), "");
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  const write = (scripts: Record<string, string>) =>
    writeFileSync(join(folder, "packages/a/package.json"), JSON.stringify({ scripts }));
  const suites = [
    { folder: "packages/a", script: "test:invariants", tests: /^tests\/invariants\// },
  ];

  it("are all there and all run", () => {
    expect(checkSuites(ROOT)).toEqual([]);
  });

  it("notices when one is gone, or passes without tests", () => {
    expect(checkSuites(folder, suites)).toEqual([]);
    write({ "test:invariants": "vitest run --passWithNoTests tests/invariants" });
    expect(checkSuites(folder, suites).join()).toContain("remove --passWithNoTests");
    write({ test: "vitest run" });
    expect(checkSuites(folder, suites).join()).toContain('no script "test:invariants"');
    rmSync(join(folder, "packages/a/tests"), { recursive: true });
    expect(checkSuites(folder, suites).join()).toContain('the tests of "test:invariants" are gone');
  });

  it("notices a package with tests that nobody listed", () => {
    cpSync(join(folder, "packages/a"), join(folder, "packages/b"), { recursive: true });
    expect(checkSuites(folder, suites)).toEqual([expect.stringContaining("packages/b: has tests")]);
  });
});
