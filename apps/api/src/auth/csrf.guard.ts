import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { webOrigins } from "../common/web-origins";

import type { Request } from "express";

const READ_ONLY = ["GET", "HEAD", "OPTIONS"];

/**
 * Refuses a change that did not come from the web app's own pages. Browsers send
 * the session cookie by themselves, so the cookie does not show who is asking.
 *
 * Another site can neither add X-Requested-With without asking first (CORS), nor
 * choose its Origin. A request with no Origin is refused too.
 *
 * AuthGuard applies this to every request with the cookie. Use it directly only
 * where AuthGuard does not run, such as signing in.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly origins: string[];

  constructor(config: ConfigService) {
    this.origins = webOrigins(config);
  }

  canActivate(ctx: ExecutionContext): boolean {
    this.check(ctx.switchToHttp().getRequest<Request>());
    return true;
  }

  check(req: Request): void {
    if (READ_ONLY.includes(req.method)) return;
    const fromPage = req.get("x-requested-with") === "familia";
    if (!fromPage || !this.origins.includes(req.get("origin") ?? "")) {
      throw new ForbiddenException("this request must come from the web app");
    }
  }
}
