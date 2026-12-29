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

import {
  AutomaticReminderDto,
  NewReminderDto,
  PlanQuery,
  ReminderChangeDto,
  ReminderSettingsDto,
  RemindersQuery,
} from "./dto";
import { RemindersService } from "./reminders.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const metaOf = ({ userId }: RequestUser, req: Request) => ({
  userId,
  clientIp: requestMeta(req).ipAddress,
});

/** Only one's own. Every change returns the whole list as it is then. */
@UseGuards(AuthGuard)
@Controller("reminders")
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get()
  list(@CurrentUser() me: RequestUser, @Query() query: unknown, @Req() req: Request) {
    return this.reminders.list(RemindersQuery.parse(query), metaOf(me, req));
  }

  /** For the phone app, which shows them itself. */
  @Get("plan")
  plan(@CurrentUser() me: RequestUser, @Query() query: unknown) {
    return this.reminders.plan(PlanQuery.parse(query), me.userId);
  }

  @Post()
  add(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.reminders.add(NewReminderDto.parse(body), metaOf(me, req));
  }

  // These two before the one with an ID, which would take their names for one.
  @Patch("automatic")
  switchAutomatic(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.reminders.switchAutomatic(AutomaticReminderDto.parse(body), metaOf(me, req));
  }

  @Patch("settings")
  changeSettings(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.reminders.changeSettings(ReminderSettingsDto.parse(body), metaOf(me, req));
  }

  @Patch(":id")
  change(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.reminders.change(id, ReminderChangeDto.parse(body), metaOf(me, req));
  }

  @Delete(":id")
  @HttpCode(200)
  remove(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.reminders.remove(id, metaOf(me, req));
  }
}
