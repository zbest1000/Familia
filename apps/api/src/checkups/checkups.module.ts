import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { CheckupsController } from "./checkups.controller";
import { CheckupsService } from "./checkups.service";

/** Which checkups a person has, and when each was done. */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [CheckupsController],
  providers: [CheckupsService],
  exports: [CheckupsService],
})
export class CheckupsModule {}
