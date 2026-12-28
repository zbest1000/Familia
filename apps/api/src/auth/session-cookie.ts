// The web session cookie. `__Host-` makes browsers insist on Secure, Path=/ and
// no Domain, so another subdomain can neither read nor replace it.
//
// The database decides when a session ends. The cookie has the same 30 days, so
// that browsers keep it when they quit, and is sent again on each renewal.
//
// `__Host-signup` follows the same rules, for a sign-up whose email is confirmed.

import { BadRequestException } from "@nestjs/common";

import { CONFIRMED_EMAIL_MS } from "./otp.service";
import { WEB_SESSION_MS } from "./session.service";

import type { CookieOptions, Request, Response } from "express";

const NAME = "__Host-session";
const SIGNUP_NAME = "__Host-signup";
/** For every cookie that the API sets. */
export const COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
};

export function setSessionCookie(res: Response, token: string): void {
  // Instead of a cookie that this response already sets, never next to it.
  res.removeHeader("Set-Cookie");
  res.cookie(NAME, token, { ...COOKIE_OPTIONS, maxAge: WEB_SESSION_MS });
}

export function clearSessionCookie(res: Response): void {
  res.removeHeader("Set-Cookie");
  // Not res.clearCookie(), which leaves out Max-Age.
  res.cookie(NAME, "", { ...COOKIE_OPTIONS, maxAge: 0 });
}

export function setSignupCookie(res: Response, token: string): void {
  res.cookie(SIGNUP_NAME, token, { ...COOKIE_OPTIONS, maxAge: CONFIRMED_EMAIL_MS });
}

/** After setSessionCookie, which removes others. */
export function clearSignupCookie(res: Response): void {
  res.cookie(SIGNUP_NAME, "", { ...COOKIE_OPTIONS, maxAge: 0 });
}

/** The values of all cookies with this name, without empty ones. */
export function cookieValues(req: Request, name: string): string[] {
  return (req.headers.cookie ?? "")
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith(`${name}=`))
    .map((pair) => pair.slice(name.length + 1))
    .filter(Boolean);
}

/**
 * The session cookies that a request carries. More than one means that something
 * is wrong, and the caller must not choose.
 *
 * Refuses a request that also has an Authorization header, because it would be
 * unclear who is asking.
 */
export const sessionCookies = (req: Request): string[] => onlyProof(req, NAME);

/** The same for the sign-up cookie. */
export const signupCookies = (req: Request): string[] => onlyProof(req, SIGNUP_NAME);

function onlyProof(req: Request, name: string): string[] {
  const tokens = cookieValues(req, name);
  if (tokens.length > 0 && req.headers.authorization) {
    throw new BadRequestException("send a bearer token or a cookie, not both");
  }
  return tokens;
}
