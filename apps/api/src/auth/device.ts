// Which browser or phone a request comes from, only to notice a new one. The ID
// proves nothing and gives no access: anyone can send any ID.

import { randomBytes } from "node:crypto";

import { requestMeta } from "../common/request-meta";

import { COOKIE_OPTIONS, cookieValues } from "./session-cookie";

import type { Request, Response } from "express";

const NAME = "__Host-device";
const YEAR_MS = 365 * 24 * 60 * 60_000;
const ID_BYTES = 32;

/** Who signs in, and on what. */
export type SignInMeta = {
  kind: "web" | "app";
  ipAddress: string | null;
  userAgent: string | null;
  /** Null for an app that does not send one. */
  deviceId: string | null;
};

export function appMeta(req: Request): SignInMeta {
  const id = req.get("x-device-id") ?? "";
  // Shorter ones are not random enough to tell two phones apart.
  const deviceId = id.length >= 16 && id.length <= 128 ? id : null;
  return { ...requestMeta(req), kind: "app", deviceId };
}

/** A browser that has no usable cookie gets a new ID. Send it with setDeviceCookie. */
export function webMeta(req: Request): SignInMeta & { deviceId: string } {
  const ids = cookieValues(req, NAME);
  const [id = ""] = ids;
  const bytes = Buffer.from(id, "base64url");
  const usable =
    ids.length === 1 && bytes.length === ID_BYTES && bytes.toString("base64url") === id;
  const deviceId = usable ? id : randomBytes(ID_BYTES).toString("base64url");
  return { ...requestMeta(req), kind: "web", deviceId };
}

/** Lasts a year from each sign-in. After setSessionCookie, which removes others. */
export function setDeviceCookie(res: Response, deviceId: string): void {
  res.cookie(NAME, deviceId, { ...COOKIE_OPTIONS, maxAge: YEAR_MS });
}
