// Checks that the files in deploy/k8s are valid, agree with each other, and are all in
// the steps of its README. It needs no cluster and downloads nothing, so it knows only
// the kinds and fields that these files use: add new ones here.

import { parseAllDocuments } from "yaml";

type Labels = Record<string, string>;
type Selector = { matchLabels?: Labels };
type Peer = { podSelector?: Selector; namespaceSelector?: Selector; ipBlock?: object };
type Port = { port?: number };
type SecretKey = { name: string; key: string };
type Container = {
  name: string;
  image?: string;
  envFrom?: { configMapRef?: { name: string }; secretRef?: { name: string } }[];
  env?: {
    name: string;
    value?: string;
    valueFrom?: { secretKeyRef?: SecretKey; configMapKeyRef?: SecretKey };
  }[];
  ports?: { name?: string; containerPort: number }[];
  volumeMounts?: { name: string }[];
} & Partial<Record<"livenessProbe" | "readinessProbe" | "startupProbe", Probe>>;
type Probe = { httpGet?: { port: string | number } };
type PodSpec = {
  serviceAccountName?: string;
  automountServiceAccountToken?: boolean;
  containers: Container[];
  volumes?: { name: string }[];
};
type Trigger = {
  type: string;
  metadata: Record<string, string>;
  authenticationRef?: { name: string };
};
type Resource = {
  apiVersion?: string;
  kind?: string;
  metadata?: { name?: string; namespace?: string };
  data?: Record<string, unknown>;
  spec?: {
    // Deployment and Job
    replicas?: number;
    template?: { metadata?: { labels?: Labels }; spec: PodSpec };
    // Service, Deployment and PodDisruptionBudget
    selector?: Labels & Selector;
    ports?: { name?: string; port: number; targetPort?: string | number }[];
    // ExternalSecret
    target?: { name?: string };
    data?: { secretKey: string; remoteRef: { key: string } }[];
    // HorizontalPodAutoscaler and ScaledObject
    scaleTargetRef?: { name: string };
    minReplicas?: number;
    minReplicaCount?: number;
    triggers?: Trigger[];
    // TriggerAuthentication
    secretTargetRef?: (SecretKey & { parameter: string })[];
    minAvailable?: number | string;
    // NetworkPolicy
    podSelector?: Selector;
    ingress?: { from?: Peer[]; ports?: Port[] }[];
    egress?: { to?: Peer[]; ports?: Port[] }[];
    // Ingress
    rules?: {
      host: string;
      http: {
        paths: {
          backend: { service: { name: string; port: { number?: number; name?: string } } };
        }[];
      };
    }[];
  };
};

/** The kinds in use, and the version of each that current clusters and operators serve. */
const VERSIONS: Record<string, string> = {
  Namespace: "v1",
  ConfigMap: "v1",
  Service: "v1",
  ServiceAccount: "v1",
  Deployment: "apps/v1",
  Job: "batch/v1",
  HorizontalPodAutoscaler: "autoscaling/v2",
  PodDisruptionBudget: "policy/v1",
  Ingress: "networking.k8s.io/v1",
  NetworkPolicy: "networking.k8s.io/v1",
  ExternalSecret: "external-secrets.io/v1",
  TriggerAuthentication: "keda.sh/v1alpha1",
  ScaledObject: "keda.sh/v1alpha1",
};

// From pkg/scalers/redis_scaler.go of KEDA 2.21.2. It ignores a name that it does not know.
const KEDA_REDIS_METADATA = [
  ...["address", "host", "port", "username", "addressFromEnv", "hostFromEnv", "portFromEnv"],
  ...["usernameFromEnv", "passwordFromEnv", "listName", "listLength", "activationListLength"],
  ...["databaseIndex", "enableTLS", "unsafeSsl"],
];
const KEDA_REDIS_SECRETS = [
  ...["address", "host", "port", "username", "password", "tls", "cert", "key", "keyPassword", "ca"],
];

/** What each container does not start without, in production. */
const NEEDED: Record<string, string[]> = {
  api: [
    ...["NODE_ENV", "DATABASE_URL", "SYSTEM_DATABASE_URL", "REDIS_URL", "WEB_ORIGINS"],
    ...["JWT_SECRET", "OTP_SECRET", "FIELD_KEYS", "WEB_PROXY_SECRET", "TRUSTED_PROXY_HOPS"],
    ...["S3_REGION", "S3_BUCKET", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
    ...["SES_REGION", "SES_FROM_ADDRESS"],
  ],
  web: ["NODE_ENV", "API_INTERNAL_URL", "WEB_PROXY_SECRET", "TRUSTED_PROXY_HOPS"],
  ocr: [
    ...["NODE_ENV", "WORKER_DATABASE_URL", "REDIS_URL"],
    ...["S3_REGION", "S3_BUCKET", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
  ],
  notifier: ["NODE_ENV", "REDIS_URL"],
  migrate: ["MIGRATION_DATABASE_URL", "DATABASE_URL"],
};

/** The sections of the README that take someone through a release. */
export const RELEASE_SECTIONS = ["First release", "Upgrade to step 1", "Later releases"];

const MIGRATION = "10-migrate-job.yaml";
/** The migration waits for ever without these: its settings, Secrets and way out. */
const BEFORE_MIGRATION = [
  "01-configmap.yaml",
  "02-external-secrets.yaml",
  "70-network-policy.yaml",
];

/** What is wrong, one line for each problem. `files` maps names to contents. */
export function checkManifests(files: Record<string, string>, readme: string): string[] {
  const problems: string[] = [];
  const all: { file: string; label: string; resource: Resource }[] = [];

  for (const [file, text] of Object.entries(files)) {
    for (const document of parseAllDocuments(text)) {
      for (const error of document.errors) problems.push(`${file}: ${error.message}`);
      if (document.errors.length > 0) continue;
      const resource = document.toJS() as Resource | null;
      const kind = resource?.kind ?? "";
      const name = resource?.metadata?.name;
      const label = `${file}: ${kind || "?"} ${name ?? "?"}`;
      if (!resource || !kind || !name) {
        problems.push(`${label}: needs a kind and a name`);
        continue;
      }
      const version = new Map(Object.entries(VERSIONS)).get(kind);
      if (!version) problems.push(`${label}: a kind that this check does not know`);
      else if (resource.apiVersion !== version) {
        problems.push(`${label}: apiVersion must be ${version}, not ${resource.apiVersion}`);
      }
      if (kind !== "Namespace" && resource.metadata?.namespace !== "familia") {
        problems.push(`${label}: must be in the namespace familia`);
      }
      if (all.some(({ resource: r }) => r.kind === kind && r.metadata?.name === name)) {
        problems.push(`${label}: is there twice`);
      }
      all.push({ file, label, resource });
    }
  }

  const ofKind = (...kinds: string[]) =>
    all
      .filter(({ resource }) => kinds.includes(resource.kind ?? ""))
      .map(({ label, resource }) => ({
        label,
        name: resource.metadata?.name ?? "",
        data: resource.data ?? {},
        spec: resource.spec ?? {},
      }));

  const configMaps = new Map(ofKind("ConfigMap").map((c) => [c.name, c.data]));
  const secrets = new Map(
    ofKind("ExternalSecret").map((s) => [
      s.spec.target?.name ?? s.name,
      new Set((s.spec.data ?? []).map((d) => d.secretKey)),
    ]),
  );
  const accounts = new Set(ofKind("ServiceAccount").map((a) => a.name));
  const pods = ofKind("Deployment", "Job").map((workload) => ({
    ...workload,
    labels: workload.spec.template?.metadata?.labels ?? {},
    pod: workload.spec.template?.spec ?? { containers: [] },
  }));

  const matches = (labels: Labels, selector: Labels = {}) =>
    Object.entries(selector).every(
      ([key, value]) => new Map(Object.entries(labels)).get(key) === value,
    );
  const selected = (selector: Labels = {}) =>
    pods.filter(({ labels }) => matches(labels, selector));

  const secretKeyExists = (label: string, { name, key }: SecretKey) => {
    const keys = secrets.get(name);
    if (!keys) problems.push(`${label}: no Secret ${name}`);
    else if (!keys.has(key)) problems.push(`${label}: Secret ${name} has no key ${key}`);
  };

  // ─── Pods and their settings ────────────────────────────────────────
  for (const { label, pod, labels, spec } of pods) {
    if (spec.selector && !matches(labels, spec.selector.matchLabels)) {
      problems.push(`${label}: its selector does not match its own pods`);
    }
    if (pod.serviceAccountName && !accounts.has(pod.serviceAccountName)) {
      problems.push(`${label}: no ServiceAccount ${pod.serviceAccountName}`);
    }
    if (!pod.serviceAccountName && pod.automountServiceAccountToken !== false) {
      problems.push(`${label}: needs automountServiceAccountToken: false`);
    }
    for (const container of pod.containers) {
      const env = new Set((container.env ?? []).map((e) => e.name));
      for (const { configMapRef, secretRef } of container.envFrom ?? []) {
        if (configMapRef) {
          const data = configMaps.get(configMapRef.name);
          if (!data) problems.push(`${label}: no ConfigMap ${configMapRef.name}`);
          for (const key of Object.keys(data ?? {})) env.add(key);
        }
        if (secretRef) {
          const keys = secrets.get(secretRef.name);
          if (!keys) problems.push(`${label}: no Secret ${secretRef.name}`);
          for (const key of keys ?? []) env.add(key);
        }
      }
      for (const { valueFrom } of container.env ?? []) {
        if (valueFrom?.secretKeyRef) secretKeyExists(label, valueFrom.secretKeyRef);
        const ref = valueFrom?.configMapKeyRef;
        if (ref && !(ref.key in (configMaps.get(ref.name) ?? {}))) {
          problems.push(`${label}: ConfigMap ${ref.name} has no key ${ref.key}`);
        }
      }
      const needed = new Map(Object.entries(NEEDED)).get(container.name);
      if (!needed) problems.push(`${label}: add its needed settings to NEEDED in this check`);
      for (const setting of needed ?? []) {
        if (!env.has(setting)) problems.push(`${label}: nothing sets ${setting}`);
      }
      const ports = new Set((container.ports ?? []).flatMap((p) => [p.name, p.containerPort]));
      for (const probe of [
        container.livenessProbe,
        container.readinessProbe,
        container.startupProbe,
      ]) {
        if (probe?.httpGet && !ports.has(probe.httpGet.port)) {
          problems.push(`${label}: a probe asks port ${probe.httpGet.port}, which is not there`);
        }
      }
      for (const { name } of container.volumeMounts ?? []) {
        if (!pod.volumes?.some((volume) => volume.name === name)) {
          problems.push(`${label}: no volume ${name}`);
        }
      }
    }
  }

  // ─── Services and the way in ────────────────────────────────────────
  const containerPorts = (targets: typeof pods) =>
    new Set(
      targets.flatMap(({ pod }) =>
        pod.containers.flatMap((c) => (c.ports ?? []).flatMap((p) => [p.name, p.containerPort])),
      ),
    );
  const services = ofKind("Service");
  for (const { label, spec } of services) {
    const targets = selected(spec.selector as Labels);
    if (targets.length === 0) problems.push(`${label}: its selector matches no pod`);
    for (const { port, targetPort = port } of spec.ports ?? []) {
      if (!containerPorts(targets).has(targetPort)) {
        problems.push(`${label}: its pods have no port ${targetPort}`);
      }
    }
  }
  const servicePort = (name: string, port?: string | number) =>
    services.some(
      (s) => s.name === name && s.spec.ports?.some((p) => [p.port, p.name].includes(port as never)),
    );
  for (const { label, spec } of ofKind("Ingress")) {
    for (const { backend } of (spec.rules ?? []).flatMap((rule) => rule.http.paths)) {
      const { name, port } = backend.service;
      if (!servicePort(name, port.number ?? port.name)) {
        problems.push(`${label}: no Service ${name} with port ${port.number ?? port.name}`);
      }
    }
  }
  const hosts = ofKind("Ingress").flatMap(({ spec }) =>
    (spec.rules ?? []).map((r) => `https://${r.host}`),
  );

  // ─── Settings that name another part ────────────────────────────────
  const policies = ofKind("NetworkPolicy");
  for (const [name, data] of configMaps) {
    for (const [key, value] of Object.entries(data)) {
      if (typeof value !== "string") {
        problems.push(`ConfigMap ${name}: ${key} must be a text, in quotes`);
        continue;
      }
      if (key === "WEB_ORIGINS") {
        for (const origin of value.split(",").filter((o) => !hosts.includes(o.trim()))) {
          problems.push(`ConfigMap ${name}: no Ingress serves ${origin}, which is in WEB_ORIGINS`);
        }
      }
      if (!value.startsWith("http://")) continue;
      // An address inside the cluster: http://service or http://service.namespace:port
      const url = new URL(value);
      const [service = "", namespace = "familia"] = url.hostname.split(".");
      const port = Number(url.port || 80);
      if (namespace === "familia") {
        if (!servicePort(service, port))
          problems.push(`ConfigMap ${name}: ${key} names no Service`);
        continue;
      }
      const allowed = policies.some(({ spec }) =>
        spec.egress?.some(
          (rule) =>
            rule.ports?.some((p) => p.port === port) &&
            rule.to?.some(
              (to) =>
                to.namespaceSelector?.matchLabels?.["kubernetes.io/metadata.name"] === namespace,
            ),
        ),
      );
      if (!allowed) problems.push(`ConfigMap ${name}: no network policy lets a pod reach ${key}`);
    }
  }

  // ─── Network policies ───────────────────────────────────────────────
  for (const { label, spec } of policies) {
    const targets = selected(spec.podSelector?.matchLabels);
    // The pods that cert-manager makes for a moment are not in these files.
    const elsewhere = Object.keys(spec.podSelector?.matchLabels ?? {}).some((key) =>
      key.startsWith("acme.cert-manager.io/"),
    );
    if (elsewhere) continue;
    if (targets.length === 0) problems.push(`${label}: matches no pod`);
    const peers = [
      ...(spec.ingress ?? []).map((r) => r.from),
      ...(spec.egress ?? []).map((r) => r.to),
    ];
    for (const peer of peers.flatMap((p) => p ?? [])) {
      if (peer.podSelector && !peer.namespaceSelector) {
        if (selected(peer.podSelector.matchLabels).length === 0) {
          problems.push(`${label}: allows a pod that does not exist`);
        }
      }
    }
    for (const { port } of (spec.ingress ?? []).flatMap((rule) => rule.ports ?? [])) {
      if (!containerPorts(targets).has(port))
        problems.push(`${label}: its pods have no port ${port}`);
    }
  }
  const egress = policies.filter(({ spec }) => spec.egress?.length);
  for (const { label, labels } of pods) {
    if (!egress.some(({ spec }) => matches(labels, spec.podSelector?.matchLabels))) {
      problems.push(`${label}: no network policy lets it out, not even to look up names`);
    }
  }

  // ─── Scaling and node drains ────────────────────────────────────────
  const scalers = ofKind("HorizontalPodAutoscaler", "ScaledObject");
  for (const { label, spec } of scalers) {
    if (!pods.some((p) => p.name === spec.scaleTargetRef?.name)) {
      problems.push(`${label}: no Deployment ${spec.scaleTargetRef?.name}`);
    }
  }
  for (const { label, spec } of ofKind("PodDisruptionBudget")) {
    const targets = selected(spec.selector?.matchLabels);
    if (targets.length === 0) problems.push(`${label}: matches no pod`);
    for (const target of targets) {
      const scaler = scalers.find((s) => s.spec.scaleTargetRef?.name === target.name)?.spec;
      const fewest = scaler?.minReplicas ?? scaler?.minReplicaCount ?? target.spec.replicas ?? 1;
      if (typeof spec.minAvailable === "number" && spec.minAvailable >= fewest) {
        problems.push(`${label}: with ${fewest} replica, no node can be drained`);
      }
    }
  }
  const authentications = new Map(ofKind("TriggerAuthentication").map((a) => [a.name, a]));
  for (const { label, spec } of authentications.values()) {
    for (const ref of spec.secretTargetRef ?? []) secretKeyExists(label, ref);
  }
  for (const { label, spec } of ofKind("ScaledObject")) {
    for (const { type, metadata, authenticationRef } of spec.triggers ?? []) {
      if (type !== "redis") {
        problems.push(`${label}: a trigger that this check does not know: ${type}`);
        continue;
      }
      const auth = authenticationRef && authentications.get(authenticationRef.name);
      if (authenticationRef && !auth) {
        problems.push(`${label}: no TriggerAuthentication ${authenticationRef.name}`);
      }
      const given = (auth?.spec.secretTargetRef ?? []).map((ref) => ref.parameter);
      const unknown = [
        ...Object.keys(metadata).filter((key) => !KEDA_REDIS_METADATA.includes(key)),
        ...given.filter((key) => !KEDA_REDIS_SECRETS.includes(key)),
      ];
      for (const key of unknown) problems.push(`${label}: KEDA's Redis trigger has no ${key}`);
      if (!["address", "host"].some((key) => given.includes(key) || key in metadata)) {
        problems.push(`${label}: KEDA gets no Redis address`);
      }
    }
  }

  // ─── The README ─────────────────────────────────────────────────────
  for (const key of ofKind("ExternalSecret").flatMap((s) => s.spec.data ?? [])) {
    if (!readme.includes(`\`${key.remoteRef.key}\``)) {
      problems.push(`README.md: does not say what ${key.remoteRef.key} is`);
    }
  }
  for (const title of RELEASE_SECTIONS) {
    const steps = applied(readme, title);
    if (!steps) {
      problems.push(`README.md: no section "${title}"`);
      continue;
    }
    for (const file of Object.keys(files).filter((f) => !steps.includes(f))) {
      problems.push(`README.md, "${title}": never applies ${file}`);
    }
    for (const file of steps.filter((f) => !(f in files))) {
      problems.push(`README.md, "${title}": applies ${file}, which does not exist`);
    }
    const migration = steps.indexOf(MIGRATION);
    for (const file of BEFORE_MIGRATION.filter((f) => steps.indexOf(f) > migration)) {
      problems.push(`README.md, "${title}": must apply ${file} before the migration`);
    }
    for (const file of steps.slice(0, migration)) {
      if (all.some((r) => r.file === file && r.resource.kind === "Deployment")) {
        problems.push(`README.md, "${title}": must apply ${file} after the migration`);
      }
    }
  }
  return [...new Set(problems)];
}

/** The files that the commands of a section apply, in order. Null without the section. */
function applied(readme: string, title: string): string[] | null {
  const section = readme.split(/^## /m).find((part) => part.startsWith(`${title}\n`));
  if (!section) return null;
  const commands = [...section.matchAll(/```bash\n([\s\S]*?)```/g)]
    .map(([, code = ""]) => code.replace(/\\\n/g, " "))
    .join("\n");
  return commands
    .split("\n")
    .filter((line) => /^\s*kubectl .*\bapply\b/.test(line))
    .flatMap((line) =>
      [...line.matchAll(/deploy\/k8s\/([\w-]+\.yaml)/g)].map(([, file = ""]) => file),
    );
}
