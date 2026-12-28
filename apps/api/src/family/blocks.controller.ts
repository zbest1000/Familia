import { Body, Controller, Delete, Get, HttpCode, Post, Req, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";

import { BlockPersonDto } from "./dto";
import { Id, LimitChanges, metaOf } from "./families.controller";
import { PeopleService } from "./people.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/** The people I blocked. Nobody else learns of it. */
@UseGuards(AuthGuard)
@Controller("blocks")
export class BlocksController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  async listBlocks(@CurrentUser() me: RequestUser) {
    return this.people.blockedPeople(me.userId);
  }

  @LimitChanges()
  @Post()
  @HttpCode(204)
  async blockPerson(
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.people.block(BlockPersonDto.parse(body).userId, metaOf(me, req));
  }

  @LimitChanges()
  @Delete(":userId")
  @HttpCode(204)
  async unblockPerson(
    @Id("userId") userId: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.people.unblock(userId, metaOf(me, req));
  }
}
