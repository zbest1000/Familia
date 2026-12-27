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

import { NewVisitDto, UpdateVisitDto } from "./dto";
import { assertPermanent } from "./record-changes";
import { VisitsService } from "./visits.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

@UseGuards(AuthGuard)
@Controller("health/visits")
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @Get()
  async list(
    @CurrentUser() me: RequestUser,
    @Query("userId") userIdQ: string | undefined,
    @Req() req: Request,
  ) {
    const targetUserId = userIdQ ?? me.userId;
    return this.visits.list(targetUserId, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Get(":id")
  async get(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.visits.getById(id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Post()
  async create(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = NewVisitDto.parse(body);
    return this.visits.create(dto, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Patch(":id")
  async update(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = UpdateVisitDto.parse(body);
    return this.visits.update(id, dto, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Delete(":id")
  async remove(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.visits.remove(id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }
}
