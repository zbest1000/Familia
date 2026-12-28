import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";
import { assertPermanent, type ReqMeta } from "../health-records/record-changes";

import { MarkCheckInDto, PregnancyDatesDto, SaveCheckInDto, UpdatePregnancyDto } from "./dto";
import { PregnancyService } from "./pregnancy.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const metaOf = (me: RequestUser, req: Request): ReqMeta => ({
  actorUserId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

/** The address does not say what this is about, because addresses end up in logs. */
@UseGuards(AuthGuard)
@Controller("weeks")
export class PregnancyController {
  constructor(private readonly pregnancies: PregnancyService) {}

  @Get()
  async list(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.pregnancies.list(metaOf(me, req));
  }

  @Get("home")
  async onHome(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return { shown: await this.pregnancies.onHome(metaOf(me, req)) };
  }

  @Post()
  async start(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.pregnancies.start(PregnancyDatesDto.parse(body), metaOf(me, req));
  }

  @Patch(":id")
  async update(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.pregnancies.update(id, UpdatePregnancyDto.parse(body), metaOf(me, req));
  }

  @Delete(":id")
  async remove(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.pregnancies.remove(id, metaOf(me, req));
  }

  @Get(":id/check-ins")
  async checkIns(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.pregnancies.listCheckIns(id, metaOf(me, req));
  }

  @Post(":id/check-ins")
  async saveCheckIn(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.pregnancies.saveCheckIn(id, SaveCheckInDto.parse(body), metaOf(me, req));
  }

  @Patch(":id/check-ins/:checkInId")
  async markCheckIn(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("checkInId", new ParseUUIDPipe()) checkInId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const { tellDoctor } = MarkCheckInDto.parse(body);
    return this.pregnancies.markCheckIn({ id, checkInId }, tellDoctor, metaOf(me, req));
  }

  @Delete(":id/check-ins/:checkInId")
  async removeCheckIn(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("checkInId", new ParseUUIDPipe()) checkInId: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.pregnancies.removeCheckIn({ id, checkInId }, metaOf(me, req));
  }
}
