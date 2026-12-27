import { Body, Controller, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AuthGuard, CurrentUser } from "./auth.guard";
import { FreshAuthDto } from "./dto";
import { FreshAuthService } from "./fresh-auth.service";

import type { RequestUser } from "./auth.types";
import type { Request } from "express";

/** Proving who you are while signed in, before a sensitive action. */
@Throttle({ default: AUTH_RATE_LIMIT })
@UseGuards(AuthGuard)
@AllowUnfinished()
@Controller("auth/fresh")
export class FreshAuthController {
  constructor(private readonly fresh: FreshAuthService) {}

  @Post("start")
  @HttpCode(200)
  async start(
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<{ challengeId: string }> {
    return this.fresh.start(me, requestMeta(req).ipAddress);
  }

  @Post()
  @HttpCode(204)
  async confirm(
    @CurrentUser() me: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<void> {
    await this.fresh.confirm(me, FreshAuthDto.parse(body), requestMeta(req).ipAddress);
  }
}
