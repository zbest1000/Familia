import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { InsuranceController } from "./insurance.controller";
import { InsuranceService } from "./insurance.service";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [InsuranceController],
  providers: [InsuranceService],
})
export class InsuranceModule {}
