import { Controller, Delete, Get, HttpCode, Param, Req, Res, UseGuards } from "@nestjs/common";

import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { requestMeta } from "../common/request-meta";

import { AuthGuard, CurrentUser } from "./auth.guard";
import { clearSessionCookie, sessionCookies } from "./session-cookie";
import { SessionService, type SessionSummary } from "./session.service";

import type { RequestUser } from "./auth.types";
import type { Request, Response } from "express";

/** Where someone is signed in, on the web and on phones. For both to use. */
@UseGuards(AuthGuard)
@AllowUnfinished()
@Controller("auth/sessions")
export class SessionsController {
  constructor(private readonly sessions: SessionService) {}

  @Get()
  async list(@CurrentUser() me: RequestUser): Promise<SessionSummary[]> {
    return this.sessions.list(me);
  }

  @Delete(":id")
  @HttpCode(204)
  async revoke(
    @CurrentUser() me: RequestUser,
    @Param("id") id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.sessions.revoke(me, id, requestMeta(req).ipAddress);
    if (id === me.sessionId && sessionCookies(req).length > 0) clearSessionCookie(res);
  }
}
