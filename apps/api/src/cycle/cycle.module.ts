import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { CycleController } from "./cycle.controller";
import { CycleService } from "./cycle.service";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [CycleController],
  providers: [CycleService],
})
export class CycleModule {}
