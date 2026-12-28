import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { DayQuery, DoseTimesDto, HistoryQuery, MarkDto, RefillDto } from "./dto";
import { MedicationDayService } from "./medication-day.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const metaOf = ({ userId }: RequestUser, req: Request) => ({
  userId,
  clientIp: requestMeta(req).ipAddress,
});

/** Which medication it is about is in the body, and never in an address. */
@UseGuards(AuthGuard)
@Controller("medication-day")
export class MedicationDayController {
  constructor(private readonly days: MedicationDayService) {}

  @Get()
  today(@CurrentUser() me: RequestUser, @Query() query: unknown, @Req() req: Request) {
    return this.days.today(DayQuery.parse(query), metaOf(me, req));
  }

  @Get("history")
  history(@CurrentUser() me: RequestUser, @Query() query: unknown, @Req() req: Request) {
    return this.days.history(HistoryQuery.parse(query), metaOf(me, req));
  }

  @Post("marks")
  @HttpCode(200)
  mark(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.days.mark(MarkDto.parse(body), metaOf(me, req));
  }

  @Delete("marks/:id")
  undo(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.days.undo(id, metaOf(me, req));
  }

  @Post("dose-times")
  @HttpCode(200)
  setDoseTimes(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.days.setDoseTimes(DoseTimesDto.parse(body), metaOf(me, req));
  }

  @Post("refill")
  @HttpCode(200)
  setRefill(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.days.setRefill(RefillDto.parse(body), metaOf(me, req));
  }
}
