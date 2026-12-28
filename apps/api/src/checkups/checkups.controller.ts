import { CheckupChanges, SexualHealthChanges } from "@familia/domain";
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
  Req,
  UseGuards,
} from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { CheckupsService } from "./checkups.service";
import { NewCheckupDateDto, NewCheckupDto } from "./dto";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const metaOf = ({ userId }: RequestUser, req: Request) => ({
  userId,
  clientIp: requestMeta(req).ipAddress,
});

/**
 * Only one's own. Each route returns the whole list as it is then. Which checkup it is about is
 * in the body, because an address can end up in a log.
 */
@UseGuards(AuthGuard)
@Controller("checkups")
export class CheckupsController {
  constructor(private readonly checkups: CheckupsService) {}

  @Get()
  async list(@CurrentUser() user: RequestUser, @Req() req: Request) {
    return this.checkups.list(metaOf(user, req));
  }

  /** One that is not among ours. */
  @Post()
  async add(@CurrentUser() user: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.checkups.add(NewCheckupDto.parse(body), metaOf(user, req));
  }

  /** What their doctor told them about the next one, and whether it is hidden. */
  @Patch()
  async change(@CurrentUser() user: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.checkups.change(CheckupChanges.parse(body), metaOf(user, req));
  }

  @Patch("choices")
  async choose(@CurrentUser() user: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.checkups.choose(SexualHealthChanges.parse(body), metaOf(user, req));
  }

  @Post("done")
  async done(@CurrentUser() user: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.checkups.done(NewCheckupDateDto.parse(body), metaOf(user, req));
  }

  @Delete("done/:id")
  @HttpCode(200)
  async removeDone(
    @CurrentUser() user: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.checkups.removeDone(id, metaOf(user, req));
  }

  /** One that they added, with all its dates. */
  @Delete(":id")
  @HttpCode(200)
  async remove(
    @CurrentUser() user: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.checkups.remove(id, metaOf(user, req));
  }
}
