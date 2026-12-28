// The hospital and laboratory systems that people can connect to. All of them come from the
// settings of the API, and nothing that a person sends names an address: they send the ID of
// one of these. So the API asks only the servers that whoever runs it has written down.
//
// The names of the settings are in .env.example, and what to ask each company for is in
// docs/connecting-health-systems.md.

import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { mustBeSafe } from "../common/environment";

export type ConnectSystem = {
  id: string;
  name: string;
  /** Without a final slash. Records keep it as `sourceSystem`. */
  fhirUrl: string;
  authorizeUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string | null;
  scopes: string;
};

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** What we read, and nothing more. No `offline_access`: that is for each system to decide. */
export const DEFAULT_SCOPES = [
  "launch/patient",
  ...["Patient", "AllergyIntolerance", "Condition", "Medication", "MedicationRequest"],
  ...["MedicationStatement", "Immunization", "Encounter", "Observation"],
]
  .map((name) => (name.includes("/") ? name : `patient/${name}.read`))
  .join(" ");

type Read = (name: string) => string | undefined;
type Options = { allowLocal: boolean };

/** The complete systems, and the names of the settings that keep the others from working. */
export function readSystems(
  read: Read,
  { allowLocal }: Options,
): { systems: ConnectSystem[]; problems: string[] } {
  const ids = (read("CONNECT_SYSTEMS") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const systems: ConnectSystem[] = [];
  const problems: string[] = [];
  for (const id of new Set(ids)) {
    if (!ID.test(id)) {
      problems.push("CONNECT_SYSTEMS");
      continue;
    }
    const prefix = `CONNECT_${id.toUpperCase().replaceAll("-", "_")}_`;
    const get = (name: string) => read(prefix + name)?.trim() ?? "";
    const system = {
      id,
      name: get("NAME"),
      fhirUrl: get("FHIR_URL").replace(/\/+$/, ""),
      authorizeUrl: get("AUTHORIZE_URL"),
      tokenUrl: get("TOKEN_URL"),
      clientId: get("CLIENT_ID"),
      clientSecret: get("CLIENT_SECRET") || null,
      scopes: get("SCOPES") || DEFAULT_SCOPES,
    };
    const wrong = [
      ...(system.name ? [] : ["NAME"]),
      ...(isServer(system.fhirUrl, { allowLocal }) && !system.fhirUrl.includes("?")
        ? []
        : ["FHIR_URL"]),
      ...(isServer(system.authorizeUrl, { allowLocal }) ? [] : ["AUTHORIZE_URL"]),
      ...(isServer(system.tokenUrl, { allowLocal }) ? [] : ["TOKEN_URL"]),
      ...(system.clientId ? [] : ["CLIENT_ID"]),
    ];
    if (wrong.length > 0) problems.push(...wrong.map((name) => prefix + name));
    else systems.push(system);
  }
  return { systems, problems };
}

/** An address with https. On a developer's computer, also http on the same computer. */
function isServer(address: string, { allowLocal }: Options): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, username, password, hash } = new URL(address);
  if (username || password || hash) return false;
  if (protocol === "https:") return true;
  return allowLocal && protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname);
}

@Injectable()
export class ConnectSystems {
  readonly all: readonly ConnectSystem[];

  constructor(config: ConfigService) {
    const { systems, problems } = readSystems((name) => config.get<string>(name), {
      allowLocal: !mustBeSafe(config),
    });
    this.all = systems;
    if (problems.length > 0) {
      // The names of the settings, and never what is in them.
      new Logger("Connect").warn(
        `a health system is not offered: check ${[...new Set(problems)].join(", ")}`,
      );
    }
  }

  find(id: string): ConnectSystem | undefined {
    return this.all.find((system) => system.id === id);
  }

  /** What people know it as. Null if it is no longer in the settings. */
  nameOfServer(fhirUrl: string | null): string | null {
    return this.all.find((system) => system.fhirUrl === fhirUrl)?.name ?? null;
  }
}
