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

import { NewImmunizationDto, UpdateImmunizationDto } from "./dto";
import { ImmunizationsService } from "./immunizations.service";
import { assertPermanent } from "./record-changes";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

@UseGuards(AuthGuard)
@Controller("health/immunizations")
export class ImmunizationsController {
  constructor(private readonly immunizations: ImmunizationsService) {}

  @Get()
  async list(
    @CurrentUser() me: RequestUser,
    @Query("userId") userIdQ: string | undefined,
    @Req() req: Request,
  ) {
    const targetUserId = userIdQ ?? me.userId;
    return this.immunizations.list(targetUserId, {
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
    return this.immunizations.getById(id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Post()
  async create(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = NewImmunizationDto.parse(body);
    return this.immunizations.create(dto, {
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
    const dto = UpdateImmunizationDto.parse(body);
    return this.immunizations.update(id, dto, {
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
    return this.immunizations.remove(id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }
}
