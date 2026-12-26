import type { Request } from "express";

/**
 * Who sent a request, for sessions and the audit trail.
 *
 * `req.ip` comes from the connection, or from the proxies counted in
 * TRUSTED_PROXY_HOPS. Never read X-Forwarded-For directly: anyone can send it.
 */
export function requestMeta(req: Request): { ipAddress: string | null; userAgent: string | null } {
  return { ipAddress: req.ip ?? null, userAgent: req.headers["user-agent"] ?? null };
}
