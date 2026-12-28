import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { assertPermanent } from "../health-records/record-changes";

import { CycleService } from "./cycle.service";
import { ChangeCycleSettingsDto, SaveCycleDayDto } from "./dto";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/**
 * Only one's own: no route takes the ID of a person. A date is always in the body, because
 * addresses are kept in logs and histories.
 */
@UseGuards(AuthGuard)
@Controller("cycle")
export class CycleController {
  constructor(private readonly cycle: CycleService) {}

  @Get()
  async get(@CurrentUser() { userId }: RequestUser, @Req() req: Request) {
    return this.cycle.get({ userId, clientIp: requestMeta(req).ipAddress });
  }

  /** Whether it is on, and nothing that was entered. */
  @Get("settings")
  async settings(@CurrentUser() { userId }: RequestUser) {
    return this.cycle.settings(userId);
  }

  @Patch("settings")
  async change(@CurrentUser() { userId }: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = ChangeCycleSettingsDto.parse(body);
    return this.cycle.change(dto, { userId, clientIp: requestMeta(req).ipAddress });
  }

  @Post("days")
  @HttpCode(200) // the day may be there already
  async save(@CurrentUser() { userId }: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = SaveCycleDayDto.parse(body);
    return this.cycle.save(dto, { userId, clientIp: requestMeta(req).ipAddress });
  }

  /** Every day, also while the calendar is off. */
  @Delete("days")
  async removeAll(
    @CurrentUser() { userId }: RequestUser,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.cycle.removeAll({ userId, clientIp: requestMeta(req).ipAddress });
  }

  @Delete("days/:id")
  async remove(
    @CurrentUser() { userId }: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.cycle.remove(id, { userId, clientIp: requestMeta(req).ipAddress });
  }
}
