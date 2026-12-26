import { Body, Controller, Delete, Get, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AuthGuard, CurrentUser } from "./auth.guard";
import { ConfirmTotpDto } from "./dto";
import { RequireFreshAuth } from "./fresh-auth.guard";
import { type SecondStepStatus, TotpService } from "./totp.service";

import type { RequestUser } from "./auth.types";
import type { Request } from "express";

/** Turning the second sign-in step on and off. For the web and for phones. */
@UseGuards(AuthGuard)
@Controller("auth/totp")
export class TotpController {
  constructor(private readonly totp: TotpService) {}

  @Get()
  async status(@CurrentUser() me: RequestUser): Promise<SecondStepStatus> {
    return this.totp.status(me.userId);
  }

  // Without a fresh check, someone with a stolen session could turn it on with
  // their own app, and lock the owner out.
  @RequireFreshAuth()
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("setup")
  @HttpCode(200)
  async setup(
    @CurrentUser() me: RequestUser,
  ): Promise<{ setupId: string; secret: string; uri: string }> {
    return this.totp.setup(me);
  }

  // No fresh check: typing in a new app can take longer than one lasts. `setupId`
  // shows that there was one.
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("confirm")
  @HttpCode(200)
  async confirm(
    @CurrentUser() me: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<{ recoveryCodes: string[] }> {
    return this.totp.confirm(me, ConfirmTotpDto.parse(body), requestMeta(req).ipAddress);
  }

  @RequireFreshAuth()
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("recovery-codes")
  @HttpCode(200)
  async newRecoveryCodes(
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<{ recoveryCodes: string[] }> {
    return this.totp.newRecoveryCodes(me, requestMeta(req).ipAddress);
  }

  @RequireFreshAuth()
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Delete()
  @HttpCode(204)
  async turnOff(@CurrentUser() me: RequestUser, @Req() req: Request): Promise<void> {
    await this.totp.turnOff(me, requestMeta(req).ipAddress);
  }
}
