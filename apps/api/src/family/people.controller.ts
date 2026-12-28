import { Body, Controller, Get, HttpCode, Put, Req, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";

import { SetMutedDto, SetRelationshipDto } from "./dto";
import { Id, LimitChanges, metaOf } from "./families.controller";
import { PeopleService } from "./people.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/** Someone in any of my families. */
@UseGuards(AuthGuard)
@Controller("families/people")
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get(":userId")
  async familyPerson(@Id("userId") userId: string, @CurrentUser() me: RequestUser) {
    return this.people.answersWith(userId, me.userId);
  }

  @LimitChanges()
  @Put(":userId/relationship")
  @HttpCode(204)
  async setRelationship(
    @Id("userId") userId: string,
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.people.setRelationship(userId, SetRelationshipDto.parse(body), metaOf(me, req));
  }

  @LimitChanges()
  @Put(":userId/mute")
  @HttpCode(204)
  async setMuted(
    @Id("userId") userId: string,
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.people.setMuted(userId, SetMutedDto.parse(body).muted, metaOf(me, req));
  }
}

/** One of my families, as a tree seen from me. */
@UseGuards(AuthGuard)
@Controller("families")
export class FamilyTreeController {
  constructor(private readonly people: PeopleService) {}

  @Get(":id/tree")
  async familyTree(@Id() id: string, @CurrentUser() me: RequestUser) {
    return this.people.familyTree(id, me.userId);
  }
}
