import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { RequireFreshAuth } from "../auth/fresh-auth.guard";
import { requestMeta } from "../common/request-meta";

import { DoctorNotesService } from "./doctor-notes.service";
import { DoctorSharesService } from "./doctor-shares.service";
import { AcceptNoteDto, LeaveNotesDto, NewShareDto, OpenShareDto } from "./dto";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const perMinute = (limit: number) => Throttle({ default: { ttl: 60_000, limit } });

const metaOf = (me: RequestUser, req: Request) => ({
  actorUserId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

/** One's own visit shares, and what doctors wrote. No route takes the ID of a person. */
@UseGuards(AuthGuard)
@Controller("doctor-shares")
export class DoctorAccessController {
  constructor(
    private readonly shares: DoctorSharesService,
    private readonly notes: DoctorNotesService,
  ) {}

  @Get()
  list(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.shares.list(metaOf(me, req));
  }

  /** The sensitive items to choose from, with their names. */
  @Get("choices")
  choices(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.shares.choices(metaOf(me, req));
  }

  @RequireFreshAuth() // whoever has the link and the code reads this without signing in
  @perMinute(10)
  @Post()
  create(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.shares.create(NewShareDto.parse(body), metaOf(me, req));
  }

  /** The link and the code once more. POST, because it hands out a secret and is written down. */
  @RequireFreshAuth()
  @perMinute(20)
  @Post(":id/show")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  show(@Param("id") id: string, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.shares.show(id, metaOf(me, req));
  }

  @Delete(":id")
  @HttpCode(204)
  async end(@Param("id") id: string, @CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.shares.end(id, metaOf(me, req));
  }

  @Get("notes")
  inbox(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.notes.list(metaOf(me, req));
  }

  @Get("records/:id")
  writer(@Param("id") id: string, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.notes.writerOf(id, metaOf(me, req));
  }

  @Post("notes/:id/accept")
  @HttpCode(200)
  accept(
    @Param("id") id: string,
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ) {
    return this.notes.accept(id, AcceptNoteDto.parse(body ?? {}).sensitive, metaOf(me, req));
  }

  @Delete("notes/:id")
  @HttpCode(204)
  async dismiss(@Param("id") id: string, @CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.notes.dismiss(id, metaOf(me, req));
  }
}

/**
 * The public side, for the doctor. No sign-in, and a session that comes along is not looked at.
 * The token and the code are in the body, as addresses end up in logs.
 */
@Controller("doctor-shares")
export class DoctorOpenController {
  constructor(
    private readonly shares: DoctorSharesService,
    private readonly notes: DoctorNotesService,
  ) {}

  @perMinute(20)
  @Post("open")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Header("X-Robots-Tag", "noindex, nofollow, noarchive")
  open(@Body() body: unknown) {
    return this.shares.open(OpenShareDto.parse(body));
  }

  @perMinute(20)
  @Post("notes")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async leave(@Body() body: unknown) {
    await this.notes.leave(LeaveNotesDto.parse(body));
  }
}
