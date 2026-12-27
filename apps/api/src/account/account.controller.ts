import { Body, Controller, Delete, HttpCode, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AccountService } from "./account.service";
import { AllowUnfinished } from "./allow-unfinished.decorator";
import { AcceptTextDto, ChangeAccountDto, SetUpAccountDto } from "./dto";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const metaOf = (me: RequestUser, req: Request) => ({
  userId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

@UseGuards(AuthGuard)
@Controller("account")
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @AllowUnfinished()
  @Post("setup")
  @HttpCode(204)
  async setUp(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.account.setUp(SetUpAccountDto.parse(body), metaOf(me, req));
  }

  @Patch()
  @HttpCode(204)
  async change(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.account.change(ChangeAccountDto.parse(body), metaOf(me, req));
  }

  /** The person has seen that some of their records were marked as sensitive. */
  @Delete("sensitive-notice")
  @HttpCode(204)
  async endSensitiveNotice(@CurrentUser() me: RequestUser) {
    await this.account.endSensitiveNotice(me.userId);
  }

  // Agreeing and withdrawing in turn adds a row each time, and each request reads them all.
  @Throttle({ default: AUTH_RATE_LIMIT })
  @AllowUnfinished()
  @Post("consents")
  @HttpCode(204)
  async accept(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.account.accept(AcceptTextDto.parse(body), metaOf(me, req));
  }

  @Throttle({ default: AUTH_RATE_LIMIT })
  @AllowUnfinished()
  @Delete("consents/health_data")
  @HttpCode(204)
  async withdrawHealthData(@CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.account.withdraw("health_data", metaOf(me, req));
  }

  /** Here and not with the families, so that it works while family features are off. */
  @Throttle({ default: AUTH_RATE_LIMIT })
  @AllowUnfinished()
  @Delete("consents/family_name_age")
  @HttpCode(204)
  async withdrawNameAndAge(@CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.account.withdraw("family_name_age", metaOf(me, req));
  }
}
