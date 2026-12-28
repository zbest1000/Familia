import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { PregnancyController } from "./pregnancy.controller";
import { PregnancyService } from "./pregnancy.service";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [PregnancyController],
  providers: [PregnancyService],
})
export class PregnancyModule {}
