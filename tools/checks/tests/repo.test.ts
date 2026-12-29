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

import { checkCompose, checkManifests } from "../src/manifests.js";
import { queueNames } from "../src/queues.js";
import { checkSuites } from "../src/suites.js";

const ROOT = resolve(import.meta.dirname, "../../..");
const K8S = join(ROOT, "deploy/k8s");

const files = Object.fromEntries(
  readdirSync(K8S)
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => [name, readFileSync(join(K8S, name), "utf8")]),
);
const readme = readFileSync(join(K8S, "README.md"), "utf8");
const compose = readFileSync(join(ROOT, "docker-compose.app.yml"), "utf8");
const queues = queueNames(ROOT);

describe("deploy/k8s", () => {
  it("is valid, agrees with itself and is all in the release steps", () => {
    expect(checkManifests(files, readme, queues)).toEqual([]);
  });

  /** The problems after replacing `from` by `to` in one file. */
  function after(file: string, from: string | RegExp, to: string): string[] {
    const text = new Map(Object.entries(files)).get(file) ?? readme;
    const changed = text.replace(from, to);
    expect(changed).not.toBe(text);
    return file === "README.md"
      ? checkManifests(files, changed, queues)
      : checkManifests({ ...files, [file]: changed }, readme, queues);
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
    [
      "development in place of production",
      "01-configmap.yaml",
      '"production"',
      '"development"',
      "NODE_ENV must be production",
    ],
    [
      "another NODE_ENV for one server",
      "20-api-deployment.yaml",
      "- name: OTEL_SERVICE_NAME\n",
      '- name: NODE_ENV\n              value: "test"\n            - name: OTEL_SERVICE_NAME\n',
      "NODE_ENV must be production, not test",
    ],
    [
      "codes in the log",
      "01-configmap.yaml",
      "\ndata:\n",
      '\ndata:\n  DEV_PRINT_OTP: "0"\n',
      "DEV_PRINT_OTP is for development only",
    ],
    [
      "testers and draft legal texts",
      "01-configmap.yaml",
      "\ndata:\n",
      '\ndata:\n  TESTERS_ONLY: "1"\n',
      "familia-api: TESTERS_ONLY is never for a release",
    ],
    [
      "nowhere to write for support",
      "01-configmap.yaml",
      "  SUPPORT_EMAIL:",
      "  SUPPORT:",
      "familia-web: nothing sets SUPPORT_EMAIL",
    ],
    [
      "a development setting from a Secret",
      "02-external-secrets.yaml",
      "- secretKey: OTP_SECRET",
      "- secretKey: DEV_PRINT_OTP",
      "DEV_PRINT_OTP is for development only",
    ],
    [
      "uploads in a folder",
      "40-ocr-worker-deployment.yaml",
      "- name: OTEL_SERVICE_NAME\n",
      '- name: LOCAL_STORAGE_ROOT\n              value: "/tmp"\n            - name: OTEL_SERVICE_NAME\n',
      "LOCAL_STORAGE_ROOT is for development only",
    ],
    [
      "a web server that may not call the API",
      "70-network-policy.yaml",
      /(name: familia-api\n {6}ports:\n {8}- port: )3000/,
      "$13001",
      "the web server may not reach the API",
    ],
    [
      "an API that keeps the web server out",
      "70-network-policy.yaml",
      /( {8}- podSelector:\n.*\n.*name: )familia-web/,
      "$1familia-notifier",
      "the API does not let the web server in",
    ],
    [
      "an API without Postgres",
      "70-network-policy.yaml",
      /- port: 5432\n.*# Postgres/,
      "- port: 5433",
      "Deployment familia-api: may not reach port 5432",
    ],
    [
      "an API without Redis",
      "70-network-policy.yaml",
      /- port: 6379\n.*# Redis.*/,
      "- port: 6380",
      "Deployment familia-api: may not reach port 6379",
    ],
    [
      "an API without DNS",
      "70-network-policy.yaml",
      "k8s-app: kube-dns",
      "k8s-app: x",
      "Deployment familia-api: may not look up names",
    ],
    [
      "a worker without DNS",
      "70-network-policy.yaml",
      /(component: worker[\s\S]*?)k8s-app: kube-dns/,
      "$1k8s-app: x",
      "Deployment familia-ocr-worker: may not look up names",
    ],
    [
      "a migration without Postgres",
      "70-network-policy.yaml",
      /(name: familia-migrate\n {2}policy[\s\S]*?port: )5432/,
      "$15433",
      "Job familia-migrate: may not reach port 5432",
    ],
    [
      "the API's Secret in the web server",
      "30-web-deployment.yaml",
      "name: familia-web-secrets",
      "name: familia-secrets",
      "familia-web: must not get the secret DATABASE_URL",
    ],
    [
      "the API's Secret in the document worker",
      "40-ocr-worker-deployment.yaml",
      "name: familia-ocr-worker-secrets",
      "name: familia-secrets",
      "familia-ocr-worker: must not get the secret SYSTEM_DATABASE_URL",
    ],
    [
      "the API's Secret in the notifier",
      "50-notifier-deployment.yaml",
      "name: familia-notifier-secrets",
      "name: familia-secrets",
      "familia-notifier: must not get the secret JWT_SECRET",
    ],
    [
      "another queue in the settings",
      "01-configmap.yaml",
      'OCR_QUEUE_NAME: "ocr-extraction"',
      'OCR_QUEUE_NAME: "ocr"',
      "familia-ocr-worker: the queue has different names",
    ],
    [
      "another queue of documents in KEDA",
      "41-ocr-worker-keda.yaml",
      "bull:ocr-extraction:wait",
      "bull:ocr:wait",
      "familia-ocr-worker: the queue has different names",
    ],
    [
      "another queue of notifications in KEDA",
      "50-notifier-deployment.yaml",
      "bull:notifications:wait",
      "bull:alerts:wait",
      "familia-notifier: the queue has different names",
    ],
    [
      "KEDA without the password",
      "41-ocr-worker-keda.yaml",
      /\n +- parameter: password\n.*\n.*/,
      "",
      "KEDA gets no Redis password",
    ],
    [
      "another SecretStore",
      "02-external-secrets.yaml",
      "    name: familia-secret-store",
      "    name: familia-store",
      "must read from the SecretStore familia-secret-store",
    ],
    [
      "a first release without the logins",
      "README.md",
      /CREATE ROLE worker_login.*\n/,
      "",
      '"First release": must create the three logins',
    ],
    [
      "an upgrade without the logins",
      "README.md",
      /\*\*7\. Create the three logins\*\*.*\n/,
      "",
      '"Upgrade to step 1": must create the three logins',
    ],
  ])("notices %s", (_case, file, from, to, problem) => {
    expect(after(file, from, to).join("\n")).toContain(problem);
  });

  it("notices an upgrade that starts the API before the document worker", () => {
    const line = "kubectl apply -f deploy/k8s/40-ocr-worker-deployment.yaml\n";
    expect(readme).toContain(line);
    const changed = readme
      .replace(line, "")
      .replace("**9.**", `\`\`\`bash\n${line}\`\`\`\n\n**9.**`);
    expect(checkManifests(files, changed, queues)).toEqual([
      expect.stringContaining("must start the document worker before the API"),
    ]);
  });

  it("notices a queue that has another name in the code", () => {
    const renamed = { ...queues, "familia-notifier": ["notifications", "alerts"] };
    expect(checkManifests(files, readme, renamed).join()).toContain("alerts");
  });

  it("notices development settings in docker-compose.app.yml", () => {
    expect(checkCompose(compose)).toEqual([]);
    const relaxed = compose.replace(
      "NODE_ENV: production",
      "NODE_ENV: test\n      DEV_PRINT_OTP: 1",
    );
    expect(checkCompose(relaxed).join()).toMatch(/NODE_ENV must be production.*DEV_PRINT_OTP/);
    expect(checkCompose(compose.replace("NODE_ENV: production", "X: y")).join()).toContain(
      "nothing sets NODE_ENV",
    );
  });

  it("passes every setting of docs/wallet-cards.md on to the API in docker-compose.app.yml", () => {
    const guide = readFileSync(join(ROOT, "docs/wallet-cards.md"), "utf8");
    const names = new Set(guide.match(/(?:GOOGLE|APPLE)_WALLET_[A-Z_]+/g));
    expect(names.size).toBe(7);
    const api = compose.slice(compose.indexOf("\n  api:"), compose.indexOf("\n  web:"));
    for (const name of names) expect(api).toContain(`\n      ${name}: \${${name}:-}\n`);
  });

  it("notices steps in the wrong order", () => {
    const lines = readme.split("\n");
    const migration = lines.findIndex((line) =>
      line.includes("apply -f deploy/k8s/10-migrate-job"),
    );
    const [line = ""] = lines.splice(migration, 1);
    const settings = lines.findIndex((l) => l.includes("deploy/k8s/01-configmap.yaml"));
    lines.splice(settings, 0, line);
    expect(checkManifests(files, lines.join("\n"), queues).join("\n")).toContain(
      "before the migration",
    );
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

  it("notices when one file is gone, or a new one is not in the list", () => {
    const listed = [{ ...suites[0]!, files: ["tests/invariants/x.test.ts"] }];
    expect(checkSuites(folder, listed)).toEqual([]);
    writeFileSync(join(folder, "packages/a/tests/invariants/y.test.ts"), "");
    expect(checkSuites(folder, listed)).toEqual([
      expect.stringContaining("add tests/invariants/y"),
    ]);
    rmSync(join(folder, "packages/a/tests/invariants/x.test.ts"));
    expect(checkSuites(folder, listed).join()).toContain("tests/invariants/x.test.ts is gone");
  });

  it("notices a package with tests that nobody listed", () => {
    cpSync(join(folder, "packages/a"), join(folder, "packages/b"), { recursive: true });
    expect(checkSuites(folder, suites)).toEqual([expect.stringContaining("packages/b: has tests")]);
  });
});
