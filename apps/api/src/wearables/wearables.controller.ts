import { ImportedMeasurement, MeasuringDay } from "@familia/domain";
import { Body, Controller, Delete, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { z } from "zod";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";
import { visibleText } from "../common/visible-text";
import { assertPermanent, type ReqMeta } from "../health-records/record-changes";

import { WearablesService } from "./wearables.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const Sample = z.object({
  source: z.enum(["apple_health", "google_health_connect", "fitbit", "garmin", "oura", "manual"]),
  metric: visibleText(60),
  value: z.number(),
  unit: z.string().max(20).optional(),
  capturedAt: z.iso.datetime(),
  /** For a number that is about a whole day. Sent again, it replaces the one before. */
  day: MeasuringDay.optional(),
});

const IngestDto = z.object({
  samples: z.array(Sample).min(1).max(1000),
});

const ImportDto = z.object({
  measurements: z.array(ImportedMeasurement).min(1).max(200),
});

const metaOf = (me: RequestUser, req: Request): ReqMeta => ({
  actorUserId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

const SummaryQuery = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
});

@UseGuards(AuthGuard)
@Controller("wearables")
export class WearablesController {
  constructor(private readonly wearables: WearablesService) {}

  @Post("samples")
  async ingest(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    const dto = IngestDto.parse(body);
    return this.wearables.ingest(me.userId, dto.samples, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  /** Weights and blood pressures from a health app, which go to the other measurements. */
  @Post("measurements")
  async importMeasurements(
    @CurrentUser() me: RequestUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const { measurements } = ImportDto.parse(body);
    return this.wearables.importMeasurements(measurements, metaOf(me, req));
  }

  @Get("imported")
  async imported(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.wearables.imported(metaOf(me, req));
  }

  @Delete("imported")
  async removeImported(
    @CurrentUser() me: RequestUser,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.wearables.removeImported(metaOf(me, req));
  }

  @Get("summary")
  async summary(@CurrentUser() me: RequestUser, @Req() req: Request, @Query() query: unknown) {
    const { days } = SummaryQuery.parse(query);
    return this.wearables.summary(me.userId, days, { clientIp: requestMeta(req).ipAddress });
  }
}
