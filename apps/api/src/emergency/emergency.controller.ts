import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { RequireFreshAuth } from "../auth/fresh-auth.guard";
import { requestMeta } from "../common/request-meta";

import { OpenDto, PreviewDto, SaveCardDto } from "./dto";
import { EmergencyLinksService } from "./emergency-links.service";
import { EmergencyService } from "./emergency.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const perMinute = (limit: number) => Throttle({ default: { ttl: 60_000, limit } });

const metaOf = (me: RequestUser, req: Request) => ({
  userId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

/** One's own card, and the code that opens it. No route takes the ID of a person. */
@UseGuards(AuthGuard)
@Controller("emergency")
export class EmergencyController {
  constructor(
    private readonly cards: EmergencyService,
    private readonly links: EmergencyLinksService,
  ) {}

  /** What is on it, and what could be: with the names of sensitive records, to choose from. */
  @Get("card")
  card(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.cards.card(metaOf(me, req));
  }

  @Patch("card")
  save(@Body() body: unknown, @CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.cards.save(SaveCardDto.parse(body), metaOf(me, req));
  }

  /** What a stranger would see with this choice. Saves nothing. */
  @Post("card/preview")
  @HttpCode(200)
  preview(@Body() body: unknown, @CurrentUser() me: RequestUser) {
    return this.cards.preview(PreviewDto.parse(body).choice, me.userId);
  }

  /**
   * The card as it is shown, for a device that keeps a copy and brings it up to date while the
   * person uses the app. That is no look at the card by anyone, so the activity log leaves it out.
   */
  @Get("shown")
  shown(@CurrentUser() me: RequestUser) {
    return this.cards.shown(me.userId);
  }

  /** The first copy for a device. From then on it opens there without signing in. */
  @RequireFreshAuth()
  @Post("device")
  @HttpCode(200)
  keepOnDevice(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.cards.keepOnDevice(metaOf(me, req));
  }

  @Get("link")
  link(@CurrentUser() me: RequestUser) {
    return this.links.current(me.userId);
  }

  /** Turns the code on, or replaces it. The only answer that has it: we can't show it again. */
  @RequireFreshAuth() // whoever has it reads the card without signing in
  @perMinute(10)
  @Post("link")
  turnOn(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.links.turnOn(metaOf(me, req));
  }

  @Delete("link")
  @HttpCode(204)
  async turnOff(@CurrentUser() me: RequestUser, @Req() req: Request) {
    await this.links.turnOff(metaOf(me, req));
  }
}

/**
 * The public side, for whoever scans the code. No sign-in, and a session that comes along is
 * not looked at. The token is in the body, as addresses end up in logs.
 */
@Controller("emergency")
export class EmergencyOpenController {
  constructor(private readonly links: EmergencyLinksService) {}

  @perMinute(20)
  @Post("open")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Header("X-Robots-Tag", "noindex, nofollow, noarchive")
  open(@Body() body: unknown) {
    return this.links.open(OpenDto.parse(body).token);
  }
}
