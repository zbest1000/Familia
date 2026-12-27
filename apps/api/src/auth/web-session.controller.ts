import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { CompleteSignupDto } from "../account/dto";
import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AuthService, type SecondStepNeeded } from "./auth.service";
import { CsrfGuard } from "./csrf.guard";
import { setDeviceCookie, webMeta } from "./device";
import { ConfirmSignupDto, SecondStepDto, VerifySigninDto } from "./dto";
import { OtpService } from "./otp.service";
import { checkPagePerson } from "./page-person";
import {
  clearSessionCookie,
  clearSignupCookie,
  sessionCookies,
  setSessionCookie,
  setSignupCookie,
  signupCookies,
} from "./session-cookie";
import { SessionService } from "./session.service";

import type { Request, Response } from "express";

/**
 * Signing up, in and out in a browser. The session token goes into the cookie and
 * never into a response body, so no script can read it.
 *
 * Signing in replaces the session that the browser already had, which nobody could
 * use any more once its cookie is gone.
 *
 * CsrfGuard also covers signing in: otherwise another site could sign a visitor
 * into the attacker's account, and collect what they then save.
 */
@UseGuards(CsrfGuard)
@Controller("web/auth")
export class WebSessionController {
  constructor(
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
  ) {}

  /** The first half of signing up. The second one needs the cookie that this sets. */
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("signup/confirm")
  @HttpCode(204)
  async confirmSignup(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const dto = ConfirmSignupDto.parse(body);
    const earlier = signupCookies(req);
    const token = await this.auth.confirmSignup(dto, webMeta(req));
    await this.forget(earlier);
    setSignupCookie(res, token);
  }

  /** So that a page that was loaded again goes on with the same sign-up. */
  @Get("signup")
  async signup(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ email: string }> {
    const token = signupToken(req, res);
    const email = await this.otp.confirmedEmail(token);
    if (!email) throw noSignup(res);
    return { email };
  }

  @Delete("signup")
  @HttpCode(204)
  async forgetSignup(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.forget(signupCookies(req));
    clearSignupCookie(res);
  }

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("signup/complete")
  @HttpCode(201)
  async completeSignup(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ userId: string }> {
    const dto = CompleteSignupDto.parse(body);
    const earlier = earlierCookies(req);
    const meta = webMeta(req);
    const result = await this.auth.completeWebSignup(signupToken(req, res), dto, meta);
    if (!("error" in result)) {
      return this.start(req, res, { ...result, earlier, deviceId: meta.deviceId });
    }
    const { error } = result;
    if (error === "no_signup") throw noSignup(res);
    // The cookie stays: the sign-up of the other address goes on.
    if (error === "signup_replaced") throw new ConflictException({ error });
    clearSignupCookie(res);
    if (error === "account_exists") throw new ConflictException({ error });
    throw new ForbiddenException({ error });
  }

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("signin/verify")
  @HttpCode(200)
  async verifySignin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ userId: string } | SecondStepNeeded> {
    const dto = VerifySigninDto.parse(body);
    const earlier = earlierCookies(req);
    const meta = webMeta(req);
    const result = await this.auth.completeWebSignin(dto, meta);
    // Not signed in yet, so there is no cookie, and an earlier session goes on.
    if ("secondStep" in result) return result;
    return this.start(req, res, { ...result, earlier, deviceId: meta.deviceId });
  }

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("signin/second-step")
  @HttpCode(200)
  async finishSignin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ userId: string }> {
    const dto = SecondStepDto.parse(body);
    const earlier = earlierCookies(req);
    const meta = webMeta(req);
    const signedIn = await this.auth.finishWebSignin(dto, meta);
    return this.start(req, res, { ...signedIn, earlier, deviceId: meta.deviceId });
  }

  /**
   * Not behind AuthGuard: someone whose session has ended can still sign out. A page
   * that was opened for someone else cannot sign this person out.
   */
  @Delete("session")
  @HttpCode(204)
  async signout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const tokens = sessionCookies(req);
    for (const token of tokens) {
      const session = await this.sessions.findWeb(token);
      if (session) checkPagePerson(req, session.userId, true);
    }
    await this.end(tokens, req);
    clearSessionCookie(res);
  }

  private async start(
    req: Request,
    res: Response,
    args: { userId: string; token: string; earlier: Earlier; deviceId: string },
  ): Promise<{ userId: string }> {
    const { sessions, signups } = args.earlier;
    await this.end(sessions, req);
    setSessionCookie(res, args.token);
    setDeviceCookie(res, args.deviceId);
    // Also one that someone else began here and left, so that nobody goes on with it.
    await this.forget(signups);
    if (signups.length > 0) clearSignupCookie(res);
    return { userId: args.userId };
  }

  /** Forgets the sign-ups of these cookies. */
  private async forget(tokens: string[]): Promise<void> {
    for (const token of tokens) await this.otp.forgetConfirmedEmail(token);
  }

  /** Ends the sessions of these cookies. Those that have already ended are skipped. */
  private async end(tokens: string[], req: Request): Promise<void> {
    for (const token of tokens) {
      const session = await this.sessions.findWeb(token);
      if (session) {
        await this.auth.signout({
          sessionId: session.id,
          userId: session.userId,
          ipAddress: requestMeta(req).ipAddress,
        });
      }
    }
  }
}

type Earlier = { sessions: string[]; signups: string[] };

/** What the browser has already. Before signing in, because this refuses two kinds of proof. */
const earlierCookies = (req: Request): Earlier => ({
  sessions: sessionCookies(req),
  signups: signupCookies(req),
});

/** The one sign-up cookie. With more than one, nobody can say which is right. */
function signupToken(req: Request, res: Response): string {
  const [first, ...more] = signupCookies(req);
  if (!first) throw new NotFoundException({ error: "no_signup" });
  if (more.length > 0) throw noSignup(res);
  return first;
}

/** The person needs a new code. Also removes the cookie, which is of no use any more. */
function noSignup(res: Response): NotFoundException {
  clearSignupCookie(res);
  return new NotFoundException({ error: "no_signup" });
}
