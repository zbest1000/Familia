import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AccountService } from "../account/account.service";
import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";

import {
  AnswerOfferDto,
  AnswerRequestDto,
  AskToJoinDto,
  CreateFamilyDto,
  OfferFamilyDto,
  PreviewFamilyDto,
} from "./dto";
import { FamiliesService } from "./families.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const perMinute = (limit: number) => Throttle({ default: { ttl: 60_000, limit } });
/** Each try may be a guess. */
const LimitGuesses = () => perMinute(20);
/** What reaches someone else, or makes something new. A family may share one address. */
const LimitAsking = () => perMinute(10);
const LimitChanges = () => perMinute(30);

const Id = (name = "id") => Param(name, new ParseUUIDPipe());

const metaOf = (me: RequestUser, req: Request) => ({
  userId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

@Controller("families")
export class FamiliesController {
  constructor(private readonly families: FamiliesService) {}

  /** Works before signing in. The token is in the body, as addresses end up in logs. */
  @LimitGuesses()
  @Post("preview")
  @HttpCode(200)
  async previewFamily(@Body() body: unknown) {
    return this.families.previewFamily(PreviewFamilyDto.parse(body).token);
  }

  @UseGuards(AuthGuard)
  @LimitAsking()
  @Post()
  async createFamily(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.families.createFamily(CreateFamilyDto.parse(body), metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @Get()
  async listFamilies(@CurrentUser() me: RequestUser) {
    return this.families.listFamilies(me.userId);
  }

  // ─── Requests to join ───────────────────────────────────────────────────

  @UseGuards(AuthGuard)
  @LimitAsking()
  @Post("requests")
  @HttpCode(200)
  async askToJoin(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.families.askToJoin(AskToJoinDto.parse(body), metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @Get("requests/mine")
  async myJoinRequests(@CurrentUser() me: RequestUser) {
    return this.families.myJoinRequests(me.userId);
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Delete("requests/:id")
  @HttpCode(204)
  async cancelJoinRequest(
    @Id() id: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.cancelJoinRequest(id, metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @Get(":id/requests")
  async joinRequests(@Id() id: string, @CurrentUser() me: RequestUser) {
    return this.families.joinRequests(id, me.userId);
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Post(":id/requests/:requestId")
  @HttpCode(204)
  async answerJoinRequest(
    @Id() id: string,
    @Id("requestId") requestId: string,
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    const { approve } = AnswerRequestDto.parse(body);
    await this.families.answerJoinRequest(id, requestId, approve, metaOf(me, req));
  }

  // ─── The link ───────────────────────────────────────────────────────────

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Post(":id/link")
  async createFamilyLink(@Id() id: string, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.families.createLink(id, metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @Get(":id/link")
  async familyLink(@Id() id: string, @CurrentUser() me: RequestUser) {
    return this.families.showLink(id, me.userId);
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Delete(":id/link")
  @HttpCode(204)
  async endFamilyLink(
    @Id() id: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.endLink(id, metaOf(me, req));
  }

  // ─── People ─────────────────────────────────────────────────────────────

  @UseGuards(AuthGuard)
  @Get(":id/people")
  async familyPeople(@Id() id: string, @CurrentUser() me: RequestUser) {
    return this.families.familyPeople(id, me.userId);
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Delete(":id/people/:userId")
  @HttpCode(204)
  async removeFamilyMember(
    @Id() id: string,
    @Id("userId") userId: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.removeMember(id, userId, metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Delete(":id/me")
  @HttpCode(204)
  async leaveFamily(
    @Id() id: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.leaveFamily(id, metaOf(me, req));
  }

  // ─── Handing over, closing ──────────────────────────────────────────────

  @UseGuards(AuthGuard)
  @LimitAsking()
  @Post(":id/handover")
  @HttpCode(204)
  async offerFamily(
    @Id() id: string,
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.offerFamily(id, OfferFamilyDto.parse(body).userId, metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Post("handovers/:id")
  @HttpCode(204)
  async answerFamilyOffer(
    @Id() id: string,
    @Body() body: unknown,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.answerOffer(id, AnswerOfferDto.parse(body).accept, metaOf(me, req));
  }

  @UseGuards(AuthGuard)
  @LimitChanges()
  @Delete(":id")
  @HttpCode(204)
  async closeFamily(
    @Id() id: string,
    @CurrentUser() me: RequestUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.families.closeFamily(id, metaOf(me, req));
  }
}

/** All of them are about families for now. */
@UseGuards(AuthGuard)
@Controller("notices")
export class NoticesController {
  constructor(private readonly families: FamiliesService) {}

  @Get()
  async listNotices(@CurrentUser() me: RequestUser) {
    return this.families.listNotices(me.userId);
  }

  @LimitChanges()
  @Post(":id/seen")
  @HttpCode(204)
  async markNoticeSeen(@Id() id: string, @CurrentUser() me: RequestUser): Promise<void> {
    await this.families.markNoticeSeen(id, me.userId);
  }
}

/** Here and not in AccountController, so that it is not there while family features are off. */
@UseGuards(AuthGuard)
@Controller("account/consents/family_name_age")
export class FamilyConsentController {
  constructor(private readonly account: AccountService) {}

  @LimitAsking()
  @AllowUnfinished()
  @Delete()
  @HttpCode(204)
  async withdrawNameAndAge(@CurrentUser() me: RequestUser, @Req() req: Request): Promise<void> {
    await this.account.withdraw("family_name_age", metaOf(me, req));
  }
}
