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

import { NewMeasurementDto, UpdateMeasurementDto } from "./dto";
import { MeasurementsService } from "./measurements.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const metaOf = (me: RequestUser, req: Request): ReqMeta => ({
  actorUserId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

@UseGuards(AuthGuard)
@Controller("health/measurements")
export class MeasurementsController {
  constructor(private readonly measurements: MeasurementsService) {}

  @Get()
  async list(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.measurements.list(metaOf(me, req));
  }

  @Get(":id")
  async get(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.measurements.getById(id, metaOf(me, req));
  }

  @Post()
  async create(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.measurements.create(NewMeasurementDto.parse(body), metaOf(me, req));
  }

  @Patch(":id")
  async update(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.measurements.update(id, UpdateMeasurementDto.parse(body), metaOf(me, req));
  }

  @Delete(":id")
  async remove(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.measurements.remove(id, metaOf(me, req));
  }
}
