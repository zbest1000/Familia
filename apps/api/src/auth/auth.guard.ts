import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";

import { AuthService } from "./auth.service";
import { JwtService } from "./jwt.service";

import type { AuthedRequest, RequestUser } from "./auth.types";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const auth = req.headers.authorization ?? "";
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (!m) throw new UnauthorizedException("missing bearer token");
    const token = m[1] ?? "";
    const payload = this.jwt.verifyAccessToken(token);
    if (!payload) throw new UnauthorizedException("invalid token");

    // Confirm session is still active. A revoked session must reject the
    // access token even if its JWT exp is still in the future.
    if (!(await this.auth.isSessionActive(payload.sid, payload.sub))) {
      throw new UnauthorizedException("session revoked");
    }

    const reqUser: RequestUser = {
      userId: payload.sub,
      sessionId: payload.sid,
      email: payload.email,
    };
    req.user = reqUser;

    // Not awaited: the request must not wait for this, or fail because of it.
    void this.auth.touchSession(payload.sid);

    return true;
  }
}

// Param decorator: `@CurrentUser() user: RequestUser`
export const CurrentUser = createParamDecorator((_data, ctx: ExecutionContext): RequestUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new UnauthorizedException("no user attached");
  return req.user;
});
