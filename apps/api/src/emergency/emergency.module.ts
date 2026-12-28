import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { EmergencyLinksService } from "./emergency-links.service";
import { EmergencyController, EmergencyOpenController } from "./emergency.controller";
import { EmergencyService } from "./emergency.service";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [EmergencyController, EmergencyOpenController],
  providers: [EmergencyService, EmergencyLinksService],
})
export class EmergencyModule {}
