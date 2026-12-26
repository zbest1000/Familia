// The web session cookie. `__Host-` makes browsers insist on Secure, Path=/ and
// no Domain, so another subdomain can neither read nor replace it.
//
// It has no lifetime of its own: the session's 30 days are kept in the database.

import { BadRequestException } from "@nestjs/common";

import type { CookieOptions, Request, Response } from "express";

const NAME = "__Host-session";
const OPTIONS: CookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(NAME, token, OPTIONS);
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(NAME, OPTIONS);
}

/**
 * The session cookies that a request carries. More than one means that something
 * is wrong, and the caller must not choose.
 *
 * Refuses a request that also has an Authorization header, because it would be
 * unclear who is asking.
 */
export function sessionCookies(req: Request): string[] {
  const tokens = (req.headers.cookie ?? "")
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith(`${NAME}=`))
    .map((pair) => pair.slice(NAME.length + 1))
    .filter(Boolean);
  if (tokens.length > 0 && req.headers.authorization) {
    throw new BadRequestException("send a bearer token or the session cookie, not both");
  }
  return tokens;
}
