import { Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { z } from "zod";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { CheckInsService, NewCheckInDto } from "./check-ins.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(30),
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
    const { limit } = ListQuery.parse(query);
    return this.checkIns.list(me.userId, limit, { clientIp: requestMeta(req).ipAddress });
  }

  @Get("latest")
  async latest(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.checkIns.latest(me.userId, { clientIp: requestMeta(req).ipAddress });
  }
}
