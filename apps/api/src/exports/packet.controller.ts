import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { Body, Controller, Post, Req, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { RequireFreshAuth } from "../auth/fresh-auth.guard";
import { requestMeta } from "../common/request-meta";

import { PacketService } from "./packet.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request, Response } from "express";

const PacketDto = z.object({
  reason: z.string().max(TEXT_LIMITS.packetReason).optional(),
  includeMedications: z.boolean().optional(),
  includeConditions: z.boolean().optional(),
});

@UseGuards(AuthGuard)
@Controller("exports")
export class PacketController {
  constructor(private readonly packets: PacketService) {}

  @RequireFreshAuth() // the whole record in one file
  @Post("doctor-packet")
  async generate(
    @CurrentUser() me: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const opts = PacketDto.parse(body ?? {});
    const stream = await this.packets.generate(opts, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${t("en", "packet.fileName", { date: new Date().toISOString().slice(0, 10) })}"`,
    );
    stream.pipe(res);
  }
}
