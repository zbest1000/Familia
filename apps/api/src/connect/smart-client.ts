// Talks to one health system: SMART App Launch (OAuth 2.0 with PKCE) for the permission, and
// FHIR R4 for the records. Every address comes from the settings (systems.ts), or stays
// below the address of the FHIR server that is there. Redirects are refused, so a server
// can't send us elsewhere. No error from here holds an address, a token or an answer.

import { createHash } from "node:crypto";

import { generateToken } from "@familia/crypto";

import type { ConnectSystem } from "./systems";
import type { Fhir } from "@familia/fhir";

const REQUEST_TIMEOUT_MS = 15_000;
const MOST_BYTES = 8 * 1024 * 1024;
const MOST_PAGES = 20;
/** Of one kind. A person with more is told that some are missing. */
export const MOST_OF_A_KIND = 500;

const FHIR_ID = /^[A-Za-z0-9.-]{1,64}$/;

/** `signed_out`: the permission has ended. `refused`: it said no. `unreachable`: anything else. */
export class SystemError extends Error {
  constructor(readonly reason: "signed_out" | "refused" | "unreachable") {
    super(`health system: ${reason}`);
  }
}

export type Tokens = {
  accessToken: string;
  refreshToken: string | null;
  /** Null if the system did not say. */
  endsAt: Date | null;
  patientId: string | null;
};

export const newPkce = () => {
  const verifier = generateToken(48);
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** Where the person signs in at the system and says what we may read. */
export function authorizeUrl(
  system: ConnectSystem,
  { redirectUri, state, challenge }: { redirectUri: string; state: string; challenge: string },
): string {
  const url = new URL(system.authorizeUrl);
  const fields = {
    response_type: "code",
    client_id: system.clientId,
    redirect_uri: redirectUri,
    scope: system.scopes,
    state,
    aud: system.fhirUrl,
    code_challenge: challenge,
    code_challenge_method: "S256",
  };
  for (const [name, value] of Object.entries(fields)) url.searchParams.set(name, value);
  return url.toString();
}

export const exchangeCode = (
  system: ConnectSystem,
  { code, verifier, redirectUri }: { code: string; verifier: string; redirectUri: string },
): Promise<Tokens> =>
  askForTokens(system, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });

export const refreshTokens = (system: ConnectSystem, refreshToken: string): Promise<Tokens> =>
  askForTokens(system, { grant_type: "refresh_token", refresh_token: refreshToken });

async function askForTokens(
  system: ConnectSystem,
  fields: Record<string, string>,
): Promise<Tokens> {
  const body = new URLSearchParams(fields);
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/x-www-form-urlencoded",
  };
  if (system.clientSecret === null) {
    body.set("client_id", system.clientId);
  } else {
    // Each half is encoded first: RFC 6749, section 2.3.1.
    const encode = (value: string) => new URLSearchParams({ v: value }).toString().slice(2);
    const pair = `${encode(system.clientId)}:${encode(system.clientSecret)}`;
    headers.authorization = `Basic ${Buffer.from(pair).toString("base64")}`;
  }
  const answer = await askJson(system.tokenUrl, { method: "POST", headers, body });
  const { access_token, token_type, refresh_token, expires_in, patient } = answer;
  if (typeof access_token !== "string" || !/^[\x21-\x7e]+$/.test(access_token)) {
    throw new SystemError("unreachable");
  }
  if (typeof token_type !== "string" || token_type.toLowerCase() !== "bearer") {
    throw new SystemError("unreachable");
  }
  const seconds = Number(expires_in);
  const isLength = expires_in !== undefined && Number.isFinite(seconds) && seconds >= 0;
  return {
    accessToken: access_token,
    refreshToken: typeof refresh_token === "string" && refresh_token ? refresh_token : null,
    // At most a year, so that no answer can make a date that can't be saved.
    endsAt: isLength ? new Date(Date.now() + Math.min(seconds, 31_536_000) * 1000) : null,
    patientId: typeof patient === "string" && FHIR_ID.test(patient) ? patient : null,
  };
}

/** Reads the records of one patient. `signal` ends everything that is still under way. */
export class FhirReader {
  constructor(
    private readonly system: ConnectSystem,
    private readonly accessToken: string,
    private readonly signal?: AbortSignal,
  ) {}

  async patient(id: string): Promise<Fhir.Patient> {
    const resource = await this.get(new URL(`${this.system.fhirUrl}/Patient/${pathId(id)}`));
    if (resource.resourceType !== "Patient" || resource.id !== id) {
      throw new SystemError("unreachable");
    }
    return resource as unknown as Fhir.Patient;
  }

  /**
   * All that the system lists of one type. `filter`: other parameters of the search, which a
   * system may ignore. `cutOff`: there is more than we read.
   */
  async search(
    type: string,
    patientId: string,
    filter: Record<string, string> = {},
  ): Promise<{ resources: Fhir.FhirResource[]; cutOff: boolean }> {
    const first = new URL(`${this.system.fhirUrl}/${type}`);
    first.searchParams.set("patient", patientId);
    for (const [key, value] of Object.entries(filter)) first.searchParams.set(key, value);
    first.searchParams.set("_count", "100");
    const resources: Fhir.FhirResource[] = [];
    let next: URL | null = first;
    for (let page = 0; next; page += 1) {
      if (page === MOST_PAGES || resources.length >= MOST_OF_A_KIND) {
        return { resources: resources.slice(0, MOST_OF_A_KIND), cutOff: true };
      }
      const bundle = await this.get(next);
      if (bundle.resourceType !== "Bundle") throw new SystemError("unreachable");
      for (const entry of listOf(bundle.entry)) {
        const resource = Reflect.get(entry, "resource") as Fhir.FhirResource | undefined;
        if (resource?.resourceType === type) resources.push(resource);
      }
      const link = listOf(bundle.link).find((one) => Reflect.get(one, "relation") === "next");
      const address: unknown = link && Reflect.get(link, "url");
      next = typeof address === "string" ? this.ownAddress(address) : null;
      // It says that there is more, somewhere that we don't ask.
      if (address !== undefined && !next) return { resources, cutOff: true };
    }
    const cutOff = resources.length > MOST_OF_A_KIND;
    return { resources: resources.slice(0, MOST_OF_A_KIND), cutOff };
  }

  /** What a reference such as "Medication/12" points to, or null. */
  async read(type: string, reference: string): Promise<Fhir.FhirResource | null> {
    const id = idInReference(this.system, type, reference);
    if (!id) return null;
    const resource = await this.get(new URL(`${this.system.fhirUrl}/${type}/${pathId(id)}`));
    return resource.resourceType === type ? (resource as unknown as Fhir.FhirResource) : null;
  }

  /** Only at the FHIR server of this system, below its address. */
  private ownAddress(address: string): URL | null {
    if (!URL.canParse(address, `${this.system.fhirUrl}/`)) return null;
    const url = new URL(address, `${this.system.fhirUrl}/`);
    const base = new URL(this.system.fhirUrl);
    const isBelow =
      url.pathname === base.pathname ||
      url.pathname.startsWith(`${base.pathname.replace(/\/$/, "")}/`);
    return url.origin === base.origin && isBelow && !url.username && !url.password ? url : null;
  }

  private get(url: URL): Promise<Record<string, unknown>> {
    return askJson(
      url.toString(),
      {
        headers: {
          accept: "application/fhir+json",
          authorization: `Bearer ${this.accessToken}`,
        },
      },
      this.signal,
    );
  }
}

const listOf = (value: unknown): object[] =>
  Array.isArray(value) ? value.filter((one) => typeof one === "object" && one !== null) : [];

function pathId(id: string): string {
  // "." and ".." would leave the folder.
  if (!FHIR_ID.test(id) || /^\.+$/.test(id)) throw new SystemError("unreachable");
  return id;
}

/** The ID in "Patient/12", or in the full address of it at this system. Null for any other. */
export function idInReference(
  system: Pick<ConnectSystem, "fhirUrl">,
  type: string,
  reference: string,
): string | null {
  const start = `${system.fhirUrl}/`;
  const relative = reference.startsWith(start) ? reference.slice(start.length) : reference;
  const [resourceType, id, history, , ...more] = relative.split("/");
  const isPlain = history === undefined || history === "_history";
  if (resourceType !== type || !isPlain || more.length > 0) return null;
  return id !== undefined && FHIR_ID.test(id) ? id : null;
}

async function askJson(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: "error",
      credentials: "omit",
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    if (!res.ok) {
      await res.body?.cancel();
      if (res.status === 401) throw new SystemError("signed_out");
      throw new SystemError(res.status < 500 ? "refused" : "unreachable");
    }
    const json: unknown = JSON.parse(await textOf(res));
    if (typeof json !== "object" || json === null) throw new SystemError("unreachable");
    return json as Record<string, unknown>;
  } catch (err) {
    // What went wrong can quote the address or the answer, so it ends here.
    throw err instanceof SystemError ? err : new SystemError("unreachable");
  }
}

async function textOf(res: Response): Promise<string> {
  const decoder = new TextDecoder("utf-8");
  let [text, bytes] = ["", 0];
  for await (const chunk of (res.body ?? []) as AsyncIterable<Uint8Array>) {
    bytes += chunk.byteLength;
    if (bytes > MOST_BYTES) throw new SystemError("unreachable");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
