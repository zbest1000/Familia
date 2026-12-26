import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";

import { FreshAuthService } from "./fresh-auth.service";

import type { AuthedRequest } from "./auth.types";

@Injectable()
export class FreshAuthGuard implements CanActivate {
  constructor(private readonly fresh: FreshAuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const { user } = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!user) throw new UnauthorizedException("no user attached");
    await this.fresh.require(user);
    return true;
  }
}

/**
 * For one route of a controller that has AuthGuard: refuses with 403
 * `fresh_auth_required` unless the person proved who they are in the last five
 * minutes, by signing in or with POST /auth/fresh. The client then asks for a code
 * and tries again.
 */
export const RequireFreshAuth = () => applyDecorators(UseGuards(FreshAuthGuard));
