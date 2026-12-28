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
import { ConfigService } from "@nestjs/config";
import { Throttle } from "@nestjs/throttler";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";
import { webOrigins } from "../common/web-origins";

import { CheckService } from "./check.service";
import { ConnectionsService } from "./connections.service";
import { ConfirmDto, FinishDto, KindParam, StartDto } from "./dto";
import { ImportService } from "./import.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

/** Each of these asks another company's server for something. */
const OUTSIDE_RATE_LIMIT = { ttl: 60_000, limit: 20 };

/** The page of the website to which a system sends people back. They all have to know it. */
export const RETURN_PATH = "/records/connect/return";

const metaOf = (me: RequestUser, req: Request) => ({
  actorUserId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

@UseGuards(AuthGuard)
@Controller("connections")
export class ConnectController {
  readonly #origins: string[];

  constructor(
    private readonly connections: ConnectionsService,
    private readonly imports: ImportService,
    private readonly checks: CheckService,
    config: ConfigService,
  ) {
    this.#origins = webOrigins(config);
  }

  @Get()
  async list(@CurrentUser() me: RequestUser) {
    return this.connections.list(me.userId);
  }

  @Throttle({ default: OUTSIDE_RATE_LIMIT })
  @HttpCode(200)
  @Post("start")
  async start(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const { system } = StartDto.parse(body);
    // Only one of our own addresses, whatever the request says.
    const origin = this.#origins.find((one) => one === req.headers.origin) ?? this.#origins[0];
    return this.connections.start(system, `${origin}${RETURN_PATH}`, metaOf(me, req));
  }

  @Throttle({ default: OUTSIDE_RATE_LIMIT })
  @Post("finish")
  async finish(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.connections.finish(FinishDto.parse(body), metaOf(me, req));
  }

  @Get("to-check")
  async toCheck(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.checks.list(metaOf(me, req));
  }

  @Get("to-check/:kind/:id")
  async toCheckOne(
    @CurrentUser() me: RequestUser,
    @Param("kind") kind: string,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.checks.get(KindParam.parse(kind), id, metaOf(me, req));
  }

  @HttpCode(200)
  @Post("to-check/:kind/:id")
  async confirm(
    @CurrentUser() me: RequestUser,
    @Param("kind") kind: string,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.checks.confirm(KindParam.parse(kind), id, ConfirmDto.parse(body), metaOf(me, req));
  }

  @HttpCode(200)
  @Post(":id/person")
  async confirmPerson(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.connections.confirmPerson(id, metaOf(me, req));
  }

  @Throttle({ default: OUTSIDE_RATE_LIMIT })
  @HttpCode(200)
  @Post(":id/import")
  async bringIn(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.imports.run(id, metaOf(me, req));
  }

  @Delete(":id")
  async disconnect(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.connections.disconnect(id, metaOf(me, req));
  }
}
