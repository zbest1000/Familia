// Signing in over HTTP as a phone or a browser does, with the codes that the
// person would read in their email and in their authenticator app.

import { randomBytes, randomInt } from "node:crypto";

import { LEGAL } from "@familia/copy";
import request from "supertest";
import { expect, vi } from "vitest";

import { appCode, STEP_MS } from "./app-code";

import type { FakeSes } from "./fake-ses";
import type { INestApplication } from "@nestjs/common";

export { appCode, STEP_MS };

export const FROM_PAGE = { "X-Requested-With": "familia", Origin: "http://localhost:3001" };

/** What finishes a sign-up, for an adult who agrees to the texts as they are now. */
export const DETAILS = {
  firstName: "Ada",
  dateOfBirth: "1980-02-03",
  country: "US",
  accept: { terms: LEGAL.terms.version, health_data: LEGAL.health_data.version },
};

/** The person that a browser's page was opened for, which it sends with each request. */
export const PERSON_HEADER = "X-Familia-Person";
const personOf = new Map<string, string>();
/** The header for the person who got this session cookie. */
export const pageOf = (cookie: string): Record<string, string> => {
  const person = personOf.get(cookie);
  return person ? { [PERSON_HEADER]: person } : {};
};

type Method = "get" | "post" | "put" | "patch" | "delete";
/** A phone's access token, or a browser's session cookie. */
export type Credential = { bearer: string } | { cookie: string };
type Headers = Record<string, string>;

/**
 * Stops the clock in the middle of a 30-second window, so that a slow test never
 * runs into the next one. Undo with vi.useRealTimers().
 */
export function freezeClock(): void {
  const now = Math.floor(Date.now() / STEP_MS) * STEP_MS + STEP_MS / 2;
  vi.useFakeTimers({ toFake: ["Date"], now });
}

export const advanceClock = (ms: number) => vi.setSystemTime(Date.now() + ms);

/** Codes that are wrong now, one window early and one window late. */
export function wrongAppCodes(secret: string, count: number): string[] {
  const right = [-1, 0, 1].map((steps) => appCode(secret, steps));
  const codes = Array.from({ length: count + 3 }, (_, i) => String(i).padStart(6, "0"));
  return codes.filter((code) => !right.includes(code)).slice(0, count);
}

export function signInFlow(app: INestApplication, ses: FakeSes) {
  /** From a new address each time, so that the rate limit does not hide other limits. */
  function send(
    method: Method,
    path: string,
    as?: Credential,
    headers: Headers = {},
  ): request.Test {
    const http = request(app.getHttpServer());
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
    const req = http[method](path)
      .set("X-Forwarded-For", `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
      .set(headers);
    if (as && "bearer" in as) return req.set("Authorization", `Bearer ${as.bearer}`);
    return as
      ? req
          .set({ ...FROM_PAGE, ...pageOf(as.cookie), ...headers })
          .set("Cookie", `__Host-session=${as.cookie}`)
      : req;
  }

  async function emailedCode(email: string) {
    const res = await send("post", "/auth/signin/start").send({ email }).expect(200);
    return { challengeId: res.body.challengeId as string, code: ses.lastCode() };
  }

  /** Gives the emailed code. The response has a session, or asks for the second step. */
  const firstStep = async (
    kind: "phone" | "web",
    email: string,
    headers: Headers = {},
  ): Promise<request.Response> =>
    kind === "phone"
      ? send("post", "/auth/signin/verify", undefined, headers).send(await emailedCode(email))
      : send("post", "/web/auth/signin/verify", undefined, { ...FROM_PAGE, ...headers }).send(
          await emailedCode(email),
        );

  /** The ID of a sign-in that waits for the second step. */
  async function secondStepId(email: string): Promise<string> {
    const res = await firstStep("phone", email);
    expect(res.body).toEqual({ secondStep: true, challengeId: expect.any(String) });
    return res.body.challengeId;
  }

  const secondStep = (challengeId: string, code: string, headers: Headers = {}): request.Test =>
    send("post", "/auth/signin/second-step", undefined, headers).send({ challengeId, code });

  const signInOnPhone = async (email: string, headers: Headers = {}) => {
    const res = await firstStep("phone", email, headers);
    expect(res.status).toBe(200);
    return {
      bearer: res.body.accessToken as string,
      refreshToken: res.body.refreshToken as string,
    };
  };

  const signInOnWeb = async (email: string, headers: Headers = {}) => ({
    cookie: sessionCookie(await firstStep("web", email, headers)),
  });

  /** A request from the pages of a sign-up. `token` is in the cookie from confirming the email. */
  const signingUp = (method: Method, path: string, token: string, headers: Headers = {}) =>
    send(method, path, undefined, {
      ...FROM_PAGE,
      Cookie: `__Host-signup=${token}`,
      ...headers,
    });

  async function signupCode(email: string) {
    const res = await send("post", "/auth/signup/start").send({ email }).expect(200);
    return { challengeId: res.body.challengeId as string, code: ses.lastCode() };
  }

  const addresses = new Map<string, string>();
  const confirmEmail = async (email: string): Promise<string> => {
    const token = signupCookie(
      await send("post", "/web/auth/signup/confirm", undefined, FROM_PAGE)
        .send(await signupCode(email))
        .expect(204),
    );
    addresses.set(token, email);
    return token;
  };
  /** The address that `confirmEmail` gave this token for, as the page of that sign-up shows it. */
  const addressOf = (token: string) => addresses.get(token) ?? "nobody@example.com";

  /** All of it, in a browser. The session cookie is in the response. */
  const signUp = async (email: string, details: object = {}): Promise<request.Response> =>
    signUpWith((path) => send("post", path), { email, ...(await signupCode(email)) }, details);

  /** Turns the second step on for a session that was just signed in. */
  async function turnOn(as: Credential): Promise<{ secret: string; recoveryCodes: string[] }> {
    const setup = await send("post", "/auth/totp/setup", as).expect(200);
    const { setupId, secret, recoveryCodes } = setup.body as {
      setupId: string;
      secret: string;
      recoveryCodes: string[];
    };
    await send("post", "/auth/totp/confirm", as)
      .send({ setupId, code: appCode(secret) })
      .expect(204);
    return { secret, recoveryCodes };
  }

  return {
    send,
    emailedCode,
    firstStep,
    secondStepId,
    secondStep,
    signInOnPhone,
    signInOnWeb,
    signingUp,
    signupCode,
    confirmEmail,
    addressOf,
    signUp,
    turnOn,
  };
}

export type SignInFlow = ReturnType<typeof signInFlow>;

export function cookiesOf(res: request.Response): string[] {
  return (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
}

/** Signs up with an emailed code, as the pages do. `post` makes a request to a path. */
export async function signUpWith(
  post: (path: string) => request.Test,
  { email, ...challenge }: { email: string; challengeId: string; code: string },
  details: object = {},
): Promise<request.Response> {
  const confirmed = await post("/web/auth/signup/confirm")
    .set(FROM_PAGE)
    .send(challenge)
    .expect(204);
  return post("/web/auth/signup/complete")
    .set({ ...FROM_PAGE, Cookie: `__Host-signup=${signupCookie(confirmed)}` })
    .send({ ...DETAILS, email, ...details })
    .expect(201);
}

/** The cookie of a sign-up whose email is confirmed. */
export function signupCookie(res: request.Response): string {
  const cookie = cookiesOf(res).find((c) => c.startsWith("__Host-signup="));
  const value = cookie?.split(";")[0]?.slice("__Host-signup=".length);
  if (!value) throw new Error(`no sign-up cookie: ${res.status} ${res.text}`);
  return value;
}

export function sessionCookie(res: request.Response): string {
  const cookie = cookiesOf(res).find((c) => c.startsWith("__Host-session="));
  const value = cookie?.split(";")[0]?.slice("__Host-session=".length);
  if (!value) throw new Error(`no session cookie: ${res.status} ${res.text}`);
  personOf.set(value, res.body.userId as string);
  return value;
}

export const newDeviceId = () => randomBytes(32).toString("base64url");
