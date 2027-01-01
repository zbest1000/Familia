// Settings and rules for forwarding /api/* to the API. Server only: nothing here
// may be imported by a page. The forwarding itself is in app/api/[...path].

import { MOST_PACKET_REQUEST_BYTES } from "@familia/domain";
import { MAX_DOCUMENT_BYTES } from "@familia/sdk";

import { familyOn } from "@/lib/family";

const MIN_SECRET_LENGTH = 32;

export type ProxySettings = {
  /** The API's own address, such as http://familia-api. */
  apiUrl: string;
  /** Proves to the API that the visitor's address comes from this server. */
  secret: string;
  /** How many proxies in front of this server set X-Forwarded-For. */
  trustedHops: number;
  /** End a request in which nothing has moved for this long. */
  stallMs: number;
};

/**
 * Read when the server runs, never when it is built, so that one build works in
 * every environment. check-settings.ts calls this at startup.
 */
export function proxySettings(env: NodeJS.ProcessEnv = process.env): ProxySettings {
  const development = env.NODE_ENV === "development";
  const apiUrl = env.API_INTERNAL_URL || (development ? "http://localhost:3000" : "");
  if (!URL.canParse(apiUrl) || !/^https?:$/.test(new URL(apiUrl).protocol)) {
    throw new Error("Refusing to start: API_INTERNAL_URL must be the API's address");
  }
  const secret = env.WEB_PROXY_SECRET ?? "";
  if (!development && secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `Refusing to start: WEB_PROXY_SECRET must have at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  const hops = env.TRUSTED_PROXY_HOPS || "0";
  if (!/^\d+$/.test(hops)) {
    throw new Error("Refusing to start: TRUSTED_PROXY_HOPS must be a whole number");
  }
  const stall = env.API_STALL_SECONDS || "60";
  if (!/^[1-9]\d{0,3}$/.test(stall)) {
    throw new Error("Refusing to start: API_STALL_SECONDS must be a whole number, 1 or more");
  }
  return {
    apiUrl: apiUrl.replace(/\/+$/, ""),
    secret,
    trustedHops: Number(hops),
    stallMs: Number(stall) * 1000,
  };
}

/**
 * What the website uses. Everything else is 404, so that a new or internal route
 * is not public here until someone adds it. In particular, never add:
 *   - health, health/live, health/ready and health/startup, for monitoring;
 *   - auth/signin/verify, auth/signin/second-step and auth/refresh, which return
 *     tokens. Browsers use web/auth, which sets a cookie.
 */
const ALLOWED = [
  "account",
  "audit",
  "auth/fresh",
  "auth/sessions",
  "auth/signin/start",
  "auth/signup/start",
  "auth/totp", // with auth/totp/undo, which works signed out
  "checkups",
  "connections",
  "cycle",
  "doctor-shares", // with doctor-shares/open and /notes, for a doctor with a link and its code
  "emergency", // with emergency/open, for whoever scans the code of a card
  "exports",
  "family-history",
  "guardians", // teen accounts, also without family features
  "health-profile",
  "health/allergies",
  "health/care-team",
  "health/check-ins",
  "health/conditions",
  "health/immunizations",
  "health/insurance-plans",
  "health/lab-results",
  "health/measurements",
  "health/medications",
  "health/visits",
  "medication-day",
  "users",
  "vault",
  "wearables",
  "web/auth",
  "weeks",
  "reminders",
];

/** Only while family features are on. Otherwise these are unknown routes too. */
const ALLOWED_WITH_FAMILY = [...ALLOWED, "family"];

/**
 * These too, and nothing below them that isn't here. An ID is written ":id".
 */
const FAMILY_ROUTES = new Set([
  "families",
  "families/:id",
  "families/:id/handover",
  "families/:id/link",
  "families/:id/me",
  "families/:id/people",
  "families/:id/people/:id",
  "families/:id/requests",
  "families/:id/requests/:id",
  "families/:id/tree",
  "families/handovers/:id",
  "families/people/:id",
  "families/people/:id/mute",
  "families/people/:id/relationship",
  "families/preview",
  "families/proposed",
  "families/proposed/:id",
  "families/proposed/:id/agree",
  "families/requests",
  "families/requests/:id",
  "families/requests/mine",
  "blocks",
  "blocks/:id",
  "notices",
  "notices/:id/seen",
  "sharing",
  "sharing/family",
  "sharing/person",
  "sharing/preview",
  "sharing/read",
  "sharing/sensitive",
  "sharing/stop",
  "sharing/views",
  "sharing/with-me",
]);
const ID = /(?<=\/)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/g;

/** The API's path for a request to /api/*, or null if it may not be forwarded. */
export function apiPath(pathname: string): string | null {
  // Plain segments only. With no dots, percent signs or empty segments, every
  // server reads the path the same way and it cannot climb out.
  const path = /^\/api(\/[A-Za-z0-9_/-]+)$/.exec(pathname)?.[1];
  if (!path || path.includes("//")) return null;
  const withFamily = familyOn();
  if (withFamily && FAMILY_ROUTES.has(path.slice(1).replace(ID, ":id"))) return path;
  const routes = withFamily ? ALLOWED_WITH_FAMILY : ALLOWED;
  return routes.some((allowed) => `${path}/`.startsWith(`/${allowed}/`)) ? path : null;
}

const SHARING_CHOICES = ["/sharing/family", "/sharing/person"];

/**
 * What someone says about another person, or shares with them, is replaced as a whole. No other
 * route takes a PUT.
 */
export const takesPut = (path: string) =>
  SHARING_CHOICES.includes(path) || /^\/families\/people\/[^/]+\/(relationship|mute)$/.test(path);

/** Whether this is where files are uploaded. */
export const isUpload = (method: string, path: string) =>
  method === "POST" && path === "/vault/documents";

/** The largest body to accept: a file and the form around it, or the API's limits for JSON. */
export function maxBodyBytes(method: string, path: string): number {
  if (isUpload(method, path)) return MAX_DOCUMENT_BYTES + 1024 * 1024;
  if (method === "POST" && path === "/exports/doctor-packet") return MOST_PACKET_REQUEST_BYTES;
  return 100 * 1024;
}

/**
 * The visitor's address: the one that the furthest trusted proxy saw. Each proxy
 * adds the address it saw to the end of X-Forwarded-For, so entries further to
 * the left are only claims. With no proxy it is the connection's own address.
 */
export function visitorAddress(
  forwardedFor: string | null,
  connection: string | null,
  trustedHops: number,
): string | null {
  // Without the last entry, every count would be off by one, to a mere claim.
  if (!connection) return null;
  const chain = [...(forwardedFor ?? "").split(","), connection]
    .map((address) => address.trim())
    .filter(Boolean);
  return chain[Math.max(0, chain.length - 1 - trustedHops)] ?? null;
}
