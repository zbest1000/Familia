import { Body, Controller, Get, Patch, Req, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { ChangeHealthProfileDto } from "./dto";
import { HealthProfileService } from "./health-profile.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/** Only one's own: neither route takes an ID. */
@UseGuards(AuthGuard)
@Controller("health-profile")
export class HealthProfileController {
  constructor(private readonly profiles: HealthProfileService) {}

  @Get()
  async get(@CurrentUser() { userId }: RequestUser, @Req() req: Request) {
    return this.profiles.get({ userId, clientIp: requestMeta(req).ipAddress });
  }

  @Patch()
  async change(@CurrentUser() { userId }: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = ChangeHealthProfileDto.parse(body);
    return this.profiles.change(dto, { userId, clientIp: requestMeta(req).ipAddress });
  }
}
