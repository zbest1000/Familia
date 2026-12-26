import { Body, Controller, Delete, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AuthService } from "./auth.service";
import { CsrfGuard } from "./csrf.guard";
import { VerifySigninDto, VerifySignupDto } from "./dto";
import { clearSessionCookie, sessionCookies, setSessionCookie } from "./session-cookie";
import { SessionService } from "./session.service";

import type { Request, Response } from "express";

/**
 * Signing in and out in a browser. The session token goes into the cookie and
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
    private readonly sessions: SessionService,
  ) {}

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("signup/verify")
  @HttpCode(200)
  async verifySignup(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ userId: string }> {
    const dto = VerifySignupDto.parse(body);
    const earlier = sessionCookies(req);
    const { userId, token } = await this.auth.completeWebSignup(dto, requestMeta(req));
    await this.end(earlier, req);
    setSessionCookie(res, token);
    return { userId };
  }

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("signin/verify")
  @HttpCode(200)
  async verifySignin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ userId: string }> {
    const dto = VerifySigninDto.parse(body);
    const earlier = sessionCookies(req);
    const { userId, token } = await this.auth.completeWebSignin(dto, requestMeta(req));
    await this.end(earlier, req);
    setSessionCookie(res, token);
    return { userId };
  }

  /** Not behind AuthGuard: someone whose session has ended can still sign out. */
  @Delete("session")
  @HttpCode(204)
  async signout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.end(sessionCookies(req), req);
    clearSessionCookie(res);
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
