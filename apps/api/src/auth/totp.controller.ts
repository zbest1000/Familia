import { Body, Controller, Delete, Get, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AuthGuard, CurrentUser } from "./auth.guard";
import { ConfirmTotpDto, UndoSecondStepDto, UseRecoveryCodesDto } from "./dto";
import { RequireFreshAuth } from "./fresh-auth.guard";
import { type SecondStepSetup, type SecondStepStatus, TotpService } from "./totp.service";

import type { RequestUser } from "./auth.types";
import type { Request } from "express";

/** Turning the second sign-in step on and off. For the web and for phones. */
@UseGuards(AuthGuard)
@AllowUnfinished()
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
  async setup(@CurrentUser() me: RequestUser): Promise<SecondStepSetup> {
    return this.totp.setup(me);
  }

  // No fresh check: typing in a new app can take longer than one lasts. `setupId`
  // shows that there was one.
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("confirm")
  @HttpCode(204)
  async confirm(
    @CurrentUser() me: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<void> {
    await this.totp.confirm(me, ConfirmTotpDto.parse(body), requestMeta(req).ipAddress);
  }

  @RequireFreshAuth()
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("recovery-codes")
  @HttpCode(200)
  async newRecoveryCodes(
    @CurrentUser() me: RequestUser,
  ): Promise<{ setId: string; recoveryCodes: string[] }> {
    return this.totp.newRecoveryCodes(me);
  }

  // No fresh check: `setId` shows that there was one.
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post("recovery-codes/use")
  @HttpCode(204)
  async useRecoveryCodes(
    @CurrentUser() me: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<void> {
    const { setId } = UseRecoveryCodesDto.parse(body);
    await this.totp.useRecoveryCodes(me, setId, requestMeta(req).ipAddress);
  }

  @RequireFreshAuth()
  @Throttle({ default: AUTH_RATE_LIMIT })
  @Delete()
  @HttpCode(204)
  async turnOff(@CurrentUser() me: RequestUser, @Req() req: Request): Promise<void> {
    await this.totp.turnOff(me, requestMeta(req).ipAddress);
  }
}

/**
 * For the link in the email "Your second step is on". Signed out, because the
 * person who needs it may be locked out. The token alone decides.
 */
@Controller("auth/totp/undo")
export class UndoSecondStepController {
  constructor(private readonly totp: TotpService) {}

  @Throttle({ default: AUTH_RATE_LIMIT })
  @Post()
  @HttpCode(204)
  async undo(@Body() body: unknown, @Req() req: Request): Promise<void> {
    await this.totp.undo(UndoSecondStepDto.parse(body).token, requestMeta(req).ipAddress);
  }
}
