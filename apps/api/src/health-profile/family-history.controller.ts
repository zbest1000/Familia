import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { ChangeFamilyHistoryDto, NewFamilyHistoryDto } from "./dto";
import { FamilyHistoryService } from "./family-history.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/** GET health-profile lists the entries. */
@UseGuards(AuthGuard)
@Controller("family-history")
export class FamilyHistoryController {
  constructor(private readonly history: FamilyHistoryService) {}

  @Post()
  async create(@CurrentUser() { userId }: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = NewFamilyHistoryDto.parse(body);
    return this.history.create(dto, { userId, clientIp: requestMeta(req).ipAddress });
  }

  @Patch(":id")
  async change(
    @CurrentUser() { userId }: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = ChangeFamilyHistoryDto.parse(body);
    return this.history.change(id, dto, { userId, clientIp: requestMeta(req).ipAddress });
  }

  @Delete(":id")
  async remove(
    @CurrentUser() { userId }: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.history.remove(id, { userId, clientIp: requestMeta(req).ipAddress });
  }
}
