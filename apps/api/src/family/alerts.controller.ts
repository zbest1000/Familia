import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { AlertsService } from "./alerts.service";
import { CreateAlertDto } from "./dto";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

@UseGuards(AuthGuard)
@Controller("family/alerts")
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Post()
  async send(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = CreateAlertDto.parse(body);
    return this.alerts.send(dto, { actorUserId: me.userId, clientIp: requestMeta(req).ipAddress });
  }

  @Get()
  async listSent(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.alerts.listSent({ actorUserId: me.userId, clientIp: requestMeta(req).ipAddress });
  }

  @Get("inbox")
  async inbox(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.alerts.inbox({ actorUserId: me.userId, clientIp: requestMeta(req).ipAddress });
  }

  @Get("unread")
  async unread(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.alerts.unread({ actorUserId: me.userId, clientIp: requestMeta(req).ipAddress });
  }

  @Post(":id/ack")
  async ack(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.alerts.acknowledge(id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }
}
