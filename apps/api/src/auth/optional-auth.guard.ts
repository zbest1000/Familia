import { type ExecutionContext, Injectable } from "@nestjs/common";

import { AuthGuard } from "./auth.guard";
import { sessionCookies } from "./session-cookie";

import type { AuthedRequest } from "./auth.types";

/**
 * For a route that works without signing in, and says more to someone who is signed in.
 * A session that has ended is refused as everywhere, so that nobody misses that by accident.
 */
@Injectable()
export class OptionalAuthGuard extends AuthGuard {
  override async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.headers.authorization && sessionCookies(req).length === 0) return true;
    return super.canActivate(ctx);
  }
}
