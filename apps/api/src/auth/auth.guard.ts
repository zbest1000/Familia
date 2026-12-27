import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { stateOf } from "../account/account-state";
import { ALLOW_UNFINISHED } from "../account/allow-unfinished.decorator";

import { CsrfGuard } from "./csrf.guard";
import { JwtService } from "./jwt.service";
import { checkPagePerson, PERSON_MAY_BE_UNKNOWN } from "./page-person";
import { clearSessionCookie, sessionCookies, setSessionCookie } from "./session-cookie";
import { type SessionOfAccount, SessionService } from "./session.service";

import type { AuthedRequest, RequestUser } from "./auth.types";
import type { Response } from "express";

/**
 * Accepts a phone's bearer token or a browser's session cookie, never both. Then refuses
 * with 403 `account_not_ready` if the account cannot be used, except where a route says
 * `@AllowUnfinished()`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
    private readonly csrf: CsrfGuard,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const cookies = sessionCookies(req);
    const { user, session } =
      cookies.length > 0 ? await this.fromCookie(ctx, cookies) : await this.fromBearer(req);
    req.user = user;

    // Not awaited: the request must not wait for this, or fail because of it.
    void this.sessions.touch(session);

    const state = stateOf(session.user);
    const allowed = this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_UNFINISHED, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (state !== "ready" && !allowed) {
      throw new ForbiddenException({ error: "account_not_ready", state });
    }
    return true;
  }

  private async fromBearer(
    req: AuthedRequest,
  ): Promise<{ user: RequestUser; session: SessionOfAccount }> {
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? "");
    if (!m) throw new UnauthorizedException("missing bearer token");
    const payload = this.jwt.verifyAccessToken(m[1] ?? "");
    if (!payload) throw new UnauthorizedException("invalid token");

    // Confirm session is still active. A revoked session must reject the
    // access token even if its JWT exp is still in the future.
    const session = await this.sessions.findApp(payload.sid, payload.sub);
    if (!session) throw new UnauthorizedException("session revoked");
    return {
      user: { userId: payload.sub, sessionId: payload.sid, email: payload.email },
      session,
    };
  }

  private async fromCookie(
    ctx: ExecutionContext,
    cookies: string[],
  ): Promise<{ user: RequestUser; session: SessionOfAccount }> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();
    this.csrf.check(req);
    const [token = ""] = cookies;
    const session = cookies.length === 1 ? await this.sessions.findWeb(token) : null;
    if (!session) {
      clearSessionCookie(res);
      // The web app uses this to say "You've been signed out."
      throw new UnauthorizedException({ error: "session_ended" });
    }
    // Before anything else happens, such as renewing the session.
    const mayBeUnknown = this.reflector.get<boolean>(PERSON_MAY_BE_UNKNOWN, ctx.getHandler());
    checkPagePerson(req, session.userId, mayBeUnknown);
    if (this.sessions.isDue(session)) setSessionCookie(res, token);
    return {
      user: { userId: session.userId, sessionId: session.id, email: session.user.email },
      session,
    };
  }
}

// Param decorator: `@CurrentUser() user: RequestUser`
export const CurrentUser = createParamDecorator((_data, ctx: ExecutionContext): RequestUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new UnauthorizedException("no user attached");
  return req.user;
});
