import { t } from "@familia/copy";
import { PacketInput } from "@familia/domain";
import { Body, Controller, Get, Post, Req, Res, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { RequireFreshAuth } from "../auth/fresh-auth.guard";
import { requestMeta } from "../common/request-meta";

import { PacketService, TooManyPackets } from "./packet.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request, Response } from "express";

/** Only one's own: no route takes the ID of a person. */
@UseGuards(AuthGuard)
@Controller("exports")
export class PacketController {
  constructor(private readonly packets: PacketService) {}

  /** The sensitive items to choose from, with their names. */
  @Get("doctor-packet/sensitive")
  choices(@CurrentUser() { userId }: RequestUser, @Req() req: Request) {
    return this.packets.choices({ actorUserId: userId, clientIp: requestMeta(req).ipAddress });
  }

  @RequireFreshAuth() // the whole record in one file
  @Post("doctor-packet")
  async generate(
    @CurrentUser() { userId }: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const input = PacketInput.parse(body ?? {});
    const meta = { actorUserId: userId, clientIp: requestMeta(req).ipAddress };
    const file = await this.packets.generate(input, meta).catch((err: unknown) => {
      if (err instanceof TooManyPackets) res.setHeader("Retry-After", String(err.seconds));
      throw err;
    });
    // Only the day: a file name is seen by others, and stays in lists of downloads.
    const date = new Date().toISOString().slice(0, 10);
    const name = t("en", "packet.fileName", { date });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send(file);
  }
}
