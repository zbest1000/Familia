import { TEXT_LIMITS } from "@familia/domain";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { z } from "zod";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { UploadInterceptor } from "../common/refused-body";
import { requestMeta } from "../common/request-meta";

import { ALLOWED_KINDS, VaultService } from "./vault.service";

import type { RequestUser } from "../auth/auth.types";
import type { Request } from "express";

const UploadDto = z.object({
  kind: z.enum(ALLOWED_KINDS).default("generic_medical"),
  title: z.string().max(TEXT_LIMITS.documentTitle).optional(),
  sensitivity: z.enum(["standard", "sensitive"]).default("standard"),
  // For a photo of a card: its numbers must not be read into the database as plain text.
  read: z.enum(["yes", "no"]).default("yes"),
});

// All that can be changed about a document that is there.
const UpdateDocumentDto = z.strictObject({ sensitivity: z.enum(["standard", "sensitive"]) });

// 25 MB; tight enough for sane OCR. The same as MAX_DOCUMENT_BYTES in the SDK,
// which the web app checks. Both Ingresses and the web server allow 1 MB more, for
// the form around the file.
const MAX_BYTES = 25 * 1024 * 1024;

@UseGuards(AuthGuard)
@Controller("vault/documents")
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Post()
  @UseInterceptors(
    UploadInterceptor("file", {
      limits: { fileSize: MAX_BYTES, files: 1 },
    }),
  )
  async upload(
    @CurrentUser() me: RequestUser,
    @UploadedFile()
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number } | undefined,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    if (!file) throw new BadRequestException({ error: "missing_file" });
    const dto = UploadDto.parse(body);
    return this.vault.upload(me.userId, file, dto, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Get()
  async list(@CurrentUser() me: RequestUser, @Req() req: Request) {
    return this.vault.list(me.userId, { clientIp: requestMeta(req).ipAddress });
  }

  @Get(":id")
  async detail(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.vault.getDetail(me.userId, id, { clientIp: requestMeta(req).ipAddress });
  }

  @Patch(":id")
  async update(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const { sensitivity } = UpdateDocumentDto.parse(body);
    return this.vault.setSensitivity(me.userId, id, sensitivity, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  @Post(":id/extraction/accept")
  async acceptExtraction(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.vault.acceptExtraction(me.userId, id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }

  // Returns a short-TTL presigned S3 URL so clients pull the file
  // directly from S3 without proxying through the API. Audit-logged.
  // Falls back to nulls when storage backend is local FS — caller
  // would need a separate /raw streaming endpoint in that case.
  @Get(":id/download")
  async download(
    @CurrentUser() me: RequestUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.vault.getSignedDownload(me.userId, id, {
      actorUserId: me.userId,
      clientIp: requestMeta(req).ipAddress,
    });
  }
}
