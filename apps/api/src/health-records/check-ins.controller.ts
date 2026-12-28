import { Iso8601 } from "@familia/domain";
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
import { z } from "zod";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { CheckInsService, NewCheckInDto, UpdateCheckInDto } from "./check-ins.service";
import { assertPermanent } from "./record-changes";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(30),
  from: Iso8601.optional(),
  until: Iso8601.optional(),
});

@UseGuards(AuthGuard)
@Controller("health/check-ins")
export class CheckInsController {
  constructor(private readonly checkIns: CheckInsService) {}

  @Post()
  async create(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = NewCheckInDto.parse(body);
    return this.checkIns.create(me.userId, dto, { clientIp: requestMeta(req).ipAddress });
  }

  @Get()
  async list(@CurrentUser() me: RequestUser, @Req() req: Request, @Query() query: unknown) {
    const which = ListQuery.parse(query);
    return this.checkIns.list(me.userId, which, { clientIp: requestMeta(req).ipAddress });
  }

  @Get("latest")
  async latest(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.checkIns.latest(me.userId, { clientIp: requestMeta(req).ipAddress });
  }

  // Below "latest", which would be taken for an ID.
  @Get(":id")
  async get(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.checkIns.getById(me.userId, id, { clientIp: requestMeta(req).ipAddress });
  }

  @Patch(":id")
  async update(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = UpdateCheckInDto.parse(body);
    return this.checkIns.update(me.userId, id, dto, { clientIp: requestMeta(req).ipAddress });
  }

  @Delete(":id")
  async remove(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.checkIns.remove(me.userId, id, { clientIp: requestMeta(req).ipAddress });
  }
}
