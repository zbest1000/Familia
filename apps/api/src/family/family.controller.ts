import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import { Id, LimitChanges, metaOf } from "./families.controller";
import { FamilyService } from "./family.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

@Controller("family")
export class FamilyController {
  constructor(private readonly family: FamilyService) {}

  @UseGuards(AuthGuard)
  @Get("relationships")
  async listRelationships(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.family.listRelationships({
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  /** What this person once said about people they are not connected with. */
  @UseGuards(AuthGuard)
  @Get("notes")
  async listNotes(@CurrentUser() me: RequestUser) {
    return this.family.listNotes(me.userId);
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Delete("notes/:id")
  @HttpCode(204)
  async deleteNote(
    @Id() id: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.family.deleteNote(id, metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @Get("grants")
  async listGrants(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.family.listOutgoingGrants({
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @UseGuards(AuthGuard)
  @Delete("grants/:id")
  async revokeGrant(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.family.revokeGrant(id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }
}
