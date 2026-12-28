// A stand-in for a hospital or a laboratory: its sign-in page (OAuth 2.0 with PKCE) and its
// FHIR server, on this computer. It checks what a real one checks, and keeps what it was asked.
// All that it says is made up.

import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import type { Fhir } from "@familia/fhir";
import type { AddressInfo } from "node:net";

export const SYSTEM_ID = "test-lab";
export const SYSTEM_NAME = "Zebra Test Lab";
export const CLIENT_ID = "familia-test";
export const CLIENT_SECRET = "s3cret:with/signs+%";
export const PATIENT_ID = "pat-1";

type Resource = Fhir.FhirResource;

export type FakeHealthSystem = Awaited<ReturnType<typeof startFakeHealthSystem>>;

const about = { reference: `Patient/${PATIENT_ID}` };
const coded = (system: string, code: string) => ({
  coding: [{ system: `http://terminology.hl7.org/CodeSystem/${system}`, code }],
});

/** One record of each kind but lab results, for a person who was born on 1980-02-03. */
export const sampleRecords = (): Resource[] => [
  {
    resourceType: "AllergyIntolerance",
    id: "al-1",
    clinicalStatus: coded("allergyintolerance-clinical", "active"),
    verificationStatus: coded("allergyintolerance-verification", "confirmed"),
    code: { text: "Zebra nuts" },
    patient: about,
  },
  {
    resourceType: "Condition",
    id: "co-1",
    clinicalStatus: coded("condition-clinical", "active"),
    verificationStatus: coded("condition-ver-status", "confirmed"),
    code: { text: "Zebra asthma" },
    onsetDateTime: "2019-06",
    subject: about,
  },
  {
    resourceType: "MedicationRequest",
    id: "rx-1",
    status: "active",
    intent: "order",
    medicationReference: { reference: "Medication/med-1" },
    requester: { display: "Dr. Test" },
    subject: about,
  },
  { resourceType: "Medication", id: "med-1", code: { text: "Zebramycin 5 mg" } },
  {
    resourceType: "Immunization",
    id: "im-1",
    status: "completed",
    vaccineCode: { text: "Zebra flu vaccine" },
    occurrenceDateTime: "2024-10-01",
    patient: about,
  },
  {
    resourceType: "Encounter",
    id: "en-1",
    status: "finished",
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
    period: { start: "2024-03-02T09:30:00+02:00" },
    subject: about,
  },
];

const labTest = { category: [coded("observation-category", "laboratory")], subject: about };

/**
 * Laboratory results: a number with its unit and range, one below what the lab can measure, and
 * one without a value. And a weight, which is none, as if the system ignored what it was asked.
 */
export const sampleLabResults = (): Resource[] => [
  {
    ...{ resourceType: "Observation", id: "ob-1", status: "final", ...labTest },
    code: { coding: [{ system: "http://loinc.org", code: "2823-3" }], text: "Zebra potassium" },
    effectiveDateTime: "2024-05-06",
    valueQuantity: {
      ...{ value: 4.2, unit: "mmol/L" },
      ...{ system: "http://unitsofmeasure.org", code: "mmol/L" },
    },
    referenceRange: [{ low: { value: 3.5, unit: "mmol/L" }, high: { value: 5.1, unit: "mmol/L" } }],
    performer: [{ display: "Zebra laboratory" }],
  },
  {
    ...{ resourceType: "Observation", id: "ob-2", status: "final", ...labTest },
    code: { text: "Zebra protein" },
    effectiveDateTime: "2024-05-06",
    valueQuantity: { value: 5, comparator: "<", unit: "mg/L" },
  },
  {
    ...{ resourceType: "Observation", id: "ob-3", status: "final", ...labTest },
    code: { text: "Zebra culture" },
  },
  {
    ...{ resourceType: "Observation", id: "ob-4", status: "final", subject: about },
    category: [coded("observation-category", "vital-signs")],
    code: { text: "Zebra weight" },
    valueQuantity: { value: 70, unit: "kg" },
  },
];

export async function startFakeHealthSystem({ port = 0, isPublic = false } = {}) {
  const fake = {
    /** Everything the FHIR server has. Tests change it. */
    records: sampleRecords(),
    patient: {
      resourceType: "Patient",
      id: PATIENT_ID,
      name: [{ use: "official", given: ["Test"], family: "Zebra-Person" }],
      birthDate: "1980-02-03",
    } as Fhir.Patient,
    /** Of the token's answer. Undefined leaves the field out. */
    tokenAnswer: {} as Record<string, unknown>,
    /** The status for a path that contains this, instead of an answer. */
    failing: new Map<string, number>(),
    /** What to answer instead, for a path that contains this. */
    instead: new Map<string, (res: ServerResponse) => void>(),
    pageSize: 100,
    /** Every request, in order: "GET /fhir/Condition?patient=pat-1&_count=100". */
    requests: [] as string[],
    /** The codes and tokens that it gave, which nobody may see. */
    secrets: [] as string[],
    /** The tokens that are good now. */
    accessTokens: new Set<string>(),
    env: {} as Record<string, string>,
    base: "",
    close: () => Promise.resolve(),
  };

  const refreshTokens = new Set<string>();
  const codes = new Map<string, { challenge: string; redirectUri: string }>();
  const secret = (kind: string) => {
    const value = `${kind}-${randomUUID()}`;
    fake.secrets.push(value);
    return value;
  };
  const json = (res: ServerResponse, status: number, body: unknown) =>
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

  const authorize = (url: URL, res: ServerResponse) => {
    const get = (name: string) => url.searchParams.get(name) ?? "";
    const isRight =
      get("response_type") === "code" &&
      get("client_id") === CLIENT_ID &&
      get("aud") === fake.base &&
      get("code_challenge_method") === "S256" &&
      get("scope").includes("launch/patient");
    if (!isRight) return json(res, 400, { error: "invalid_request" });
    const code = secret("code");
    codes.set(code, { challenge: get("code_challenge"), redirectUri: get("redirect_uri") });
    const back = new URL(get("redirect_uri"));
    back.searchParams.set("code", code);
    back.searchParams.set("state", get("state"));
    return res.writeHead(302, { location: back.toString() }).end();
  };

  const token = async (req: IncomingMessage, res: ServerResponse) => {
    let text = "";
    for await (const chunk of req) text += String(chunk);
    const body = new URLSearchParams(text);
    const encode = (value: string) => new URLSearchParams({ v: value }).toString().slice(2);
    const pair = `${encode(CLIENT_ID)}:${encode(CLIENT_SECRET)}`;
    const isClient = isPublic
      ? body.get("client_id") === CLIENT_ID && !req.headers.authorization
      : req.headers.authorization === `Basic ${Buffer.from(pair).toString("base64")}`;
    if (!isClient) return json(res, 401, { error: "invalid_client" });
    if (body.get("grant_type") === "refresh_token") {
      if (!refreshTokens.has(body.get("refresh_token") ?? "")) {
        return json(res, 400, { error: "invalid_grant" });
      }
    } else {
      const given = codes.get(body.get("code") ?? "");
      codes.delete(body.get("code") ?? "");
      const verifier = body.get("code_verifier") ?? "";
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      if (given?.challenge !== challenge || given.redirectUri !== body.get("redirect_uri")) {
        return json(res, 400, { error: "invalid_grant" });
      }
    }
    const accessToken = secret("access");
    fake.accessTokens.add(accessToken);
    const answer: Record<string, unknown> = {
      ...{ access_token: accessToken, token_type: "Bearer", expires_in: 3600 },
      ...{ patient: fake.patient.id, scope: "launch/patient patient/*.read" },
      ...fake.tokenAnswer,
    };
    if (answer.refresh_token === true) {
      answer.refresh_token = secret("refresh");
      refreshTokens.add(String(answer.refresh_token));
    }
    return json(res, 200, answer);
  };

  const fhir = (req: IncomingMessage, url: URL, res: ServerResponse) => {
    const bearer = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
    if (!fake.accessTokens.has(bearer)) return json(res, 401, { resourceType: "OperationOutcome" });
    const [type = "", id] = url.pathname.replace("/fhir/", "").split("/");
    const all: Resource[] = [fake.patient, ...fake.records];
    const ofType = all.filter((one) => one.resourceType === type);
    if (id) {
      const found = ofType.find((one) => one.id === id);
      return found ? json(res, 200, found) : json(res, 404, { resourceType: "OperationOutcome" });
    }
    if (url.searchParams.get("patient") !== fake.patient.id) return json(res, 403, {});
    const start = Number(url.searchParams.get("start") ?? 0);
    const next = new URL(url);
    next.searchParams.set("start", String(start + fake.pageSize));
    const hasMore = ofType.length > start + fake.pageSize;
    return json(res, 200, {
      resourceType: "Bundle",
      type: "searchset",
      link: hasMore ? [{ relation: "next", url: next.toString() }] : [],
      entry: ofType.slice(start, start + fake.pageSize).map((resource) => ({ resource })),
    });
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", fake.base);
    const path = `${url.pathname}${url.search}`;
    fake.requests.push(`${req.method ?? ""} ${path}`);
    for (const [part, answer] of fake.instead) if (path.includes(part)) return answer(res);
    for (const [part, status] of fake.failing) {
      if (path.includes(part)) return json(res, status, { error: "zebra-error" });
    }
    if (url.pathname === "/authorize") return authorize(url, res);
    if (url.pathname === "/token") return void token(req, res);
    if (url.pathname.startsWith("/fhir/")) return fhir(req, url, res);
    return json(res, 404, {});
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.base = `${origin}/fhir`;
  fake.close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  fake.env = connectEnv(origin, isPublic ? "" : CLIENT_SECRET);
  return fake;
}

/** The settings of the API with which it offers this system. */
export const connectEnv = (origin: string, clientSecret = CLIENT_SECRET) => ({
  CONNECT_SYSTEMS: SYSTEM_ID,
  CONNECT_TEST_LAB_NAME: SYSTEM_NAME,
  CONNECT_TEST_LAB_FHIR_URL: `${origin}/fhir`,
  CONNECT_TEST_LAB_AUTHORIZE_URL: `${origin}/authorize`,
  CONNECT_TEST_LAB_TOKEN_URL: `${origin}/token`,
  CONNECT_TEST_LAB_CLIENT_ID: CLIENT_ID,
  CONNECT_TEST_LAB_CLIENT_SECRET: clientSecret,
});
