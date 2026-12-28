import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { requestMeta } from "../common/request-meta";
import { assertPermanent, type ReqMeta } from "../health-records/record-changes";

import { NewPlanDto, SideParam, UpdatePlanDto } from "./dto";
import { InsuranceService } from "./insurance.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const log = new Logger("InsuranceController");

const metaOf = (me: RequestUser, req: Request): ReqMeta => ({
  actorUserId: me.userId,
  clientIp: requestMeta(req).ipAddress,
});

@UseGuards(AuthGuard)
@Controller("health/insurance-plans")
export class InsuranceController {
  constructor(private readonly insurance: InsuranceService) {}

  @Get()
  async list(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.insurance.list(metaOf(me, req));
  }

  @Get(":id")
  async get(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.insurance.getById(id, metaOf(me, req));
  }

  /**
   * The picture itself, because the website may not show one from another address, and the vault
   * only hands out such addresses.
   */
  @Get(":id/photos/:side")
  async photo(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("side") sideParam: string,
    @Req() req: Request,
  ): Promise<StreamableFile> {
    const side = SideParam.safeParse(sideParam);
    if (!side.success) throw new NotFoundException();
    const { stream, contentType } = await this.insurance.photo(id, side.data, metaOf(me, req));
    // Never a page of its own, whatever is in the file.
    const file = new StreamableFile(stream, { type: contentType, disposition: "attachment" });
    // Fixed text: the error could name the file, and with it the person.
    return file.setErrorLogger(() => log.warn("a photo of an insurance card was cut off"));
  }

  @Post()
  async create(@CurrentUser() me: RequestUser, @Body() body: unknown, @Req() req: Request) {
    return this.insurance.create(NewPlanDto.parse(body), metaOf(me, req));
  }

  @Patch(":id")
  async update(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.insurance.update(id, UpdatePlanDto.parse(body), metaOf(me, req));
  }

  @Delete(":id")
  async remove(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("permanent") permanent: unknown,
    @Req() req: Request,
  ) {
    assertPermanent(permanent);
    return this.insurance.remove(id, metaOf(me, req));
  }
}
