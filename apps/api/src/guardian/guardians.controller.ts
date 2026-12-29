import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { ConfirmGuardianDto, PreviewGuardianDto } from "./dto";
import { GuardiansService } from "./guardians.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const perMinute = (limit: number) => Throttle({ default: { ttl: 60_000, limit } });

const metaOf = (me: RequestUser, req: Request) => ({
  userId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

/**
 * Teen accounts. What a teen needs to get a guardian works while their account can't be used
 * yet. Nothing here takes a token anywhere but in the body.
 */
@UseGuards(AuthGuard)
@Controller("guardians")
export class GuardiansController {
  constructor(private readonly guardians: GuardiansService) {}

  @AllowUnfinished()
  @Get()
  mine(@CurrentUser() me: RequestUser) {
    return this.guardians.mine(me.userId);
  }

  @AllowUnfinished()
  @perMinute(30)
  @Delete("notices")
  @HttpCode(204)
  async seeNotices(@CurrentUser() me: RequestUser) {
    await this.guardians.seeNotices(me.userId);
  }

  @AllowUnfinished()
  @perMinute(10)
  @Post("invite")
  invite(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.guardians.invite(metaOf(me, req));
  }

  @AllowUnfinished()
  @Get("invite")
  async currentInvite(@CurrentUser() me: RequestUser) {
    return { link: await this.guardians.currentInvite(me.userId) };
  }

  @AllowUnfinished()
  @perMinute(30)
  @Delete("invite")
  @HttpCode(204)
  async endInvite(@CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.guardians.endInvite(metaOf(me, req));
  }

  @perMinute(20) // each try may be a guess
  @Post("preview")
  @HttpCode(200)
  preview(@Body() body: unknown, @CurrentUser() me: RequestUser) {
    return this.guardians.preview(PreviewGuardianDto.parse(body).token, me.userId);
  }

  @perMinute(10)
  @Post("confirm")
  @HttpCode(200)
  confirm(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.guardians.confirm(ConfirmGuardianDto.parse(body), metaOf(me, req));
  }

  @perMinute(30)
  @Delete(":id")
  @HttpCode(204)
  async end(
    @Param("id", new ParseUUIDPipe()) id: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ) {
    await this.guardians.end(id, metaOf(me, req));
  }

  @perMinute(30)
  @Get(":id/emergency-card")
  emergencyCard(@Param("id", new ParseUUIDPipe()) id: string, @CurrentUser() me: RequestUser) {
    return this.guardians.emergencyCard(id, me.userId);
  }
}
