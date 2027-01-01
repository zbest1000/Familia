import { Body, Controller, Get, HttpCode, Post, Put, Req, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";

import { FamilySharingDto, PersonSharingDto, SharedKindOfDto } from "./dto";
import { LimitChanges, metaOf } from "./families.controller";
import { SharingService } from "./sharing.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/**
 * What I let the people in my families see of my records, and what they let me see. Who and
 * what a request is about is always in its body, because addresses end up in logs.
 */
@UseGuards(AuthGuard)
@Controller("sharing")
export class SharingController {
  constructor(private readonly sharing: SharingService) {}

  @Get()
  async myChoices(@CurrentUser() me: RequestUser) {
    return this.sharing.myChoices(me.userId);
  }

  @LimitChanges()
  @Put("family")
  @HttpCode(204)
  async shareWithFamily(
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.sharing.shareWithFamily(FamilySharingDto.parse(body), metaOf(me, req));
  }

  @LimitChanges()
  @Put("person")
  @HttpCode(204)
  async shareWithPerson(
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.sharing.shareWithPerson(PersonSharingDto.parse(body), metaOf(me, req));
  }

  /** Everything, with everyone, at once. */
  @LimitChanges()
  @Post("stop")
  @HttpCode(204)
  async stopSharing(@CurrentUser() me: RequestUser, @Req() req: Request): Promise<void> {
    await this.sharing.stop(metaOf(me, req));
  }

  /** My sensitive records, to choose from one by one. */
  @Get("sensitive")
  async sensitiveRecords(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.sharing.sensitiveRecords(metaOf(me, req));
  }

  /** One kind as someone else sees it, from the same function that answers them. */
  @Post("preview")
  @HttpCode(200)
  async preview(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.sharing.preview(SharedKindOfDto.parse(body), metaOf(me, req));
  }

  /** Who looked at what, and when. */
  @Get("views")
  async views(@CurrentUser() me: RequestUser) {
    return this.sharing.views(me.userId);
  }

  /** Who shares something with me, and which kinds. */
  @Get("with-me")
  async sharedWithMe(@CurrentUser() me: RequestUser) {
    return this.sharing.sharedWithMe(me.userId);
  }

  /** One kind of what someone shares with me. It is in their log. */
  @Post("read")
  @HttpCode(200)
  async read(@Body() body: unknown, @CurrentUser() me: RequestUser) {
    return this.sharing.readShared(SharedKindOfDto.parse(body), me.userId);
  }
}
