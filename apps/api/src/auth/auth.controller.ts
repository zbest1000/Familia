import { Body, Controller, Delete, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { requestMeta } from "../common/request-meta";
import { AUTH_RATE_LIMIT } from "../common/throttler.guard";

import { AuthGuard, CurrentUser } from "./auth.guard";
import { AuthService } from "./auth.service";
import { appMeta } from "./device";
import {
  RefreshDto,
  SecondStepDto,
  StartChallengeDto,
  VerifySigninDto,
  VerifySignupDto,
} from "./dto";

import type { RequestUser } from "./auth.types";
import type { Request } from "express";

@Throttle({ default: AUTH_RATE_LIMIT })
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("signup/start")
  @HttpCode(200)
  async startSignup(@Body() body: unknown, @Req() req: Request) {
    const dto = StartChallengeDto.parse(body);
    return this.auth.startSignup({ email: dto.email, ipAddress: requestMeta(req).ipAddress });
  }

  @Post("signup/verify")
  @HttpCode(200)
  async verifySignup(@Body() body: unknown, @Req() req: Request) {
    const dto = VerifySignupDto.parse(body);
    return this.auth.completeSignup(dto, appMeta(req));
  }

  @Post("signin/start")
  @HttpCode(200)
  async startSignin(@Body() body: unknown, @Req() req: Request) {
    const dto = StartChallengeDto.parse(body);
    return this.auth.startSignin({ email: dto.email, ipAddress: requestMeta(req).ipAddress });
  }

  @Post("signin/verify")
  @HttpCode(200)
  async verifySignin(@Body() body: unknown, @Req() req: Request) {
    const dto = VerifySigninDto.parse(body);
    return this.auth.completeSignin(dto, appMeta(req));
  }

  @Post("signin/second-step")
  @HttpCode(200)
  async finishSignin(@Body() body: unknown, @Req() req: Request) {
    return this.auth.finishSignin(SecondStepDto.parse(body), appMeta(req));
  }

  @Post("refresh")
  @HttpCode(200)
  async refresh(@Body() body: unknown, @Req() req: Request) {
    const dto = RefreshDto.parse(body);
    return this.auth.refresh(dto.refreshToken, requestMeta(req));
  }

  @UseGuards(AuthGuard)
  @AllowUnfinished()
  @Delete("signout")
  @HttpCode(204)
  async signout(@CurrentUser() user: RequestUser, @Req() req: Request) {
    await this.auth.signout({
      sessionId: user.sessionId,
      userId: user.userId,
      ipAddress: requestMeta(req).ipAddress,
    });
  }
}
